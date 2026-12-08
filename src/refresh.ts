import type {
  ModelsStoreEntry,
  RefreshModelsContext,
} from "@earendil-works/pi-ai";
import { MODELS_TTL_MS } from "./config.ts";
import {
  buildFallbackModels,
  buildModelsFromApi,
  parseModelsResponse,
  restoreStoredModels,
  type StoredModel,
} from "./models.ts";

/** Upper bound for one `GET /v1/models` request, on top of pi's own signal. */
export const MODELS_FETCH_TIMEOUT_MS = 15_000;

export interface RefreshDependencies {
  /** OpenAI-compatible base URL (with `/v1`) used when pi does not pass one. */
  readonly apiBaseUrl: string;
  readonly fetch: typeof globalThis.fetch;
  /** Current time in milliseconds since the epoch. */
  readonly now: () => number;
  /** Replaces the provider's in-memory model list. */
  readonly setModels: (models: StoredModel[]) => void;
}

function isFresh(
  stored: Readonly<ModelsStoreEntry> | undefined,
  now: number,
): boolean {
  const checkedAt = stored?.checkedAt;
  return (
    checkedAt !== undefined &&
    now - checkedAt >= 0 &&
    now - checkedAt < MODELS_TTL_MS
  );
}

async function fetchModels(
  url: string,
  apiKey: string | undefined,
  deps: RefreshDependencies,
  signal: AbortSignal,
): Promise<StoredModel[]> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (apiKey !== undefined && apiKey !== "") {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  const response = await deps.fetch(url, {
    headers,
    signal: AbortSignal.any([
      signal,
      AbortSignal.timeout(MODELS_FETCH_TIMEOUT_MS),
    ]),
  });
  if (!response.ok) {
    throw new Error(`GET /v1/models failed with HTTP ${response.status}`);
  }
  const models = buildModelsFromApi(parseModelsResponse(await response.json()));
  if (models.length === 0) {
    throw new Error("GET /v1/models returned no chat models");
  }
  return models;
}

/**
 * Creates the provider's `refreshModels`.
 *
 * pi calls it first with `allowNetwork: false`, which restores the list saved
 * in pi's models store (or the built-in list when nothing is saved), and then,
 * when an API key is configured, with `allowNetwork: true`. The network phase
 * reuses the saved list for {@link MODELS_TTL_MS} and otherwise fetches
 * `/v1/models` and saves the result. When the fetch fails, the list restored
 * by the first phase stays in place, so pi always has models to offer. Abort
 * by pi's signal is rethrown.
 */
export function createRefreshModels(
  deps: RefreshDependencies,
): (context: RefreshModelsContext) => Promise<void> {
  return async (context) => {
    const { signal } = context;
    signal.throwIfAborted();
    const restored = context.stored
      ? restoreStoredModels(context.stored.models)
      : undefined;

    if (!context.allowNetwork) {
      const models = restored ?? buildFallbackModels();
      await context.publish({ update: () => deps.setModels(models) });
      return;
    }

    if (
      !context.force &&
      restored !== undefined &&
      isFresh(context.stored, deps.now())
    ) {
      await context.publish({ update: () => deps.setModels(restored) });
      return;
    }

    let models: StoredModel[];
    try {
      const apiKey =
        context.credential?.type === "api_key"
          ? context.credential.key
          : undefined;
      const baseUrl = context.baseUrl ?? deps.apiBaseUrl;
      models = await fetchModels(`${baseUrl}/models`, apiKey, deps, signal);
    } catch (error) {
      if (signal.aborted) throw error;
      // Keep the list restored by the offline phase.
      return;
    }

    try {
      await context.publish({
        persist: {
          // The store type wants full models; baseUrl is left out on purpose
          // (see StoredModel), and restoreStoredModels validates on the way back.
          models: models as unknown as ModelsStoreEntry["models"],
          checkedAt: deps.now(),
        },
        update: () => deps.setModels(models),
      });
    } catch (error) {
      if (signal.aborted) throw error;
      // Saving is best effort: still use the fetched list in this session.
      await context.publish({ update: () => deps.setModels(models) });
    }
  };
}
