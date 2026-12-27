import type {
  ModelsPublication,
  ModelsStoreEntry,
  RefreshModelsContext,
} from "@earendil-works/pi-ai";
import { describe, expect, test, vi } from "vitest";
import { MODELS_TTL_MS } from "../src/config.ts";
import { buildFallbackModels, type StoredModel } from "../src/models.ts";
import { createRefreshModels } from "../src/refresh.ts";

const responseText = JSON.stringify({
  object: "list",
  data: [{ id: "first-model" }, { id: "second-model" }],
});
const FETCHED_IDS = ["first-model", "second-model"];

const NOW = 1_800_000_000_000;
const API_BASE_URL = "https://api.router.hello.ai/v1";

const storedEntry = (checkedAt?: number): ModelsStoreEntry => ({
  models: [
    { id: "stored-model", contextWindow: 262_144, input: ["text", "image"] },
  ] as unknown as ModelsStoreEntry["models"],
  ...(checkedAt === undefined ? {} : { checkedAt }),
});

interface Harness {
  readonly refresh: (context: RefreshModelsContext) => Promise<void>;
  readonly fetch: ReturnType<typeof vi.fn<typeof globalThis.fetch>>;
  readonly publications: ModelsPublication[];
  current(): StoredModel[] | undefined;
  context(overrides: Partial<RefreshModelsContext>): RefreshModelsContext;
}

function harness(
  respond: (url: string, init?: RequestInit) => Promise<Response>,
  options: { failPersist?: boolean } = {},
): Harness {
  let current: StoredModel[] | undefined;
  const publications: ModelsPublication[] = [];
  const fetch = vi.fn<typeof globalThis.fetch>((input, init) =>
    respond(String(input), init),
  );
  const refresh = createRefreshModels({
    apiBaseUrl: API_BASE_URL,
    fetch,
    now: () => NOW,
    setModels: (models) => {
      current = models;
    },
  });
  return {
    refresh,
    fetch,
    publications,
    current: () => current,
    context: (overrides) => ({
      allowNetwork: true,
      signal: new AbortController().signal,
      credential: { type: "api_key", key: "hello_secret" },
      publish: async (publication) => {
        publications.push(publication);
        if (options.failPersist && publication.persist) {
          throw new Error("disk full");
        }
        publication.update?.();
        return true;
      },
      ...overrides,
    }),
  };
}

const okResponse = async (): Promise<Response> =>
  new Response(responseText, { status: 200 });

const ids = (models: StoredModel[] | undefined): string[] | undefined =>
  models?.map((model) => model.id);

describe("offline phase", () => {
  test("restores the stored list without touching the network", async () => {
    const h = harness(okResponse);
    await h.refresh(h.context({ allowNetwork: false, stored: storedEntry(0) }));
    expect(ids(h.current())).toEqual(["stored-model"]);
    expect(h.fetch).not.toHaveBeenCalled();
  });

  test("uses the built-in list when nothing is stored", async () => {
    const h = harness(okResponse);
    await h.refresh(h.context({ allowNetwork: false }));
    expect(h.current()).toEqual(buildFallbackModels());
    expect(h.fetch).not.toHaveBeenCalled();
  });
});

describe("network phase", () => {
  test("reuses a stored list younger than the TTL", async () => {
    const h = harness(okResponse);
    await h.refresh(
      h.context({ stored: storedEntry(NOW - MODELS_TTL_MS + 1000) }),
    );
    expect(h.fetch).not.toHaveBeenCalled();
    expect(ids(h.current())).toEqual(["stored-model"]);
  });

  test("fetches when forced even if the stored list is fresh", async () => {
    const h = harness(okResponse);
    await h.refresh(h.context({ stored: storedEntry(NOW), force: true }));
    expect(h.fetch).toHaveBeenCalledOnce();
  });

  test("fetches and saves the list once the TTL has expired", async () => {
    const h = harness(okResponse);
    await h.refresh(h.context({ stored: storedEntry(NOW - MODELS_TTL_MS) }));

    expect(h.fetch).toHaveBeenCalledOnce();
    const [url, init] = h.fetch.mock.calls[0] ?? [];
    expect(url).toBe(`${API_BASE_URL}/models`);
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer hello_secret",
    );

    expect(ids(h.current())).toEqual(FETCHED_IDS);
    const persisted = h.publications.find((p) => p.persist)?.persist;
    expect(persisted?.checkedAt).toBe(NOW);
    expect(persisted?.models.map((model) => model.id)).toEqual(FETCHED_IDS);
    const saved = JSON.stringify(persisted);
    expect(saved).not.toContain("baseUrl");
    expect(saved).not.toContain("hello_secret");
  });

  test("fetches from the base URL pi passes in", async () => {
    const h = harness(okResponse);
    await h.refresh(h.context({ baseUrl: "http://127.0.0.1:4321/proxy/v1" }));
    expect(h.fetch.mock.calls[0]?.[0]).toBe(
      "http://127.0.0.1:4321/proxy/v1/models",
    );
  });

  test("still uses the fetched list when saving it fails", async () => {
    const h = harness(okResponse, { failPersist: true });
    await h.refresh(h.context({}));
    expect(ids(h.current())).toEqual(FETCHED_IDS);
  });

  test.each([
    ["an HTTP error", async () => new Response("oops", { status: 500 })],
    [
      "a network error",
      async () => Promise.reject(new TypeError("fetch failed")),
    ],
    [
      "a body that is not JSON",
      async () => new Response("<html>", { status: 200 }),
    ],
    ["a body without models", async () => new Response("{}", { status: 200 })],
    [
      "a list without chat models",
      async () =>
        new Response(JSON.stringify({ data: [{ id: "chat-uncensored" }] }), {
          status: 200,
        }),
    ],
  ])("keeps the offline list after %s", async (_name, respond) => {
    const h = harness(respond);
    const stored = storedEntry(NOW - MODELS_TTL_MS - 1);
    await h.refresh(h.context({ allowNetwork: false, stored }));
    await expect(h.refresh(h.context({ stored }))).resolves.toBeUndefined();
    expect(ids(h.current())).toEqual(["stored-model"]);
    expect(h.publications.some((p) => p.persist)).toBe(false);
  });

  test("ends with the built-in list when the fetch fails and nothing is stored", async () => {
    const h = harness(async () => new Response("oops", { status: 503 }));
    await h.refresh(h.context({ allowNetwork: false }));
    await h.refresh(h.context({}));
    expect(h.current()).toEqual(buildFallbackModels());
  });

  test("rethrows when pi aborts the refresh", async () => {
    const controller = new AbortController();
    const h = harness(async (_url, init) => {
      controller.abort();
      init?.signal?.throwIfAborted();
      return okResponse();
    });
    await expect(
      h.refresh(h.context({ signal: controller.signal })),
    ).rejects.toThrow();
    expect(h.current()).toBeUndefined();
  });

  test("throws immediately when already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const h = harness(okResponse);
    await expect(
      h.refresh(h.context({ signal: controller.signal, allowNetwork: false })),
    ).rejects.toThrow();
    expect(h.fetch).not.toHaveBeenCalled();
  });
});
