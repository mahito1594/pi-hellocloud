# Changelog

## [0.2.1](https://github.com/mahito1594/pi-hellocloud/compare/v0.2.0...v0.2.1) (2026-12-29)


### Features

* **catalog:** update the model table to 2026-12-27 ([#22](https://github.com/mahito1594/pi-hellocloud/issues/22)) ([e339ee1](https://github.com/mahito1594/pi-hellocloud/commit/e339ee19a8df8821ca44891dbc17407639ce7b78))

## [0.2.0](https://github.com/mahito1594/pi-hellocloud/compare/v0.1.1...v0.2.0) (2026-12-26)


### ⚠ BREAKING CHANGES

* **provider:** The provider ID changes from hai to zdr-router, HAI_API_KEY to ZDR_ROUTER_API_KEY, and HAI_BASE_URL to ZDR_ROUTER_BASE_URL. To migrate, rename the environment variables, and replace hai/<model id> with zdr-router/<model id> in your pi settings. If you saved the key with /login, save it again for HelloCloud and remove the old hai entry with /logout, because the key otherwise stays in ~/.pi/agent/auth.json. The old variables are ignored without a warning: if only HAI_BASE_URL is set, requests go directly to the official API instead of your proxy.

### Features

* **provider:** rename the provider to zdr-router and use ZDR_ROUTER_* variables ([d45ec40](https://github.com/mahito1594/pi-hellocloud/commit/d45ec40a41ea98fd5a016b79bb2aa9eed7b35641))

## [0.1.1] - 2026-12-09

- Publish the package to npm as `@mahito1594/pi-hellocloud`. Install it with
  `pi install npm:@mahito1594/pi-hellocloud`.

## [0.1.0] - 2026-12-09

- Register HelloCloud (`hai`) as a pi model provider.
