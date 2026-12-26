import type { Model, ThinkingLevelMap } from "@earendil-works/pi-ai";
import {
  CATALOG,
  type CatalogEntry,
  FALLBACK_MODELS,
  isExcludedModelId,
} from "./catalog.ts";
import { PROVIDER_ID } from "./config.ts";

export type HelloCloudModel = Model<"openai-completions">;

/**
 * A model as kept in memory and in pi's models store: everything except
 * `baseUrl`, which `withBaseUrl` adds from the provider when pi asks for the
 * models. The URL of a local proxy changes on every start, so it must not be
 * persisted.
 */
export type StoredModel = Omit<HelloCloudModel, "baseUrl">;

type InputModality = StoredModel["input"][number];

/** The parts of a `GET /v1/models` entry this extension uses, validated. */
export interface ApiModelEntry {
  readonly id: string;
  readonly contextLength?: number;
  readonly inputModalities?: readonly string[];
  readonly outputModalities?: readonly string[];
}

/** pi's `models.json` defaults, used for values HelloCloud does not report. */
const PI_DEFAULT_CONTEXT_WINDOW = 128_000;
const PI_DEFAULT_MAX_TOKENS = 16_384;

const ZERO_COST: StoredModel["cost"] = {
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function stringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter((item): item is string => typeof item === "string");
}

/**
 * Validates a `GET /v1/models` response body. Throws when the body is not a
 * model list at all; skips individual entries without a usable `id` and
 * ignores malformed optional fields (the `test` entry, for one, has neither
 * `context_length` nor `architecture`).
 */
export function parseModelsResponse(body: unknown): ApiModelEntry[] {
  if (!isRecord(body) || !Array.isArray(body.data)) {
    throw new Error("Unexpected /v1/models response: missing data array");
  }
  const entries: ApiModelEntry[] = [];
  for (const item of body.data) {
    if (!isRecord(item) || typeof item.id !== "string" || item.id === "") {
      continue;
    }
    const architecture = isRecord(item.architecture)
      ? item.architecture
      : undefined;
    const inputModalities = stringArray(architecture?.input_modalities);
    const outputModalities = stringArray(architecture?.output_modalities);
    entries.push({
      id: item.id,
      ...(isPositiveInteger(item.context_length)
        ? { contextLength: item.context_length }
        : {}),
      ...(inputModalities ? { inputModalities } : {}),
      ...(outputModalities ? { outputModalities } : {}),
    });
  }
  return entries;
}

/**
 * Maps every pi thinking level to the `reasoning_effort` value the model
 * accepts, or to `null` to hide the level from `/thinking`.
 *
 * - `off` maps to `none` only when `none` really disables thinking; the
 *   `glm-5.3` models treat `none` as `low`, so they get no `off`.
 * - `minimal` through `xhigh` map to the value of the same name when the
 *   model accepts it.
 * - `max` has no HelloCloud counterpart.
 */
export function buildThinkingLevelMap(entry: CatalogEntry): ThinkingLevelMap {
  const accepts = (value: string): boolean =>
    entry.reasoningEfforts.some((effort) => effort === value);
  const sameName = (value: string): string | null =>
    accepts(value) ? value : null;
  return {
    off: accepts("none") && !entry.noneMeansLow ? "none" : null,
    minimal: sameName("minimal"),
    low: sameName("low"),
    medium: sameName("medium"),
    high: sameName("high"),
    xhigh: sameName("xhigh"),
    max: null,
  };
}

function toInput(modalities: readonly string[] | undefined): InputModality[] {
  if (modalities === undefined) return ["text"];
  const input: InputModality[] = [];
  if (modalities.includes("text")) input.push("text");
  if (modalities.includes("image")) input.push("image");
  return input;
}

/**
 * Builds a pi model from what the API reports and the catalog. A model that
 * is not in the catalog gets `reasoning: false`, so pi never sends a
 * `reasoning_effort` the model might reject, and pi's default output limit.
 */
export function buildModel(entry: ApiModelEntry): StoredModel {
  // An ID such as `constructor` would otherwise find an Object.prototype member.
  const catalogEntry = Object.hasOwn(CATALOG, entry.id)
    ? CATALOG[entry.id]
    : undefined;
  const contextWindow = entry.contextLength ?? PI_DEFAULT_CONTEXT_WINDOW;
  const base = {
    id: entry.id,
    name: entry.id,
    api: "openai-completions" as const,
    provider: PROVIDER_ID,
    input: toInput(entry.inputModalities),
    cost: ZERO_COST,
    contextWindow,
  };
  if (catalogEntry === undefined) {
    return {
      ...base,
      reasoning: false,
      maxTokens: Math.min(PI_DEFAULT_MAX_TOKENS, contextWindow),
    };
  }
  return {
    ...base,
    reasoning: true,
    thinkingLevelMap: buildThinkingLevelMap(catalogEntry),
    maxTokens: catalogEntry.maxTokens,
  };
}

/** A model can serve chat when it outputs text; unknown output counts as text. */
function outputsText(entry: ApiModelEntry): boolean {
  return entry.outputModalities?.includes("text") ?? true;
}

/** Builds the chat models to register from a validated `/v1/models` list. */
export function buildModelsFromApi(
  entries: readonly ApiModelEntry[],
): StoredModel[] {
  return entries
    .filter((entry) => !isExcludedModelId(entry.id) && outputsText(entry))
    .map(buildModel);
}

/** Builds the built-in model list used when no fetched list is available. */
export function buildFallbackModels(): StoredModel[] {
  return FALLBACK_MODELS.map((entry) =>
    buildModel({
      id: entry.id,
      contextLength: entry.contextWindow,
      inputModalities: entry.input,
    }),
  );
}

/**
 * Rebuilds models from a models store entry. Only `id`, `contextWindow`, and
 * `input` are taken from the store, so a newer catalog in this extension
 * applies to models fetched by an older version. Returns `undefined` when the
 * store holds no usable model.
 */
export function restoreStoredModels(
  stored: readonly unknown[],
): StoredModel[] | undefined {
  const entries: ApiModelEntry[] = [];
  for (const item of stored) {
    if (!isRecord(item) || typeof item.id !== "string" || item.id === "") {
      continue;
    }
    if (isExcludedModelId(item.id)) continue;
    const input = stringArray(item.input);
    entries.push({
      id: item.id,
      ...(isPositiveInteger(item.contextWindow)
        ? { contextLength: item.contextWindow }
        : {}),
      ...(input ? { inputModalities: input } : {}),
    });
  }
  return entries.length > 0 ? entries.map(buildModel) : undefined;
}

/** Adds the provider's current base URL to every model. */
export function withBaseUrl(
  models: readonly StoredModel[],
  baseUrl: string,
): HelloCloudModel[] {
  return models.map((model) => ({ ...model, baseUrl }));
}
