# A shared tsconfig cache reuses the preset selected by another package map

[Rspack PR #16683](https://github.com/web-infra-dev/rspack/pull/16683)

Tested on Linux x86_64 with Node.js 22.16.0 and Rust nightly-2026-11-13. The probe calls the real Rust resolver on a temporary filesystem fixture.

## Run

With separate Rspack checkouts at merge base `c04056283648885145b00fce37e270323a25cbca` and head `a5176af72432e502d516d07677e14164b6cbd8fd`, run from this case directory:

```sh
node verify.mjs /path/to/base /path/to/head
```

## Expected

With the same tsconfig and different package maps, a cloned resolver and an independent resolver using the second map should select the same preset.

## Observed

On head, the first resolver selects one/value.js. Its clone with the second map also selects one/value.js, while an independent resolver with that second map selects two/value.js. Base uses one node_modules preset, and independent and shared resolvers agree.
