# A self-reference takes precedence over an explicit package map target

Run with Node.js 26.5.1 and separate Rspack checkouts at merge base
`c04056283648885145b00fce37e270323a25cbca` and PR head
`a5176af72432e502d516d07677e14164b6cbd8fd`.

```sh
node verify.mjs /path/to/base /path/to/head
```

An app and a second copy of it both export `./self`. The app's dependency
table explicitly points its own name at the second copy.
The script exercises Node's real startup flag and builds each checkout's Rust
resolver using its pinned toolchain. It uses the same fixture for every lookup.

| Lookup | Result |
| --- | --- |
| Node.js without the flag, and Rspack base | Current package |
| Node.js with the map | Second package |
| Rspack head with the map | Current package |

The result concerns which package implements the import. No cache reuse or
concurrent requests are involved. The PR's feature test explicitly expects
self-resolution first. Node's CommonJS pseudocode also lists self-resolution
first, although the tested Node runtime chooses the map target.
