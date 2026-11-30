# A package import discards the application's browser mapping

The application's `imports` field maps `#transport` to `["transport/native.js", "./browser.js"]`. Its `browser` field redirects `transport/native.js` to `./browser.js`. The dependency disables its own `./native.js`. The entry calls `require('#transport')`. webpack resolves the external target from the application and honors the application's redirect. [External imports target resolution](https://github.com/webpack/enhanced-resolve/blob/66e2e72b992d779fe1063a09c3e855aae8e09ded/lib/ImportsFieldPlugin.js#L218-L247)

## Observed on Linux

| Engine | `#transport` resolves to | bundle export | direct `transport/native.js` | direct `./browser.js` |
| --- | --- | --- | --- | --- |
| Rspack base | `browser.js` | `"browser transport"` | `browser.js` | `browser.js` |
| Rspack PR | `false` | `{}` | `browser.js` | `browser.js` |
| webpack 5.112.2 | `browser.js` | `"browser transport"` | `browser.js` | `browser.js` |

## Run the comparison

Use Linux x86-64 with glibc and Node.js 22.16 or newer. Run these commands from this case directory. The verifier starts a fresh Node process per engine, checks the loaded native binary and executes each emitted bundle.

```sh
work=$(mktemp -d)
npm install --prefix "$work" --no-save --no-package-lock --ignore-scripts --omit=optional \
  @rspack-canary/core@2.3.4-canary-8e506f27-20261120172223 webpack@5.112.2 enhanced-resolve@5.27.0
export NODE_PATH="$work/node_modules"
artifact=bindings-x86_64-unknown-linux-gnu
gh run download 44714715207 -R web-infra-dev/rspack -n "$artifact" -D "$work/base"
gh run download 44801695822 -R web-infra-dev/rspack -n "$artifact" -D "$work/head"
file=rspack.linux-x64-gnu.node
node verify.mjs --live "$work/base/$file" "$work/head/$file"
```

The base binary was built at `8e506f27445c4638dec89a721a87b1bae9af1a44`. The PR binary was built at `328d8744bc9a74c22b8b3cda3db1e3b76e410d0f`. Its parents are the base and `6580852d325c1a2f2681c781da6bd2ce3dad982a`, and its tree matches the reviewed commit. [Base build](https://github.com/web-infra-dev/rspack/actions/runs/44714715207/job/136215254003) · [PR build](https://github.com/web-infra-dev/rspack/actions/runs/44801695822/job/136515457200)
