import type { ApiKeyAuth } from "@earendil-works/pi-ai";
import { API_KEY_ENV } from "./config.ts";

/** Source label shown by pi when the key saved with `/login` is used. */
export const STORED_KEY_SOURCE = "stored credential";

function nonBlank(value: string | undefined): string | undefined {
  return value !== undefined && value.trim() !== "" ? value : undefined;
}

/**
 * API key auth for HelloCloud: the key saved with `/login` first, then the
 * `ZDR_ROUTER_API_KEY` environment variable. Without either, `resolve` returns
 * `undefined`, which pi treats as "not configured"; there is no keyless mode.
 */
export function createApiKeyAuth(): ApiKeyAuth {
  return {
    name: "HelloCloud API key",
    login: async (interaction) => {
      const key = await interaction.prompt({
        type: "secret",
        message: "Enter HelloCloud API key",
        placeholder: "hello_...",
      });
      if (nonBlank(key) === undefined) {
        throw new Error("HelloCloud API key must not be empty");
      }
      return { type: "api_key", key: key.trim() };
    },
    resolve: async ({ ctx, credential, signal }) => {
      signal.throwIfAborted();
      const storedKey = nonBlank(credential?.key);
      if (storedKey !== undefined) {
        return { auth: { apiKey: storedKey }, source: STORED_KEY_SOURCE };
      }
      const envKey = nonBlank(await ctx.env(API_KEY_ENV));
      signal.throwIfAborted();
      if (envKey !== undefined) {
        return { auth: { apiKey: envKey }, source: API_KEY_ENV };
      }
      return undefined;
    },
  };
}
