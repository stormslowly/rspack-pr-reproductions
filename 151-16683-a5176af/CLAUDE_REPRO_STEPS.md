# A tsconfig package extends loses its package map from the resolution dependencies

[Rspack PR #16683](https://github.com/web-infra-dev/rspack/pull/16683)

Tested on Linux x86_64 with Node.js 22.16.0 and Rust nightly-2026-11-13. The probe calls the real Rust resolver on a temporary filesystem fixture.

## Run

With separate Rspack checkouts at merge base `c04056283648885145b00fce37e270323a25cbca` and head `a5176af72432e502d516d07677e14164b6cbd8fd`, run from this case directory:

```sh
node verify.mjs /path/to/base /path/to/head
```

## Expected

The alias comes from the preset selected by the map. Its resolution should report that map as a file dependency, just as a direct resolution of the preset does.

## Observed

On head, resolving the alias reports the tsconfig and omits the map. Direct resolution reports the map. Editing only the map changes the fresh alias resolution from one/value.js to two/value.js. The base resolves the equivalent preset through node_modules. This probes the dependency list consumed by the compiler, without running a watch build.
