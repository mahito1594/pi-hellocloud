# pi behavior the extension relies on

The extension depends on pi behavior that its tests cannot catch: the tests
call the provider directly, so they pass even when pi would load or drive the
extension differently. This file records that behavior so that a change does
not break the extension inside pi while `pnpm check` still passes.

Every fact below was checked against pi-ai and pi-coding-agent 1.11.0 (the
`devDependencies` versions). Re-check them in `node_modules/@earendil-works/`
when you raise those versions.

## Loading

- Inside pi, the extension loader maps `@earendil-works/pi-ai` and its
  `/compat`, `/models`, `/oauth`, and `/providers/all` subpaths to pi's own
  copy. The root and `/compat` both resolve to the extension view
  (`pi-ai-extension-view.js`), which re-exports `/compat` plus TypeBox's
  `Type`. Other subpaths, such as
  `@earendil-works/pi-ai/api/openai-completions`, are not mapped.
  `src/index.ts` therefore takes the stream implementation from
  `openAICompletionsApi()` in `@earendil-works/pi-ai/compat`.
  (`pi-coding-agent/dist/core/extensions/loader.js`)
- `pi.registerProvider()` with a complete `Provider` object registers a native
  provider. When `~/.pi/agent/models.json` also defines `zdr-router`,
  pi composes the two definitions, so a leftover entry there changes what pi
  registers.

## Auth

- `pi auth login` lists an API-key provider only when its
  `auth.apiKey.login` is defined. (`pi-ai/dist/auth/types.d.ts`)
- `ApiKeyAuth.resolve()` receives the key saved with `/login` as
  `credential`. Reading `ZDR_ROUTER_API_KEY` is the provider's job.
- When `resolve()` returns `undefined`, pi treats the provider as not
  configured: it resolves no auth and skips the network phase of
  `refreshModels`.

## Models

- `Model.baseUrl` is required, and pi does not fill it from
  `Provider.baseUrl`. The OpenAI client uses it as its base URL, so it must
  include `/v1`. (`pi-ai/dist/types.d.ts`)
- pi calls `refreshModels` twice per refresh: first with
  `allowNetwork: false` and the stored credential, to restore the models
  store, and then, only when the provider is configured, with
  `allowNetwork: true`. In the network phase, `context.credential` comes from
  `resolve()`, so it carries the `ZDR_ROUTER_API_KEY` key as well as a stored
  one. (`pi-ai/dist/models.js`, `runProviderRefreshPhase`)
- `context.baseUrl` is the registered provider's `baseUrl`, including
  overrides that pi applies from its configuration.
- pi-ai's contract for `refreshModels` says that implementations retain their
  previous list on failure. (`pi-ai/dist/models.d.ts`)
