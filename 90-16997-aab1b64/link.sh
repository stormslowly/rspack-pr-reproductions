#!/usr/bin/env bash
set -euo pipefail
checkout="$(cd "${1:-$HOME/git/rspack}" && pwd)"
cd "$(dirname "${BASH_SOURCE[0]}")"
mkdir -p node_modules/.bin
ln -sfn "$checkout/packages/rspack-cli/bin/rspack.js" node_modules/.bin/rspack
