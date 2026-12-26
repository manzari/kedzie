#!/usr/bin/env bash
# Builds store-ready extension zips, a source archive for AMO review and SHA256SUMS into release/<version>/.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

INDEX_URL="${INDEX_URL:-}"
CONTACT_EMAIL="${CONTACT_EMAIL:-}"
case "$INDEX_URL" in ""|https://*) ;; *) echo "INDEX_URL must be https://" >&2; exit 1 ;; esac
[ -z "$INDEX_URL" ] && echo "note: INDEX_URL not set, the list only changes with extension updates" >&2
REPORT_URL="${REPORT_URL:-}"
INDEX_PUBLIC_KEY="${INDEX_PUBLIC_KEY:-}"
[ -n "$INDEX_URL" ] && [ -z "$INDEX_PUBLIC_KEY" ] && echo "warning: INDEX_PUBLIC_KEY not set, index updates will not be signature-checked" >&2
[ -n "$(git status --porcelain)" ] && { echo "working tree not clean" >&2; exit 1; }
[ -f packages/pipeline/out/index.json ] || { echo "build the index first (packages/pipeline: npm start)" >&2; exit 1; }

VERSION="$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' packages/extension/package.json | head -1)"
OUT="release/$VERSION"
rm -rf "$OUT" && mkdir -p "$OUT"

ENV_FILE="$(mktemp)"
trap 'rm -f "$ENV_FILE"' EXIT
printf 'INDEX_URL=%s\nCONTACT_EMAIL=%s\nREPORT_URL=%s\nINDEX_PUBLIC_KEY=%s\n' "$INDEX_URL" "$CONTACT_EMAIL" "$REPORT_URL" "$INDEX_PUBLIC_KEY" > "$ENV_FILE"
(cd packages/extension && DNODE_ENV_FILE="$ENV_FILE" ../../scripts/dnode sh -c 'npm ci --no-audit --no-fund >/dev/null && npm test >/dev/null && npm run build && npx web-ext lint --source-dir dist/firefox')

cp "packages/extension/dist/kedzie-chrome-$VERSION.zip" "packages/extension/dist/kedzie-firefox-$VERSION.zip" "$OUT/"
# The source archive carries the index and the build settings, so a reviewer can rebuild the same files (BUILDING.md).
grep -v '=$' "$ENV_FILE" > "$OUT/BUILD-ENV" || true
SRC="kedzie-$VERSION-source"
git archive --format=zip \
  --prefix="$SRC/packages/pipeline/out/" --add-file=packages/pipeline/out/index.json \
  --prefix="$SRC/" --add-file="$OUT/BUILD-ENV" \
  -o "$OUT/$SRC.zip" HEAD
cp packages/pipeline/out/index.meta.json "$OUT/index.meta.json"
(cd "$OUT" && sha256sum ./*.zip index.meta.json > SHA256SUMS)
printf 'version %s\ncommit %s\nindex-url %s\nsigned-updates %s\n' "$VERSION" "$(git rev-parse HEAD)" "${INDEX_URL:-none}" "$([ -n "$INDEX_PUBLIC_KEY" ] && echo yes || echo no)" > "$OUT/BUILD-INFO"
echo "release files in $OUT"
