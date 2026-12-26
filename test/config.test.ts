import { describe, expect, test } from "vitest";
import { resolveApiBaseUrl } from "../src/config.ts";

describe("resolveApiBaseUrl", () => {
  test("uses the HelloCloud API root when ZDR_ROUTER_BASE_URL is unset", () => {
    expect(resolveApiBaseUrl({})).toBe("https://api.router.hello.ai/v1");
  });

  test("uses the default when ZDR_ROUTER_BASE_URL is empty or blank", () => {
    expect(resolveApiBaseUrl({ ZDR_ROUTER_BASE_URL: "" })).toBe(
      "https://api.router.hello.ai/v1",
    );
    expect(resolveApiBaseUrl({ ZDR_ROUTER_BASE_URL: "  " })).toBe(
      "https://api.router.hello.ai/v1",
    );
  });

  test("appends /v1 to ZDR_ROUTER_BASE_URL", () => {
    expect(
      resolveApiBaseUrl({ ZDR_ROUTER_BASE_URL: "http://127.0.0.1:4321/proxy" }),
    ).toBe("http://127.0.0.1:4321/proxy/v1");
  });

  test("removes trailing slashes before appending /v1", () => {
    expect(
      resolveApiBaseUrl({
        ZDR_ROUTER_BASE_URL: "http://localhost:4321/proxy//",
      }),
    ).toBe("http://localhost:4321/proxy/v1");
    expect(
      resolveApiBaseUrl({ ZDR_ROUTER_BASE_URL: "https://example.test/" }),
    ).toBe("https://example.test/v1");
  });

  test("rejects a value that is not an http(s) URL", () => {
    expect(() =>
      resolveApiBaseUrl({ ZDR_ROUTER_BASE_URL: "localhost:4321" }),
    ).toThrow(/ZDR_ROUTER_BASE_URL/u);
    expect(() =>
      resolveApiBaseUrl({ ZDR_ROUTER_BASE_URL: "not a url" }),
    ).toThrow(/ZDR_ROUTER_BASE_URL/u);
    expect(() =>
      resolveApiBaseUrl({ ZDR_ROUTER_BASE_URL: "ftp://example.test" }),
    ).toThrow(/ZDR_ROUTER_BASE_URL/u);
  });

  test("does not include the configured value in the error message", () => {
    expect(() =>
      resolveApiBaseUrl({ ZDR_ROUTER_BASE_URL: "secret-token-in-url" }),
    ).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining("secret"),
      }),
    );
  });
});
