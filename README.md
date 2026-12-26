# Kedzie

Kedzie is a browser extension for Firefox, Chrome and Edge. For the journal or article on a page, and for the references on it, it shows which public lists the journal appears on (DOAJ, MEDLINE) and whether an article is recorded as retracted (Retraction Watch), each with the list's name and date. It reports what the lists say and does not rate journals.

The page you are on is checked on your device against a list that ships in the extension. Only DOIs, PubMed IDs and, if you switch it on, citation text leave the browser, straight to Crossref and PubMed. There is no Kedzie server. Details: [privacy policy](docs/legal/privacy-policy.md).

Found a wrong result? [Open an issue](https://github.com/manzari/kedzie/issues/new); [docs/corrections.md](docs/corrections.md) says how corrections are handled.

Plan: [docs/plan.md](docs/plan.md). Package contracts: [docs/contracts.md](docs/contracts.md).

| Package | Purpose |
| --- | --- |
| `packages/core` | Normalisation, index loading, verdict engine, citation matching |
| `packages/pipeline` | Fetches the lists and compiles `index.json` |
| `packages/extension` | MV3 extension for Chrome, Edge and Firefox; looks up DOIs and citations at Crossref and PubMed directly |
| `packages/accuracy` | Test sets and accuracy harness |

All Node commands run in Docker via `scripts/dnode` from inside a package directory. Set `DNODE_IMAGE=mcr.microsoft.com/playwright:v1.64.1-noble` for browser tests and `DNODE_NETWORK=host` where a test needs the host network.

## Run it

```sh
cd packages/pipeline && ../../scripts/dnode sh -c "npm install && npm run build && npm start"   # out/index.json, ~75 s
cd packages/extension && ../../scripts/dnode sh -c "npm install && npm run build"
```

Load `packages/extension/dist/chrome` as an unpacked extension, or `dist/firefox` via `about:debugging`. Zips for the stores are in `dist/`. There is no server to deploy: the extension calls the Crossref and NCBI APIs directly from the browser.

Extension build environment variables: `INDEX_URL` (static base URL serving `index.json` and `index.meta.json` for weekly list updates; without it the list changes only with extension updates), `CONTACT_EMAIL` (maintainer address sent to Crossref as `mailto` and to NCBI, which raises the rate limits), `INDEX_PUBLIC_KEY` (verifies the index signature), `REPORT_URL`, `UPDATE_URL`.

Publishing a new list: run `npm start` in `packages/pipeline` (with `INDEX_SIGNING_KEY` in the environment to sign), then from the repo root `DNODE_ENV_FILE=.env scripts/dnode node scripts/publish-index.mjs`. It needs `INDEX_URL` pointing at a Forgejo generic package URL and `FORGEJO_TOKEN`.

Tests per package: `../../scripts/dnode npm test`. Extension browser tests:

| Command (in `packages/extension`) | What it covers |
| --- | --- |
| `npm run e2e` (Playwright image) | Chromium: verdicts on sample pages, popup, axe accessibility audit of popup, settings and markers in light and dark mode |
| `npm run e2e:firefox` (image from `e2e/firefox/Dockerfile`) | Firefox: the same verdict and popup cases with selenium + geckodriver |
| `npm run e2e:real` (Playwright image, `DNODE_NETWORK=host`, network access to Crossref) | Real index on saved Wikipedia, PubMed and news pages, blocking-time budget |

CI: `.forgejo/workflows/ci.yml` (type-checks, unit tests, build with Firefox lint, Chromium e2e).

## Documents

- [docs/decisions.md](docs/decisions.md): every implementation decision and the open questions for the owner.
- [docs/corrections.md](docs/corrections.md): how error reports become entries in the public overrides file.
- [docs/legal/](docs/legal/): drafts of the privacy policy, store listings, wording inventory for legal review and permission requests (not legal advice).
- [promo/](promo/): landing page on the apppage engine (texts in `promo/i18n/en.yml`, legal config in `promo/engrossify.yaml`). Build locally with `docker build --build-arg ALLOW_PLACEHOLDER_LEGAL=1 -t kedzie-promo promo`; regenerate its screenshots with `DNODE_IMAGE=mcr.microsoft.com/playwright:v1.64.1-noble ../../scripts/dnode npm run promo:shots` in `packages/extension`. Open points: decision D-14.
- [docs/release-checklist.md](docs/release-checklist.md): what is left before the first release, and the per-release steps; `scripts/release-extension.sh` builds the store zips, a source archive and checksums, `scripts/submit-amo.sh` submits the Firefox build to addons.mozilla.org.
- [BUILDING.md](BUILDING.md): rebuilding a release from its source archive (for store reviewers).

## Status against the plan

| Target (plan) | Result |
| --- | --- |
| Journal identification ≥ 95% on 30 platforms | 4/4 pages correct, but only 2 platforms (PLOS, Frontiers) are saved in this repository: only openly licensed pages are kept here, most publishers block bots and web.archive.org rate-limited the build host. Run `packages/accuracy/scripts/fetch-fixtures.mjs --missing` for a local set. |
| No whitelisted journal flagged red | 0 of 200 red |
| Blacklist coverage ≥ 95% | Not measurable yet: no blacklist is enabled (see below) |
| DOI resolution ≥ 98% | 1,000/1,000 via Crossref (the set is sampled from Crossref, so non-Crossref DOIs are not covered) |
| Text matching ≥ 95% of shown markers correct | 500 references from seven Wikipedia articles, matched by text alone and checked against the DOI each reference already cites: 416 of 419 matches correct (99.3% precision, 91.5% recall on the 458 that carry a DOI). The 42 references without a DOI gave 2 matches; label those in `packages/accuracy/sets/text-matching-sheet.csv`. |
| Page impact < 200 ms blocking for 100 references | 0 ms of long tasks in Chromium on two Wikipedia articles, a PubMed result list and a news article |

Index: 9.3 MB raw, 2 MB gzipped, about 240 ms to load into memory in the service worker.

## Defaults chosen for the plan's open decisions

These are switches in `packages/pipeline/sources.config.json`, not code changes. Details and the full list of open questions: [docs/decisions.md](docs/decisions.md#open-decisions-for-the-owner).

- Shipped and on: DOAJ, MEDLINE (currently indexed journals only, as the second whitelist covering subscription journals) and Retraction Watch.
- Built but off until permission or terms are settled: Hijacked Journal Checker, Beall's 2017 archive, Kscien. Their parsers were written blind because Google Sheets and web.archive.org could not be reached from this host; test them on first use.
- Licensed lists such as Cabells: `local` CSV entries in the config.
- Phase 3 runs on rules only and is off by default (it sends citation text); the optional AI parser is not built.
- Index signing is built but needs a key (`node dist/cli.js --keygen` in `packages/pipeline`).
- Correction requests go to this repository's issues until a public form exists.

## Licence and data

The code is under the [Mozilla Public License 2.0](LICENSE). Copyright Marco Manzari.

The list in the extension is compiled from data of others, which stays under its own terms: the [DOAJ](https://doaj.org) journal metadata (CC0), the [NLM Catalog](https://www.ncbi.nlm.nih.gov/nlmcatalog) list of journals indexed in MEDLINE (U.S. National Library of Medicine), and the [Retraction Watch database](https://doi.org/10.13003/c23rw1d9) (made openly available through Crossref). Journal details are looked up at [Crossref](https://www.crossref.org) and [PubMed](https://pubmed.ncbi.nlm.nih.gov). Kedzie is an independent project, not affiliated with or endorsed by any of them.

The saved test pages in `packages/accuracy/fixtures` are copies of third-party pages (scripts and styles removed) and keep their own licences: Wikipedia articles (CC BY-SA 4.0), PLOS and Frontiers articles (CC BY 4.0), an article from The Conversation (CC BY-ND 4.0) and a PubMed result list (NLM). Their original addresses are in the `manifest.json` next to them.
