import { getSupportedThinkingLevels, type Model } from "@earendil-works/pi-ai";
import { describe, expect, test } from "vitest";
import {
  CATALOG,
  type CatalogEntry,
  EXCLUDED_MODEL_IDS,
  FALLBACK_MODELS,
} from "../src/catalog.ts";
import {
  buildModel,
  buildModelsFromApi,
  buildThinkingLevelMap,
  parseModelsResponse,
  restoreStoredModels,
  type StoredModel,
  withBaseUrl,
} from "../src/models.ts";

const BASE_URL = "https://api.router.hello.ai/v1";

// Applying the catalog is checked against every entry, so that no test names a
// model that HelloCloud may retire.
const catalogEntries = Object.entries(CATALOG);
const excludedEntries = [...EXCLUDED_MODEL_IDS].map((id) => ({ id }));

function thinkingLevels(model: StoredModel): string[] {
  const [withUrl] = withBaseUrl([model], BASE_URL);
  if (!withUrl) throw new Error("unreachable");
  return getSupportedThinkingLevels(withUrl as Model<"openai-completions">);
}

describe("parseModelsResponse", () => {
  test("reads the fields it uses and keeps entries that only have an id", () => {
    expect(
      parseModelsResponse({
        object: "list",
        data: [
          {
            id: "chat",
            object: "model",
            context_length: 200_000,
            architecture: {
              input_modalities: ["text", "image"],
              output_modalities: ["text"],
            },
          },
          { id: "bare", object: "model" },
        ],
      }),
    ).toEqual([
      {
        id: "chat",
        contextLength: 200_000,
        inputModalities: ["text", "image"],
        outputModalities: ["text"],
      },
      { id: "bare" },
    ]);
  });

  test("rejects a body without a data array", () => {
    expect(() => parseModelsResponse({ object: "list" })).toThrow();
    expect(() => parseModelsResponse("not json")).toThrow();
    expect(() => parseModelsResponse(null)).toThrow();
  });

  test("skips entries without a usable id and ignores malformed fields", () => {
    expect(
      parseModelsResponse({
        data: [
          null,
          { id: 42 },
          { id: "" },
          { id: "x", context_length: "big", architecture: "none" },
        ],
      }),
    ).toEqual([{ id: "x" }]);
  });
});

describe("buildModelsFromApi", () => {
  test("drops uncensored, translation-only, and trial models", () => {
    expect(
      buildModelsFromApi([
        { id: "chat" },
        { id: "chat-uncensored" },
        ...excludedEntries,
      ]).map((model) => model.id),
    ).toEqual(["chat"]);
  });

  test("drops models that do not output text", () => {
    expect(
      buildModelsFromApi([
        { id: "image-gen", outputModalities: ["image"] },
        { id: "chat", outputModalities: ["text"] },
      ]).map((model) => model.id),
    ).toEqual(["chat"]);
  });

  test("takes the context window from the API and the output limit from the catalog", () => {
    for (const [id, entry] of catalogEntries) {
      const [model] = buildModelsFromApi([{ id, contextLength: 1_234_567 }]);
      expect(model).toMatchObject({
        id,
        name: id,
        api: "openai-completions",
        provider: "zdr-router",
        contextWindow: 1_234_567,
        maxTokens: entry.maxTokens,
        reasoning: true,
        thinkingLevelMap: buildThinkingLevelMap(entry),
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      });
      expect(model).not.toHaveProperty("baseUrl");
      expect(model).not.toHaveProperty("compat");
    }
  });

  test("keeps only text and image input", () => {
    expect(
      buildModel({
        id: "multimodal",
        inputModalities: ["audio", "image", "text", "file"],
      }).input,
    ).toEqual(["text", "image"]);
  });
});

describe("thinking levels", () => {
  const modelWith = (entry: CatalogEntry): StoredModel => ({
    ...buildModel({ id: "synthetic-model" }),
    reasoning: true,
    thinkingLevelMap: buildThinkingLevelMap(entry),
  });

  test("offers off through xhigh for a model that accepts every value", () => {
    const entry: CatalogEntry = {
      maxTokens: 1,
      reasoningEfforts: ["none", "minimal", "low", "medium", "high", "xhigh"],
    };
    expect(buildThinkingLevelMap(entry)).toEqual({
      off: "none",
      minimal: "minimal",
      low: "low",
      medium: "medium",
      high: "high",
      xhigh: "xhigh",
      max: null,
    });
    expect(thinkingLevels(modelWith(entry))).toEqual([
      "off",
      "minimal",
      "low",
      "medium",
      "high",
      "xhigh",
    ]);
  });

  test("offers no off for a model that treats none as low", () => {
    const entry: CatalogEntry = {
      maxTokens: 1,
      reasoningEfforts: ["none", "low", "high"],
      noneMeansLow: true,
    };
    expect(thinkingLevels(modelWith(entry))).toEqual(["low", "high"]);
  });

  test("maps only the values a model accepts", () => {
    expect(
      buildThinkingLevelMap({
        maxTokens: 1,
        reasoningEfforts: ["none", "low", "high", "xhigh"],
      }),
    ).toEqual({
      off: "none",
      minimal: null,
      low: "low",
      medium: null,
      high: "high",
      xhigh: "xhigh",
      max: null,
    });
  });

  test("offers no thinking levels for a model missing from the catalog", () => {
    const model = buildModel({ id: "new-model", contextLength: 200_000 });
    expect(model.reasoning).toBe(false);
    expect(model.thinkingLevelMap).toBeUndefined();
    expect(thinkingLevels(model)).toEqual(["off"]);
  });
});

describe("models missing from the catalog", () => {
  test("use pi's defaults for values the API does not report", () => {
    expect(buildModel({ id: "new-model" })).toMatchObject({
      contextWindow: 128_000,
      maxTokens: 16_384,
      input: ["text"],
    });
  });

  test("never get an output limit above the context window", () => {
    expect(buildModel({ id: "tiny", contextLength: 8_192 }).maxTokens).toBe(
      8_192,
    );
  });

  test("include IDs that match Object.prototype property names", () => {
    const models = buildModelsFromApi([
      { id: "constructor" },
      { id: "toString" },
      { id: "__proto__" },
    ]);
    expect(models.map((model) => model.id)).toEqual([
      "constructor",
      "toString",
      "__proto__",
    ]);
    for (const model of models) {
      expect(model.reasoning).toBe(false);
    }
  });
});

describe("buildFallbackModels", () => {
  test("lists exactly the catalog models", () => {
    // Without models the other checks over the catalog would pass vacuously.
    expect(FALLBACK_MODELS.length).toBeGreaterThan(0);
    expect(FALLBACK_MODELS.map((entry) => entry.id).sort()).toEqual(
      Object.keys(CATALOG).sort(),
    );
    // A catalog ID that matches an exclusion rule would be offered offline but
    // dropped from a fetched list.
    const entries = FALLBACK_MODELS.map(({ id }) => ({ id }));
    expect(buildModelsFromApi(entries)).toHaveLength(FALLBACK_MODELS.length);
  });
});

describe("restoreStoredModels", () => {
  test("rebuilds the same models from what was stored", () => {
    const models = buildModelsFromApi([
      ...catalogEntries.map(([id]) => ({
        id,
        contextLength: 200_000,
        inputModalities: ["text", "image"],
      })),
      { id: "uncataloged-model" },
    ]);
    expect(restoreStoredModels(JSON.parse(JSON.stringify(models)))).toEqual(
      models,
    );
  });

  test("applies the current catalog to stored models", () => {
    for (const [id, entry] of catalogEntries) {
      const restored = restoreStoredModels([
        {
          id,
          contextWindow: 200_000,
          input: ["text"],
          reasoning: false,
          maxTokens: 1,
          thinkingLevelMap: {},
        },
      ]);
      expect(restored?.[0]).toMatchObject({
        reasoning: true,
        maxTokens: entry.maxTokens,
        thinkingLevelMap: buildThinkingLevelMap(entry),
      });
    }
  });

  test("ignores a stored baseUrl, malformed entries, and excluded models", () => {
    const restored = restoreStoredModels([
      {
        id: "stored-model",
        baseUrl: "http://127.0.0.1:1/old",
        contextWindow: 1,
      },
      { id: "chat-uncensored" },
      { name: "no id" },
      "garbage",
    ]);
    expect(restored?.map((model) => model.id)).toEqual(["stored-model"]);
    expect(restored?.[0]).not.toHaveProperty("baseUrl");
  });

  test("returns undefined when nothing usable is stored", () => {
    expect(restoreStoredModels([])).toBeUndefined();
    expect(restoreStoredModels([{ id: "chat-uncensored" }])).toBeUndefined();
    expect(restoreStoredModels(excludedEntries)).toBeUndefined();
  });
});

describe("withBaseUrl", () => {
  test("adds the provider's base URL to every model", () => {
    const models = withBaseUrl(
      [buildModel({ id: "first" }), buildModel({ id: "second" })],
      "http://127.0.0.1:9/proxy/v1",
    );
    expect(new Set(models.map((model) => model.baseUrl))).toEqual(
      new Set(["http://127.0.0.1:9/proxy/v1"]),
    );
  });
});
