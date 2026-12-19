#!/usr/bin/env bash
# Ejecuta builds y pruebas en copias temporales de los commits auditados.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
unset BITSO_API_KEY BITSO_API_SECRET BITSO_API_ENDPOINT BITSO_BASE_URL MCP_HTTP
while read -r repo upstream commit; do
  git init --quiet --bare "$tmp/$repo.git"
  git -C "$tmp/$repo.git" fetch --quiet --depth=1 "https://github.com/$upstream.git" "$commit"
  mkdir "$tmp/$repo"
  git -C "$tmp/$repo.git" archive "$commit" | tar -xf - -C "$tmp/$repo"
  (
    cd "$tmp/$repo"
    npm ci --ignore-scripts --no-audit --no-fund
    if [[ "$repo" == codespar* ]]; then
      npm run build -w @codespar/mcp-bitso
      npm test -- packages/crypto/bitso/
    else
      npm run build
      if [[ "$repo" == frahman5* ]]; then
        npm test -- --run --passWithNoTests
      else
        npm test -- --run
      fi
    fi
  ) </dev/null >&2
done <<'REPOS'
blaze-xyz-bitso-mcp blaze-xyz/bitso-mcp d8370dee04a7bac8bd09688320de4c7756168015
frahman5-bitso-mcp frahman5/bitso-mcp 58d3e42eba051840559cd3838a7fe3864332e0bc
codespar-mcp-dev-latam codespar/mcp-dev-latam d0a519ad3ce12b701c361bed27a62a866d744094
REPOS
cd "$tmp"
node "$here/comprobar.mjs"
