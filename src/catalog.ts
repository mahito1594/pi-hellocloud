/**
 * What the HelloCloud API does not report about its models: output limits and
 * accepted `reasoning_effort` values, plus which models to hide.
 *
 * Transcribed from https://router.hello.ai/docs/models/ on 2026-12-27. The
 * fallback context windows and input types were copied from the
 * `GET /v1/models` response of the same day.
 */

/** A `reasoning_effort` value that HelloCloud accepts for some model. */
export type ReasoningEffort =
  "none" | "minimal" | "low" | "medium" | "high" | "xhigh";

export interface CatalogEntry {
  /** Output token limit per request ("出力上限" in the docs table). */
  readonly maxTokens: number;
  /** Values accepted by `reasoning_effort`; any other value returns HTTP 400. */
  readonly reasoningEfforts: readonly ReasoningEffort[];
  /**
   * True when the model accepts `none` but handles it as `low`, so thinking
   * cannot be turned off (https://router.hello.ai/docs/reasoning/).
   */
  readonly noneMeansLow?: boolean;
}

const ALL_EFFORTS: readonly ReasoningEffort[] = [
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
];

/**
 * Chat models from the docs table. Excluded models (see {@link isExcludedModelId})
 * are left out because they are never registered.
 */
export const CATALOG: Readonly<Record<string, CatalogEntry>> = {
  "glm-5.3": {
    maxTokens: 128_000,
    reasoningEfforts: ALL_EFFORTS,
    noneMeansLow: true,
  },
  "deepseek-v4.1-flash-1017": {
    maxTokens: 384_000,
    reasoningEfforts: ALL_EFFORTS,
  },
  "muse-glimmer-1.5-30b": { maxTokens: 16_384, reasoningEfforts: ALL_EFFORTS },
  "gemma-4-31b-it": { maxTokens: 262_141, reasoningEfforts: ALL_EFFORTS },
  "llm-jp-4.2-8b-thinking": {
    maxTokens: 16_384,
    reasoningEfforts: ALL_EFFORTS,
  },
  "deepseek-v4.1-flash-1214": {
    maxTokens: 393_216,
    reasoningEfforts: ALL_EFFORTS,
  },
  "qwen3.8-flash-next": { maxTokens: 128_000, reasoningEfforts: ALL_EFFORTS },
  "qwen4-35b-a3b": { maxTokens: 32_768, reasoningEfforts: ALL_EFFORTS },
  "glm-5.3-flash": {
    maxTokens: 128_000,
    reasoningEfforts: ALL_EFFORTS,
    noneMeansLow: true,
  },
};

/** Model IDs that are not general chat models: translation-only and trial. */
export const EXCLUDED_MODEL_IDS: ReadonlySet<string> = new Set([
  "plamo-3-translate",
  "test",
]);

/** Uncensored variants are hidden from the model list. */
const EXCLUDED_MODEL_ID_PATTERN = /-uncensored$/u;

export function isExcludedModelId(id: string): boolean {
  return EXCLUDED_MODEL_IDS.has(id) || EXCLUDED_MODEL_ID_PATTERN.test(id);
}

/** Facts from `GET /v1/models` needed to build a model without the network. */
export interface FallbackEntry {
  readonly id: string;
  readonly contextWindow: number;
  readonly input: readonly ("text" | "image")[];
}

/**
 * Models registered when the list has never been fetched or the fetch fails:
 * every chat model in {@link CATALOG}.
 */
export const FALLBACK_MODELS: readonly FallbackEntry[] = [
  { id: "glm-5.3", contextWindow: 1_000_000, input: ["text"] },
  {
    id: "deepseek-v4.1-flash-1017",
    contextWindow: 1_048_576,
    input: ["text", "image"],
  },
  {
    id: "muse-glimmer-1.5-30b",
    contextWindow: 1_032_176,
    input: ["text", "image"],
  },
  { id: "gemma-4-31b-it", contextWindow: 262_144, input: ["text", "image"] },
  { id: "llm-jp-4.2-8b-thinking", contextWindow: 49_152, input: ["text"] },
  {
    id: "deepseek-v4.1-flash-1214",
    contextWindow: 1_048_576,
    input: ["text", "image"],
  },
  {
    id: "qwen3.8-flash-next",
    contextWindow: 262_144,
    input: ["text", "image"],
  },
  { id: "qwen4-35b-a3b", contextWindow: 1_015_808, input: ["text", "image"] },
  { id: "glm-5.3-flash", contextWindow: 1_000_000, input: ["text", "image"] },
];
