# pi-hellocloud

A [pi](https://github.com/earendil-works/pi) package that registers HelloCloud
(<https://router.hello.ai/docs>) as the model provider `zdr-router`, so that
you can run `pi --model zdr-router/<model id>`.

The extension fetches the model list from HelloCloud's `GET /v1/models`, hides
models that are not general chat models, and fills in what the API does not
report: each model's output limit and the `reasoning_effort` values it accepts.
pi's `/thinking` therefore offers only levels that HelloCloud accepts for the
selected model.

## Install

```sh
pi install npm:@mahito1594/pi-hellocloud
```

To install from GitHub instead, pin a release tag:
`pi install git:github.com/mahito1594/pi-hellocloud@v0.1.1`.

To try a local checkout without installing it, run `pi -e ./` from the
repository root.

If `~/.pi/agent/models.json` defines a provider named `zdr-router`, remove it
first. pi merges that definition into the one this extension registers.

## Configure

The extension needs a HelloCloud API key, which you can issue at
<https://router.hello.ai/console/>. It looks for the key in this order:

1. The key saved with `/login` (choose "Sign in with an API key", then
   HelloCloud).
2. The `ZDR_ROUTER_API_KEY` environment variable.

Without a key, the `zdr-router` models do not appear in `/model`.

| Environment variable  | Meaning                                                                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `ZDR_ROUTER_API_KEY`  | API key, used when no key was saved with `/login`                                                                                     |
| `ZDR_ROUTER_BASE_URL` | API root without `/v1` (default `https://api.router.hello.ai`). The extension appends `/v1`. Set it to route requests through a proxy |

### Behind a credential-injecting proxy

When pi runs in a sandbox whose proxy adds the real key to each request, pi
should only see a placeholder token in `ZDR_ROUTER_API_KEY` and the proxy URL
in `ZDR_ROUTER_BASE_URL`. In that setup, do not save a HelloCloud key with
`/login`: a saved key takes precedence over `ZDR_ROUTER_API_KEY`, and it is
stored in `~/.pi/agent/auth.json`, where processes in the sandbox can read it.

## Models

The model list is cached in pi's models store and fetched again after 4 hours.
When pi starts offline, it uses the cached list; without one, or when the first
fetch fails, it uses a built-in list of HelloCloud's chat models.

| Thinking level       | Sent as `reasoning_effort`                                                               |
| -------------------- | ---------------------------------------------------------------------------------------- |
| `off`                | `none`, or not offered for models that cannot stop thinking (`glm-5.3`, `glm-5.3-flash`) |
| `minimal` to `xhigh` | The value of the same name, offered only when the model accepts it                       |
| `max`                | Not offered                                                                              |

A model that appears in `/v1/models` but is not yet in the extension's
catalog is registered without thinking levels and with pi's default output
limit. pi then sends no `reasoning_effort`, so the model uses its own default.

## License

MIT
