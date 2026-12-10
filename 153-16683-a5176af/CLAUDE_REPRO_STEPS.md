# A package imports alias fails for a file-valued package map entry

[Rspack PR #16683](https://github.com/web-infra-dev/rspack/pull/16683)

Tested on Linux x86_64 with Node.js 22.16.0 and Rust nightly-2026-11-13. The probe calls the real Rust resolver on a temporary filesystem fixture.

## Run

With separate Rspack checkouts at merge base `c04056283648885145b00fce37e270323a25cbca` and head `a5176af72432e502d516d07677e14164b6cbd8fd`, run from this case directory:

```sh
node verify.mjs /path/to/base /path/to/head
```

## Expected

A bare request and a package.json imports alias targeting that same request should resolve the mapped file.

## Observed

On head, runtime resolves to runtime.cjs and #runtime reports Cannot find module 'runtime'. The equivalent node_modules package on base resolves both requests to runtime.cjs. The fixture issues both requests from the app directory.
