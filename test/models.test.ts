import { readFileSync } from "node:fs";
import { getSupportedThinkingLevels, type Model } from "@earendil-works/pi-ai";
import { describe, expect, test } from "vitest";
import { CATALOG, FALLBACK_MODELS } from "../src/catalog.ts";
import {
  buildFallbackModels,
  buildModel,
  buildModelsFromApi,
  buildThinkingLevelMap,
  parseModelsResponse,
  restoreStoredModels,
  type StoredModel,
  withBaseUrl,
} from "../src/models.ts";

const fixture: unknown = JSON.parse(
  readFileSync(
    new URL("./fixtures/v1-models-2026-12-27.json", import.meta.url),
    "utf8",
  ),
);

const BASE_URL = "https://api.router.hello.ai/v1";

function modelsFromFixture(): StoredModel[] {
  return buildModelsFromApi(parseModelsResponse(fixture));
}

function byId(models: readonly StoredModel[], id: string): StoredModel {
  const model = models.find((candidate) => candidate.id === id);
  if (!model) throw new Error(`model ${id} not found`);
  return model;
}

function thinkingLevels(model: StoredModel): string[] {
  const [withUrl] = withBaseUrl([model], BASE_URL);
  if (!withUrl) throw new Error("unreachable");
  return getSupportedThinkingLevels(withUrl as Model<"openai-completions">);
}

describe("parseModelsResponse", () => {
  test("keeps every entry with an id, including ones without metadata", () => {
    const entries = parseModelsResponse(fixture);
    expect(entries).toHaveLength(19);
    expect(entries.find((entry) => entry.id === "test")).toEqual({
      id: "test",
    });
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
    const ids = modelsFromFixture().map((model) => model.id);
    expect(ids).toEqual([
      "glm-5.3",
      "deepseek-v4.1-flash-1017",
      "muse-glimmer-1.5-30b",
      "gemma-4-31b-it",
      "llm-jp-4.2-8b-thinking",
      "deepseek-v4.1-flash-1214",
      "qwen3.8-flash-next",
      "qwen4-35b-a3b",
      "glm-5.3-flash",
    ]);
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
    const model = byId(modelsFromFixture(), "deepseek-v4.1-flash-1017");
    expect(model).toMatchObject({
      id: "deepseek-v4.1-flash-1017",
      name: "deepseek-v4.1-flash-1017",
      api: "openai-completions",
      provider: "zdr-router",
      contextWindow: 1_048_576,
      maxTokens: 384_000,
      input: ["text", "image"],
      reasoning: true,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    });
    expect(model).not.toHaveProperty("baseUrl");
    expect(model).not.toHaveProperty("compat");
  });

  test("keeps only text and image input", () => {
    expect(byId(modelsFromFixture(), "gemma-4-31b-it").input).toEqual([
      "text",
      "image",
    ]);
    expect(byId(modelsFromFixture(), "glm-5.3").input).toEqual(["text"]);
  });
});

describe("thinking levels", () => {
  test("offers off through xhigh for a model that accepts every value", () => {
    const model = byId(modelsFromFixture(), "deepseek-v4.1-flash-1017");
    expect(thinkingLevels(model)).toEqual([
      "off",
      "minimal",
      "low",
      "medium",
      "high",
      "xhigh",
    ]);
    expect(model.thinkingLevelMap).toEqual({
      off: "none",
      minimal: "minimal",
      low: "low",
      medium: "medium",
      high: "high",
      xhigh: "xhigh",
      max: null,
    });
  });

  test("offers no off for glm-5.3 models, which treat none as low", () => {
    for (const id of ["glm-5.3", "glm-5.3-flash"]) {
      const model = byId(modelsFromFixture(), id);
      expect(thinkingLevels(model)).toEqual([
        "minimal",
        "low",
        "medium",
        "high",
        "xhigh",
      ]);
    }
  });

  test("offers only the values a model accepts", () => {
    const thinkingLevelMap = buildThinkingLevelMap({
      maxTokens: 1,
      reasoningEfforts: ["none", "low", "high", "xhigh"],
    });
    const model = {
      ...buildModel({ id: "partial-model" }),
      reasoning: true,
      thinkingLevelMap,
    };
    expect(thinkingLevels(model)).toEqual(["off", "low", "high", "xhigh"]);
  });

  test("never maps a level to a value the model does not accept", () => {
    for (const model of modelsFromFixture()) {
      const accepted = CATALOG[model.id]?.reasoningEfforts ?? [];
      for (const value of Object.values(model.thinkingLevelMap ?? {})) {
        if (value !== null) expect(accepted).toContain(value);
      }
    }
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
  test("matches the models built from the 2026-12-27 API response", () => {
    expect(buildFallbackModels()).toEqual(modelsFromFixture());
  });

  test("covers every catalog model and includes deepseek-v4.1-flash-1017", () => {
    expect(FALLBACK_MODELS.map((entry) => entry.id).sort()).toEqual(
      Object.keys(CATALOG).sort(),
    );
    expect(buildFallbackModels().map((model) => model.id)).toContain(
      "deepseek-v4.1-flash-1017",
    );
  });
});

describe("restoreStoredModels", () => {
  test("rebuilds the same models from what was stored", () => {
    const models = modelsFromFixture();
    expect(restoreStoredModels(JSON.parse(JSON.stringify(models)))).toEqual(
      models,
    );
  });

  test("applies the current catalog to stored models", () => {
    const restored = restoreStoredModels([
      {
        id: "qwen4-35b-a3b",
        contextWindow: 1_015_808,
        input: ["text"],
        maxTokens: 1,
        thinkingLevelMap: { minimal: null },
      },
    ]);
    expect(restored?.[0]?.maxTokens).toBe(32_768);
    expect(restored?.[0]?.thinkingLevelMap?.minimal).toBe("minimal");
  });

  test("ignores a stored baseUrl, malformed entries, and excluded models", () => {
    const restored = restoreStoredModels([
      {
        id: "stored-model",
        baseUrl: "http://127.0.0.1:1/old",
        contextWindow: 1,
      },
      { id: "glm-5.3-uncensored" },
      { name: "no id" },
      "garbage",
    ]);
    expect(restored?.map((model) => model.id)).toEqual(["stored-model"]);
    expect(restored?.[0]).not.toHaveProperty("baseUrl");
  });

  test("returns undefined when nothing usable is stored", () => {
    expect(restoreStoredModels([])).toBeUndefined();
    expect(restoreStoredModels([{ id: "test" }])).toBeUndefined();
  });
});

describe("withBaseUrl", () => {
  test("adds the provider's base URL to every model", () => {
    const models = withBaseUrl(
      modelsFromFixture(),
      "http://127.0.0.1:9/proxy/v1",
    );
    expect(new Set(models.map((model) => model.baseUrl))).toEqual(
      new Set(["http://127.0.0.1:9/proxy/v1"]),
    );
  });
});
