#!/usr/bin/env bash
# Builds the Firefox add-on, has Mozilla sign it (unlisted) and uploads the xpi to the Forgejo package registry.
# Needs WEB_EXT_API_KEY and WEB_EXT_API_SECRET in ENV_FILE (default .env) and FORGEJO_TOKEN or an fj login.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

ENV_FILE="${ENV_FILE:-$ROOT/.env}"
[ -f "$ENV_FILE" ] || { echo "no $ENV_FILE with WEB_EXT_API_KEY and WEB_EXT_API_SECRET (https://addons.mozilla.org/developers/addon/api/key/)" >&2; exit 1; }
[ -f packages/pipeline/out/index.json ] || { echo "build the index first (packages/pipeline: npm start)" >&2; exit 1; }
UPDATE_URL="${UPDATE_URL:-https://git.hauptstadt.monster/api/packages/manzari/generic/kedzie-updates/current/updates.json}"
if [ -z "${FJ_KEYS:-}" ]; then
  for f in "${XDG_DATA_HOME:-}/forgejo-cli/keys.json" "$HOME/.local/share/forgejo-cli/keys.json"; do
    [ -f "$f" ] && { FJ_KEYS="$f"; break; }
  done
fi
VERSION="$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' packages/extension/package.json | head -1)"

TMP_ENV="$(mktemp)"
trap 'rm -f "$TMP_ENV"' EXIT
cat "$ENV_FILE" > "$TMP_ENV"
printf '\nUPDATE_URL=%s\nNO_ZIP=1\n' "$UPDATE_URL" >> "$TMP_ENV"
for v in INDEX_URL CONTACT_EMAIL INDEX_PUBLIC_KEY; do
  [ -n "${!v:-}" ] && printf '%s=%s\n' "$v" "${!v}" >> "$TMP_ENV"
done
[ -n "${REPORT_URL:-}" ] && printf 'REPORT_URL=%s\n' "$REPORT_URL" >> "$TMP_ENV"

cd packages/extension
# Mozilla signs a version once: keep the signed file and only upload it on a rerun.
if ls dist/signed/*"$VERSION".xpi >/dev/null 2>&1; then
  echo "dist/signed already holds $VERSION, skipping build and signing"
else
DNODE_ENV_FILE="$TMP_ENV" ../../scripts/dnode sh -c \
  'node scripts/build.mjs firefox && npx web-ext lint --self-hosted --source-dir dist/firefox && npx web-ext sign --channel=unlisted --source-dir dist/firefox --artifacts-dir dist/signed'
fi
cd "$ROOT"

MOUNT=()
[ -n "${FJ_KEYS:-}" ] && MOUNT=(-v "$FJ_KEYS":/run/fj-keys.json:ro -e FJ_KEYS=/run/fj-keys.json)
docker run --rm --user "$(id -u):$(id -g)" --env-file "$TMP_ENV" "${MOUNT[@]}" \
  -v "$ROOT":/repo -w /repo "${DNODE_IMAGE:-node:24}" node scripts/publish-firefox.mjs
