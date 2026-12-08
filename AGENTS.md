# AGENTS.md

This repository is a [pi](https://github.com/earendil-works/pi) package that
registers HelloCloud (<https://router.hello.ai/docs>) as the model provider
`hai`. This file is for anyone (human or agent) changing the extension: it
describes how to work in the repository and the design rules the code keeps.

## Development

Pi loads the extension with jiti and runs the TypeScript sources directly, so
the package has no build step and no `dist/`. `package.json` points
`pi.extensions` at `./src/index.ts`.

| Command          | What it does                                                  |
| ---------------- | ------------------------------------------------------------- |
| `pnpm install`   | Installs the dev dependencies (Node is pinned in `mise.toml`) |
| `pnpm typecheck` | Runs `tsc --noEmit`                                           |
| `pnpm lint`      | Runs `biome check` (lint and format check)                    |
| `pnpm format`    | Runs `biome check --write`                                    |
| `pnpm test`      | Runs `vitest run`                                             |
| `pnpm check`     | Runs typecheck, lint, and test in order                       |

`pnpm check` is the definition of done: every change must pass it.

To try the extension in pi without installing it, run `pi -e ./` from the
repository root. Remove any `hai` provider from `~/.pi/agent/models.json` first,
because a provider defined there collides with the one this extension
registers.

Formatting settings (2-space indentation, LF, final newline) live in
`.editorconfig`, and Biome reads them through `formatter.useEditorconfig`.
Keep formatting settings out of `biome.json`, because Biome gives settings in
`biome.json` precedence over `.editorconfig` and the two would drift.

Write code, comments, documentation, and commit messages in English. Commit
messages follow Conventional Commits so that releases can later be automated
from them, and user-visible changes go into `CHANGELOG.md`, which pi shows
after a package update.

## Dependencies

The package has no runtime `dependencies`; Node's built-in `fetch` covers HTTP.
Pi provides `@earendil-works/pi-ai` and `@earendil-works/pi-coding-agent` to
extensions, so they are optional `peerDependencies` with a `"*"` range, and
exact versions in `devDependencies` are used only for type checking and tests.
When you raise the dev versions, re-run `pnpm check` and re-check the
extension in pi, because pi-ai's provider API changes between releases.

## Module responsibilities

The code is split into a thin entry point that depends on pi and pure
functions that do not, so that most behavior can be tested without pi.

| File             | Responsibility                                                                                                                                                                         |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/index.ts`   | Extension entry point. Registers the provider. Its header comment documents how to run the extension under a credential-injecting proxy, such as the reverse proxy of the nono sandbox |
| `src/config.ts`  | Constants (provider ID, default base URL, environment variable names, TTL) and base URL resolution from `HAI_BASE_URL`                                                                 |
| `src/auth.ts`    | API key resolution: the key saved with `/login` first, then `HAI_API_KEY`                                                                                                              |
| `src/catalog.ts` | Per-model output limits and accepted `reasoning_effort` values transcribed from HelloCloud's model docs, the exclusion rules, and the fallback model list                              |
| `src/models.ts`  | Pure functions that turn a `/v1/models` response and the catalog into pi `Model` objects                                                                                               |
| `src/refresh.ts` | `refreshModels`: TTL, offline start, and fallback to the built-in list on failure                                                                                                      |

## Design rules

- Validate external input (the `/v1/models` response and environment
  variables) at the boundary before using it. Real responses contain entries
  such as `test` that lack `context_length` and `architecture`.
- Never write API keys, proxy tokens, or `Authorization` headers to logs,
  error messages, or the models store.
- Take `fetch` and the current time as parameters so that tests can replace
  them.
- In `refreshModels`, pass `context.signal` to `fetch` and rethrow when the
  request is aborted; fall back to the built-in model list on any other
  failure, so that pi always has models to offer.
- Do not store `baseUrl` on the `Model` objects saved to the models store; let
  them inherit the provider's `baseUrl`. A credential-injecting proxy listens
  on a different local URL each time it starts, and a stored URL would go
  stale.
- Before using a pi-ai API, confirm its existence and meaning in the type
  definitions under `node_modules/@earendil-works/pi-ai/dist/`. Third-party
  provider extensions written for older pi releases are useful references but
  may use APIs that have since changed.
- Set an `openai-completions` compat flag only after confirming that
  HelloCloud's actual behavior requires it.
