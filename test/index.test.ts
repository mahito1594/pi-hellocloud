import type { ProviderStreams } from "@earendil-works/pi-ai/compat";
import { describe, expect, test, vi } from "vitest";
import extension, { createHelloCloudProvider } from "../src/index.ts";
import { buildFallbackModels } from "../src/models.ts";

const streams: ProviderStreams = {
  stream: vi.fn(),
  streamSimple: vi.fn(),
};

function provider(env: Record<string, string> = {}) {
  return createHelloCloudProvider({
    env,
    fetch: vi.fn<typeof globalThis.fetch>(),
    now: () => 0,
    streams,
  });
}

describe("createHelloCloudProvider", () => {
  test("registers as zdr-router with the default base URL", () => {
    const p = provider();
    expect(p.id).toBe("zdr-router");
    expect(p.baseUrl).toBe("https://api.router.hello.ai/v1");
    expect(p.auth.apiKey?.login).toBeTypeOf("function");
  });

  test("offers the built-in models before the first refresh", () => {
    const ids = provider()
      .getModels()
      .map((model) => model.id);
    expect(ids).toEqual(buildFallbackModels().map((model) => model.id));
  });

  test("gives every model the base URL from ZDR_ROUTER_BASE_URL", () => {
    const models = provider({
      ZDR_ROUTER_BASE_URL: "http://127.0.0.1:4321/proxy/",
    }).getModels();
    expect(new Set(models.map((model) => model.baseUrl))).toEqual(
      new Set(["http://127.0.0.1:4321/proxy/v1"]),
    );
  });
});

test("the default export registers one provider", () => {
  const registerProvider = vi.fn();
  extension({ registerProvider } as unknown as Parameters<typeof extension>[0]);
  expect(registerProvider).toHaveBeenCalledOnce();
  expect(registerProvider.mock.calls[0]?.[0]).toMatchObject({
    id: "zdr-router",
  });
});
