# Kedzie accuracy harness

Test sets and checks for the release targets in `docs/plan.md` ("Testing and accuracy"). Run everything through `../../scripts/dnode`.

| Area | Test set | Target | How to run |
| --- | --- | --- | --- |
| Journal identification (phase 1) | `fixtures/pages`: 2 saved pages from each of 30 publisher platforms | >= 95% correct | `../../scripts/dnode npm test` |
| Wrong red flags | 200 whitelisted journals from an index | 0 red (disputed allowed) | `../../scripts/dnode node scripts/whitelist-red.mjs ../pipeline/out/index.json` |
| Blacklist coverage | 200 blacklist entries from an index | >= 95% flagged or disputed | `../../scripts/dnode node scripts/blacklist-coverage.mjs <index.json>` |
| DOI resolution (phase 2) | `sets/dois-1000.json` | >= 98% resolved | `../../scripts/dnode node scripts/doi-resolution.mjs` |
| Text matching (phase 3) | 500 citations from `fixtures/citations` | >= 95% of shown markers correct | sheet, label, score (below) |
| Page impact | citation fixtures with about 100 references | < 200 ms blocking time | in the extension e2e suite, using `fixtures/citations` |

Only `npm test` runs by default. The scripts that look up DOIs or citations run the extension's lookup code directly in Node against Crossref, so they need the network but no backend (optional `CONTACT_EMAIL` env for Crossref's polite pool). They exit non-zero on FAIL.

## Fixtures

- `fixtures/pages/manifest.json`: per page the file, platform, original URL, `fetchedVia` (live or wayback), fetch date, DOI and the expected journal title and ISSNs from Crossref. Pages without usable data are `status: "missing"` with a reason.
- `fixtures/citations/manifest.json`: citation-heavy pages (Wikipedia, PubMed search, news) and the DOIs found in each.
- Refetch with `scripts/fetch-fixtures.mjs [platform-id ...]` and `scripts/fetch-citations.mjs`. Platform list: `scripts/platforms.mjs`. Pages are stripped of scripts (except JSON-LD), styles, SVG and event attributes.

## Scripts

- `build-doi-set.mjs`: samples 1,000 DOIs from Crossref (`CONTACT_EMAIL` env is sent as mailto) into `sets/dois-1000.json`.
- `doi-resolution.mjs`: resolves the set through the extension's lookup code (Crossref, batches of 50).
- `whitelist-red.mjs` / `blacklist-coverage.mjs`: evaluate sampled index entries with core `loadIndex` and `evaluate`, all sources enabled. Seeded sampling, so runs are repeatable. The blacklist check needs an index compiled with blacklist sources.
- `text-matching-sheet.mjs`: extracts up to 500 reference strings, matches them through the extension's lookup code (Crossref `query.bibliographic`), writes `sets/text-matching-sheet.csv`. A human fills the `correct` column (y/n) for rows with a `matched_doi`, then `text-matching-score.mjs [csv]` reports precision.
