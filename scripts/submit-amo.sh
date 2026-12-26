#!/usr/bin/env bash
# Submits the release built by release-extension.sh to addons.mozilla.org as a listed version, with its source archive.
# Needs WEB_EXT_API_KEY and WEB_EXT_API_SECRET in ENV_FILE (default .env). Run release-extension.sh first.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
fail() { echo "submit-amo: $*" >&2; exit 1; }

ENV_FILE="${ENV_FILE:-$ROOT/.env}"
[ -f "$ENV_FILE" ] || fail "no $ENV_FILE with WEB_EXT_API_KEY and WEB_EXT_API_SECRET (https://addons.mozilla.org/developers/addon/api/key/)"
VERSION="$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' packages/extension/package.json | head -1)"
OUT="release/$VERSION"
SRC="$OUT/kedzie-$VERSION-source.zip"
MANIFEST=packages/extension/dist/firefox/manifest.json
[ -f "$SRC" ] && [ -f "$OUT/BUILD-INFO" ] || fail "no release files in $OUT, run scripts/release-extension.sh"
grep -qx "commit $(git rev-parse HEAD)" "$OUT/BUILD-INFO" || fail "$OUT was built from another commit, rerun scripts/release-extension.sh"
[ -z "$(git status --porcelain)" ] || fail "working tree not clean"
grep -q "\"version\": \"$VERSION\"" "$MANIFEST" || fail "dist/firefox is not version $VERSION, rerun scripts/release-extension.sh"
# AMO serves updates for listed add-ons itself and rejects an update_url.
grep -q '"update_url"' "$MANIFEST" && fail "dist/firefox is a self-hosted build (update_url), rerun scripts/release-extension.sh"

TMP_ENV="$(mktemp)"
trap 'rm -f "$TMP_ENV"' EXIT
grep -E '^WEB_EXT_API_(KEY|SECRET)=' "$ENV_FILE" > "$TMP_ENV" || true
[ "$(wc -l < "$TMP_ENV")" -eq 2 ] || fail "$ENV_FILE must set WEB_EXT_API_KEY and WEB_EXT_API_SECRET"

cd packages/extension
DNODE_ENV_FILE="$TMP_ENV" ../../scripts/dnode npx web-ext sign --channel=listed --approval-timeout 0 \
  --source-dir dist/firefox --artifacts-dir dist/signed-listed \
  --amo-metadata amo-metadata.json --upload-source-code "../../$SRC"
echo "submitted $VERSION for review: https://addons.mozilla.org/developers/addons"
