/**
 * Pi extension that registers HelloCloud (https://router.hello.ai/docs) as the
 * model provider `zdr-router`, so that `pi --model zdr-router/<model id>`
 * works.
 *
 * Configuration:
 * - API key: the key saved with `/login` (provider `zdr-router`) is used
 *   first, then the `ZDR_ROUTER_API_KEY` environment variable. Without either,
 *   the provider is not configured.
 * - `ZDR_ROUTER_BASE_URL` (optional): the API root without `/v1`. Defaults to
 *   https://api.router.hello.ai. The extension appends `/v1`.
 *
 * Running pi behind a credential-injecting proxy (such as nono's reverse
 * proxy), where pi only sees a placeholder token in `ZDR_ROUTER_API_KEY` and
 * the proxy URL in `ZDR_ROUTER_BASE_URL`: do NOT save a HelloCloud key with
 * `/login`. A saved key takes precedence over `ZDR_ROUTER_API_KEY`, and it is
 * written to `~/.pi/agent/auth.json`, which processes inside the sandbox can
 * read, so the real key would no longer be hidden from the sandbox.
 */
import type { Provider } from "@earendil-works/pi-ai";
import {
  openAICompletionsApi,
  type ProviderStreams,
} from "@earendil-works/pi-ai/compat";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { createApiKeyAuth } from "./auth.ts";
import { PROVIDER_ID, PROVIDER_NAME, resolveApiBaseUrl } from "./config.ts";
import {
  buildFallbackModels,
  type StoredModel,
  withBaseUrl,
} from "./models.ts";
import { createRefreshModels } from "./refresh.ts";

export interface HelloCloudProviderOptions {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly fetch: typeof globalThis.fetch;
  readonly now: () => number;
  /** pi-ai's `openai-completions` implementation. */
  readonly streams: ProviderStreams;
}

export function createHelloCloudProvider(
  options: HelloCloudProviderOptions,
): Provider {
  const baseUrl = resolveApiBaseUrl(options.env);
  let models: StoredModel[] = buildFallbackModels();
  return {
    id: PROVIDER_ID,
    name: PROVIDER_NAME,
    baseUrl,
    auth: { apiKey: createApiKeyAuth() },
    getModels: () => withBaseUrl(models, baseUrl),
    refreshModels: createRefreshModels({
      apiBaseUrl: baseUrl,
      fetch: options.fetch,
      now: options.now,
      setModels: (next) => {
        models = next;
      },
    }),
    stream: (model, context, streamOptions) =>
      options.streams.stream(model, context, streamOptions),
    streamSimple: (model, context, streamOptions) =>
      options.streams.streamSimple(model, context, streamOptions),
  };
}

export default function (pi: ExtensionAPI): void {
  pi.registerProvider(
    createHelloCloudProvider({
      env: process.env,
      fetch: (input, init) => globalThis.fetch(input, init),
      now: () => Date.now(),
      streams: openAICompletionsApi(),
    }),
  );
}
