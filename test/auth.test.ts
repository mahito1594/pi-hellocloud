import type {
  AuthContext,
  ProviderAuthInteraction,
} from "@earendil-works/pi-ai";
import { describe, expect, test } from "vitest";
import { createApiKeyAuth } from "../src/auth.ts";

function authContext(env: Record<string, string>): AuthContext {
  return {
    env: async (name) => env[name],
    fileExists: async () => false,
  };
}

const signal = new AbortController().signal;

describe("resolve", () => {
  const auth = createApiKeyAuth();

  test("prefers the key saved with /login over ZDR_ROUTER_API_KEY", async () => {
    const result = await auth.resolve({
      ctx: authContext({ ZDR_ROUTER_API_KEY: "hello_env" }),
      credential: { type: "api_key", key: "hello_stored" },
      signal,
    });
    expect(result?.auth.apiKey).toBe("hello_stored");
    expect(result?.source).toBe("stored credential");
  });

  test("falls back to ZDR_ROUTER_API_KEY without a saved key", async () => {
    const result = await auth.resolve({
      ctx: authContext({ ZDR_ROUTER_API_KEY: "hello_env" }),
      signal,
    });
    expect(result?.auth.apiKey).toBe("hello_env");
    expect(result?.source).toBe("ZDR_ROUTER_API_KEY");
  });

  test("falls back to ZDR_ROUTER_API_KEY when the saved key is blank", async () => {
    const result = await auth.resolve({
      ctx: authContext({ ZDR_ROUTER_API_KEY: "hello_env" }),
      credential: { type: "api_key", key: " " },
      signal,
    });
    expect(result?.auth.apiKey).toBe("hello_env");
  });

  test("reports not configured without any key", async () => {
    await expect(
      auth.resolve({ ctx: authContext({}), signal }),
    ).resolves.toBeUndefined();
    await expect(
      auth.resolve({ ctx: authContext({ ZDR_ROUTER_API_KEY: "" }), signal }),
    ).resolves.toBeUndefined();
  });

  test("throws when aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      auth.resolve({
        ctx: authContext({ ZDR_ROUTER_API_KEY: "hello_env" }),
        signal: controller.signal,
      }),
    ).rejects.toThrow();
  });
});

describe("login", () => {
  const auth = createApiKeyAuth();

  function interaction(answer: string): ProviderAuthInteraction {
    return {
      signal,
      prompt: async () => answer,
      notify: () => undefined,
    };
  }

  test("saves the entered key", async () => {
    await expect(auth.login?.(interaction(" hello_abc "))).resolves.toEqual({
      type: "api_key",
      key: "hello_abc",
    });
  });

  test("rejects an empty key", async () => {
    await expect(auth.login?.(interaction(""))).rejects.toThrow(/empty/u);
  });
});
