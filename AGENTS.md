# AGENTS.md

This repository is a [pi](https://github.com/earendil-works/pi) package that
registers HelloCloud (<https://router.hello.ai/docs>) as the model provider
`zdr-router`. This file is for anyone (human or agent) changing the extension:
it describes how to work in the repository and the design rules the code keeps.

## Development

Pi loads the extension with jiti and runs the TypeScript sources directly, so
the package has no build step and no `dist/`. `package.json` points
`pi.extensions` at `./src/index.ts`.

| Command             | What it does                                                  |
| ------------------- | ------------------------------------------------------------- |
| `pnpm install`      | Installs the dev dependencies (mise provides Node and pnpm)   |
| `pnpm typecheck`    | Runs `tsc --noEmit`                                           |
| `pnpm lint`         | Runs `biome check` (lint and format check)                    |
| `pnpm format`       | Runs `biome check --write`                                    |
| `pnpm update-biome` | Updates Biome, migrates its config, and reformats the sources |
| `pnpm test`         | Runs `vitest run`                                             |
| `pnpm check`        | Runs typecheck, lint, and test in order                       |

`pnpm check` is the definition of done: every change must pass it. GitHub
Actions runs it on pushes to `main` and on pull requests
(`.github/workflows/check.yml`).

The tests call the provider directly and never load it through pi. To see a
change in pi itself, run `pi -e ./` from the repository root, which loads the
working tree for one session without installing the package.

Formatting settings (2-space indentation, LF, final newline) live in
`.editorconfig`, and Biome reads them through `formatter.useEditorconfig`.
Keep formatting settings out of `biome.json`, because Biome gives settings in
`biome.json` precedence over `.editorconfig` and the two would drift.

Write code, comments, documentation, and commit messages in English. Follow
Conventional Commits, so that release-please can derive the next version and
`CHANGELOG.md` from the commit messages. pi shows the new changelog entries
after a package update. Do not edit `CHANGELOG.md` by hand; describe a
user-visible change in a `feat` or `fix` commit.

Biome updates can change the configuration schema and formatter output, so
Dependabot ignores `@biomejs/biome`. Update it with `pnpm update-biome` and
commit the resulting `biome.json` and source formatting changes together.

## Dependencies

The package has no runtime `dependencies`; Node's built-in `fetch` covers HTTP.
Pi provides `@earendil-works/pi-ai` and `@earendil-works/pi-coding-agent` to
extensions, so they are optional `peerDependencies` with a `"*"` range. Their
exact versions in `devDependencies` are used only for type checking and tests.

## Design rules

- Only `src/index.ts` imports runtime values from pi's packages; the other
  modules use type-only imports. This keeps most behavior testable without
  pi.
- Validate external input (the `/v1/models` response and environment
  variables) at the boundary before using it, because real responses contain
  entries that lack the fields chat models have.
- Never write API keys, proxy tokens, or `Authorization` headers to logs,
  error messages, or the models store.
- Take `fetch` and the current time as parameters so that tests can replace
  them.
- Keep a model list available to pi at all times. `refreshModels` rethrows
  only when pi aborts the request; after any other failure it leaves the
  list already in place, following pi-ai's contract for `refreshModels`.
- Do not store `baseUrl` on the models saved to the models store. A
  credential-injecting proxy listens on a different local URL each time it
  starts, so a stored URL would go stale.
- Before using a pi-ai API, confirm its existence and meaning in the type
  definitions under `node_modules/@earendil-works/pi-ai/dist/`. Third-party
  provider extensions written for older pi releases are useful references but
  may use APIs that have since changed.
- Set an `openai-completions` compat flag only after confirming that
  HelloCloud's actual behavior requires it.

## Further reading

- Read [`docs/pi-behavior.md`](docs/pi-behavior.md) before you raise the pi
  versions in `devDependencies`, or change how the extension imports pi,
  registers the provider, resolves the API key, or refreshes models. It lists
  pi behavior that the tests cannot catch.
