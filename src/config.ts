/** Provider ID of HelloCloud models in pi (`zdr-router/<model id>`). */
export const PROVIDER_ID = "zdr-router";

/** Display name of the provider in pi. */
export const PROVIDER_NAME = "HelloCloud";

/**
 * Root of the HelloCloud API, without `/v1`. The extension appends `/v1` for
 * chat completions and the model list, so that APIs outside `/v1` can later be
 * reached from the same root.
 */
export const DEFAULT_BASE_URL = "https://api.router.hello.ai";

/** Overrides {@link DEFAULT_BASE_URL}, for example with a local proxy URL. */
export const BASE_URL_ENV = "ZDR_ROUTER_BASE_URL";

/** Fallback API key source when no key was saved with `/login`. */
export const API_KEY_ENV = "ZDR_ROUTER_API_KEY";

/** How long a fetched model list is reused before `/v1/models` is fetched again. */
export const MODELS_TTL_MS = 4 * 60 * 60 * 1000;

/**
 * Returns the OpenAI-compatible base URL (the API root plus `/v1`).
 *
 * An unset or blank `ZDR_ROUTER_BASE_URL` selects {@link DEFAULT_BASE_URL}.
 * Trailing slashes are removed before `/v1` is appended. A value that is not an
 * http(s) URL throws instead of falling back to the default, because silently
 * sending requests to a different host than the one configured would bypass a
 * proxy the user meant to use.
 */
export function resolveApiBaseUrl(
  env: Readonly<Record<string, string | undefined>>,
): string {
  const raw = env[BASE_URL_ENV]?.trim();
  const root = raw ? raw : DEFAULT_BASE_URL;
  let parsed: URL;
  try {
    parsed = new URL(root);
  } catch {
    throw new Error(`${BASE_URL_ENV} is not a valid URL`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`${BASE_URL_ENV} must be an http or https URL`);
  }
  return `${root.replace(/\/+$/u, "")}/v1`;
}
