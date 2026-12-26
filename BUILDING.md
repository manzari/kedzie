# Building the extension from source

These steps rebuild the files of a release. They are what Mozilla's reviewers need for the source archive submitted with each version.

## Requirements

- Linux or macOS
- Node.js 24 with npm 11 (the release is built in the `node:24` Docker image), or Docker

No other tools are installed globally. The build uses esbuild to bundle the TypeScript in `packages/extension/src` and `packages/core/src` into one script per entry point. Nothing is minified or obfuscated.

## Steps

From the root of the source archive:

```sh
cd packages/extension
set -a; [ -f ../../BUILD-ENV ] && . ../../BUILD-ENV; set +a
npm ci
npm run build
```

With Docker instead of a local Node.js:

```sh
cd packages/extension
DNODE_ENV_FILE=../../BUILD-ENV ../../scripts/dnode sh -c "npm ci && npm run build"
```

(Leave `DNODE_ENV_FILE` out if the archive has no `BUILD-ENV` or it is empty.)

Result: `packages/extension/dist/firefox/` (unpacked) and `packages/extension/dist/kedzie-firefox-<version>.zip`; the Chrome and Edge build is next to it in `dist/chrome/`.

## What the archive contains beyond the repository

- `BUILD-ENV`: the build settings of this release (any of `INDEX_URL`, `CONTACT_EMAIL`, `REPORT_URL`, `INDEX_PUBLIC_KEY`). They are compiled into the scripts as constants. The file is empty when the defaults were used.
- `packages/pipeline/out/index.json`: the journal list that ships in the extension as `data/index.json.gz`. It is data, compiled by `packages/pipeline` from DOAJ, the NLM Catalog (MEDLINE) and the Retraction Watch database on the release date. Rebuilding it (`npm ci && npm run build && npm start` in `packages/pipeline`) downloads the lists as they are that day, so the result differs from the shipped file; the build therefore uses the copy in the archive.

## Generated and third-party files in the package

| File in the package | Source |
| --- | --- |
| `background.js`, `identify.js`, `citations.js`, `popup/popup.js`, `options/options.js` | esbuild bundles of `packages/extension/src` and `packages/core/src` (no third-party runtime libraries) |
| `manifest.json` | `packages/extension/scripts/manifest.mjs` |
| `data/index.json.gz`, `data/index.meta.json` | gzip and checksum of `packages/pipeline/out/index.json` |
| `icons/` | `packages/extension/scripts/make-icons.mjs` |
| HTML and CSS | copied unchanged from `packages/extension/src` |
