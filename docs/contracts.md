# Contracts

Shared agreements between packages. The plan is in `docs/plan.md`. Product name shown to users: **Kedzie**.

## Layout and ownership

| Path | Owner | Notes |
| --- | --- | --- |
| `packages/core` | core | Pure TypeScript, no DOM, no Node APIs. Types in `src/types.ts`, `src/api.ts` are frozen. |
| `packages/pipeline` | pipeline | Source adapters, index compiler, weekly job entry. Node 24. |
| `packages/extension` | extension-shell, extension-citations | MV3 WebExtension for Chrome, Edge, Firefox. |
| `packages/accuracy` | accuracy | Test sets, fixtures, accuracy harness. |

Each package is independent: own `package.json`, own `node_modules`, own lockfile. `@kedzie/core` is consumed as `"@kedzie/core": "file:../core"` and exports TypeScript source (`./src/index.ts`), so every consumer must bundle (esbuild) or run through vitest.

Frozen files (change only by asking the integrator): `packages/core/src/types.ts`, `packages/core/src/api.ts`, `packages/extension/src/shared/messages.ts`, `packages/extension/src/shared/context.ts`. Adding new exports elsewhere is fine.

## Toolchain rules

- Never run node/npm/npx on the host. Use `scripts/dnode <cmd>` from inside the package directory, e.g. `cd packages/core && ../../scripts/dnode npm test`. Defaults to image `node:24`; set `DNODE_IMAGE=mcr.microsoft.com/playwright:v1.64.1-noble` for browser tests, `DNODE_PORTS` to publish ports, `DNODE_NETWORK=host` if needed.
- npm 11 blocks dependency install scripts. Prefer dependencies that need none. If one does, run `../../scripts/dnode npm approve-scripts <pkg>` and say so in your report.
- TypeScript strict via `tsconfig.base.json` (`noUncheckedIndexedAccess` on, `allowImportingTsExtensions`, `noEmit`). Import local files with the `.ts` extension. Type-check with `tsc -p tsconfig.json`; build with esbuild.
- Tests: vitest. No network access in unit tests: mock `fetch`. Live checks go in clearly named scripts outside the default test run.
- Comments: only where required, one short line, under 200 characters.
- Do not `git commit`, `git add` or touch files outside your ownership; the integrator commits.

## Core API (`packages/core`)

Normalisation (`normalize.ts`):

- `normalizeIssn(s)`: accepts `12345678`, `1234-5678`, `1234 567x`, `ISSN 1234-567X`. Validates the check digit. Returns `NNNN-NNNC` with uppercase X, or `null`.
- `extractIssns(text)`: every valid ISSN in free text, normalised, unique, in order.
- `normalizeDoi(s)`: strips `https://doi.org/`, `http://dx.doi.org/`, `doi:`, `DOI `, URL-decodes, lowercases, trims trailing `.,;:)]}>"'` and a trailing `/`. Must start `10.` + 4–9 digits + `/`. Returns `null` otherwise.
- `extractDois(text)`: all DOIs in text or a URL path (`/doi/10.1002/abc.123`, `/doi/full/10…`, `?doi=10…`), normalised, unique.
- `normalizePmid(s)`: 1–9 digits, optional `PMID:` prefix, whitespace and leading zeros stripped; `null` otherwise. `extractPmidsFromUrl(url)`: PMIDs from `pubmed.ncbi.nlm.nih.gov/<id>`, `ncbi.nlm.nih.gov/pubmed/<id>`, `europepmc.org/article/MED/<id>`.
- `urlKey(url)`: lowercase host without leading `www.` plus path without trailing slash, no scheme, query, hash or port. `https://www.MDPI.com/journal/nutrients/?x` → `mdpi.com/journal/nutrients`. Accepts bare hosts. `null` for non-http(s).
- `urlKeyCandidates(url)`: most specific first: full key, each shorter path prefix, the host, then parent domains down to the registrable domain (treat `co.uk`, `ac.uk`, `org.uk`, `com.au`, `edu.au`, `co.jp`, `ac.jp`, `com.br`, `co.in`, `ac.in`, `co.za`, `ac.za`, `com.cn`, `edu.cn`, `ac.ir`, `ac.id`, `co.id`, `com.ng`, `edu.ng`, `com.pk`, `edu.pk`, `com.tr`, `edu.tr`, `com.my`, `edu.my`, `com.mx`, `ac.kr`, `co.kr` as public suffixes). Never returns a bare public suffix.
- `normalizeTitle(s)`: NFKD, strip diacritics, lowercase, `&` → `and`, remove punctuation, collapse whitespace, drop a leading `the `. `The Journal of X & Y.` → `journal of x and y`.
- `expandAbbreviations(s)`: expands ISO 4 style abbreviations word by word (`J`→journal, `Int`→international, `Res`→research, `Med`→medicine/medical is ambiguous so keep a small table of unambiguous ones plus the most common ~150 LTWA words), then normalises. `J. Clin. Invest.` → `journal clinical investigation`.
- `titleKeys(s)`: unique `[normalizeTitle(s), normalizeTitle(expandAbbreviations(s))]`, empty strings removed.
- `normalizePublisher(s)`: `normalizeTitle` plus removal of trailing legal-form words only (`ltd`, `limited`, `inc`, `incorporated`, `llc`, `gmbh`, `ag`, `co`, `corp`, `corporation`, `plc`, `pvt`, `private`, `pty`, `sa`, `srl`, `bv`, `sdn`, `bhd`). Words such as publishing, publishers, press and group are kept so that different publishers do not collide. Never returns empty if input had letters.

Index (`index-loader.ts`):

- `loadIndex(raw)` builds the maps in `LoadedIndex`: `byIssn` (journal positions per ISSN), `byTitle` (every `titleKeys` of title and altTitles), `byUrlKey` (journal urls via `urlKey`), `publishersByName` (`normalizePublisher` of name and altNames), `publishersByUrlKey`, `hijackedByUrlKey`, `noticesByDoi` (from `notices[].rows`, `sourceName` from the source meta). Must handle 60k journals and 80k notices in under 300 ms.
- `findJournalsByTitle(index, name)`: positions whose title keys equal any of `titleKeys(name)`. Exact only, never fuzzy.

Sources (`sources.ts`): `makeSourceFilter(sources, toggles)` returns `id => toggles.enabled.includes(id) || (meta.defaultEnabled && !toggles.disabled.includes(id))`. Unknown ids are enabled unless disabled (covers live `crossref` notices).

Verdict (`verdict.ts`): `evaluate(index, query, options)`. Only evidence from enabled sources counts. Steps:

1. **Site**: any `urlKeyCandidates(query.url)` in `hijackedByUrlKey` → evidence level `site`, kind `hijacked`.
2. **Article**: notices for `normalizeDoi(query.doi)` from the index plus `options.articleNotices`, deduplicated by kind+source+date. Retracted when the latest dated retraction is later than the latest dated reinstatement (an undated retraction counts unless a dated reinstatement exists). One evidence per source: its latest retraction.
3. **Journal**: candidates by ISSN (`matchedBy: 'issn'`). URL (`'url'`) only when ISSN matching found nothing: walk `urlKeyCandidates(query.url)` on the page's own host (never parent domains), the first key that maps to exactly one journal wins; keys mapping to several journals are skipped. Title (`'title'`) only when ISSN matching found nothing: `findJournalsByTitle`; when the query has ISSNs, an entry must share one of them. A blacklist entry without ISSNs that matches only by title while the page has a different ISSN adds the note `A journal with the same title is listed on <list>, <dateLabel>. The ISSN on this page does not appear there.` instead of evidence. Each matched journal yields one evidence per source in `journal.sources`, level `journal`.
4. **Publisher**: `normalizePublisher(query.publisher)` and the matched journals' publisher records, plus `urlKeyCandidates(query.url)` in `publishersByUrlKey`. Evidence level `publisher` for each source of the matched publisher records.
5. **Decide**, first match wins:
   1. site evidence → `flagged`/`hijacked`, red, icon `cross`, label `Flagged: possible clone site`.
   2. retracted → `flagged`/`retracted`, red, `cross`, label `Flagged: retracted`.
   3. black and white evidence (journal or publisher level) → `disputed`, amber, `warning`, label `Disputed`.
   4. black only → `flagged`/`blacklisted`, red, `cross`, label `Flagged`, or `Flagged (publisher-level)` when no journal-level black evidence exists; `publisherLevel` true in that case.
   5. white only → `listed`/`whitelisted`, green, `check`, label `Listed in <source names joined with " and ">` (for example `Listed in DOAJ`). Never "trustworthy" or "reputable" in user-facing text.
   6. nothing → `unknown`, grey, `question`, label `Unknown`, summary `Not on any enabled list. Free whitelists miss many good subscription journals.`
6. `evidence` is sorted journal-level before publisher-level, then blacklist, whitelist, others. `publisherLevel` is true when the deciding evidence is publisher-level only.
7. Evidence `text` templates (source `dateLabel` is something like `2017 snapshot` or `3 Nov 2026`):
   - whitelist journal: `Listed in DOAJ, data from 3 Nov 2026`
   - blacklist journal: `Listed on Beall's archive, 2017 snapshot`
   - publisher level: `Publisher <name> listed on Beall's archive, 2017 snapshot` (same with "in" for whitelists)
   - hijacked: `Domain listed on Hijacked Journal Checker as a possible clone of <title>, <dateLabel>`
   - notice: `Retracted on 2021-03-04 (Retraction Watch)`
8. `notes`: expressions of concern and corrections as `Expression of concern, 2021-03-04 (Retraction Watch)`; they never change the colour. Add `Matched by publisher only` when `publisherLevel`. Add `Matched by text` when `options.matchedByText`.
9. `summary`: one sentence built from the primary evidence text, or the unknown sentence above.
10. `journal`: title, ISSNs and publisher name of the best matched journal (ISSN match before URL before title).
11. Wording never says "fake", "predatory", "scam", "trustworthy" or "reputable".

Citations (`citation.ts`):

- `looksLikeCitation(text)`: true for reference-shaped strings: a 4-digit year 1800–2099, at least one capitalised name-like token followed by initials or comma, length 30–1000, and either a journal-like segment or volume/page pattern.
- `parseCitation(text)`: best-effort fields. Handles APA, Vancouver, Harvard, Chicago, IEEE styles. Never throws.
- `validateCandidate(citationText, candidate)`: the plan's rule "title, year and first author agree", made robust without parsing: `titleScore` = share of the candidate title's normalised tokens (length ≥ 3, stop-words removed) found in the normalised citation text; `yearOk` = any candidate year appears in the text; `authorOk` = the candidate's first family name (diacritics stripped, lowercase) appears in the text. `ok = titleScore >= 0.85 && yearOk && authorOk`. `score` in 0..1.
- `journalNameCandidates(text, emphasized)`: emphasised segments first (from `<i>`/`<em>` in the page), then segments between `.`/`,` boundaries after the year and title, 2–12 words, de-duplicated. Callers look each up with `findJournalsByTitle` and accept only exact hits.

## Index file

Built by the pipeline as `packages/pipeline/out/index.json` (type `JournalIndex`) and `packages/pipeline/out/index.meta.json` (type `IndexMeta`, `sha256` of the exact bytes of `index.json`). Source ids in use:

| id | name (user-facing) | kind | level | default |
| --- | --- | --- | --- | --- |
| `doaj` | DOAJ | whitelist | journal | on |
| `medline` | MEDLINE | whitelist | journal | on |
| `retraction-watch` | Retraction Watch | notices | article | on |
| `hijacked` | Hijacked Journal Checker | hijacked | site | off until permission |
| `bealls` | Beall's archive | blacklist | mixed | off until permission |
| `kscien` | Kscien list | blacklist | mixed | off until terms checked |
| `local-<name>` | from config | any | any | from config (for licensed lists such as Cabells) |

`defaultEnabled` controls what the extension uses out of the box. `redistributable: false` sources are compiled only when the pipeline config enables them.

## Pipeline API

`packages/pipeline/src/index.ts` exports `runPipeline(options: PipelineOptions): Promise<PipelineResult>` (signatures frozen, see the file). It writes `index.json` and `index.meta.json` into `outDir` atomically (write to temp names, then rename), honours the shrink guard (any source shrinking by more than 10%, or an enabled source returning 0 entries, throws unless `allowShrink`) and reads the per-source config from `configPath` (default `packages/pipeline/sources.config.json`). It is run by hand or by cron; `scripts/publish-index.mjs` uploads the output to the `INDEX_URL` host.

## Lookups in the extension

There is no Kedzie server. The background script calls two public APIs directly from the browser. Requests use `credentials: 'omit'`, no referrer and no user ID. `ResolvedWork`, `CitationMatch` and `IndexMeta` in `packages/core/src/api.ts` are the shapes used inside the extension.

- DOIs: Crossref `/works/{doi}` for a single DOI, `/works?filter=doi:a,doi:b` (50 per call) for lists. Notices come from Crossref `updated-by` (sourceId `crossref`). A single-DOI lookup also reads the notices (the single-page check).
- PMIDs: NCBI E-utilities `esummary.fcgi?db=pubmed&retmode=json&id=a,b,…` (100 per call). Mapping: `fulljournalname` → `journalTitle`, `issn` and `essn` → `issns`, `articleids` doi → `doi` (empty string when absent), `pubdate`/`epubdate` → `years`, author names minus initials → `authorsFamily`, `pubtype` containing `Retracted Publication` → retraction notice (sourceId `pubmed`, sourceName `PubMed`). `ResolvedWork.pmid` is set and `provider` is `pubmed`.
- Free-text matching (only when `freeText` is on): each citation of at most 1000 characters goes to Crossref `/works?query.bibliographic=` (rows 3); the top item is kept only if `validateCandidate` says `ok`. Result `null` for no match.
- OpenAlex is not used (it needs a secret key). No NCBI API key.
- `CONTACT_EMAIL` (build-time, optional): sent as Crossref `mailto` and NCBI `tool=kedzie&email=`; it is the maintainer's address.
- Throttling in the extension, one shared gate per service. Crossref public pool: 1 concurrent, 5 requests/s single, 1/s list. Crossref with `CONTACT_EMAIL`: 3 concurrent, 10/s single, 3/s list. NCBI: 3 requests/s. A lookup that failed transiently stays pending and is not cached.
- Cache: IndexedDB in the extension's own storage. Found works and citation matches 30 days, misses 1 day, article notices 1 day. Citation texts are stored only as SHA-256 hashes (cache keys). Nothing leaves the device.
- Index updates: see Extension, Background behaviour. Optional `INDEX_URL` serves `index.json` and `index.meta.json` as written by the pipeline.
- Accuracy scripts run this lookup code directly in Node against Crossref.

## Extension

Entry points (esbuild, IIFE bundles, output per browser in `dist/chrome` and `dist/firefox`):

| Entry | Output | Owner |
| --- | --- | --- |
| `src/background/index.ts` | `background.js` | shell |
| `src/content/identify-entry.ts` | `identify.js` | shell (calls `identify()` from `src/content/identify.ts`, sends `page/identified`) |
| `src/content/citations/index.ts` | `citations.js` | citations |
| `src/popup/popup.ts` + `popup.html` + `popup.css` | `popup/*` | shell |
| `src/options/options.ts` + `options.html` + `options.css` | `options/*` | shell |

Shell also owns `src/background/*` except `src/background/citations.ts` (citations owns it; its exported signatures are frozen), `src/shared/*` except the frozen files, `scripts/build.mjs`, manifests, icons, `e2e/`.

Permissions: `activeTab`, `scripting`, `storage`, `alarms`, `unlimitedStorage`; `host_permissions` are `https://api.crossref.org/*`, `https://eutils.ncbi.nlm.nih.gov/*` and the `INDEX_URL` host when set; `optional_host_permissions: ["<all_urls>"]` requested from the options page for automatic mode. Without it, nothing runs until the user clicks the toolbar button: the popup sends `popup/check`, the background injects `identify.js` into the active tab, evaluates, colours the icon. With it, the background registers `identify.js` (and `citations.js` when `scanMode` is `auto`) with `scripting.registerContentScripts` at `document_idle`.

Messaging: `chrome.runtime.sendMessage` with `Request` from `src/shared/messages.ts`; the background answers `ResponseFor<R>`. Background → content: `chrome.tabs.sendMessage(tabId, ContentCommand)`. `popup/scan` injects `citations.js` if missing, then sends `content/scan`.

Background behaviour:

- Index: bundled `data/index.json` (from `packages/pipeline/out/index.json` if present at build time, else `packages/extension/data/sample-index.json`). Only when the build sets `INDEX_URL`: weekly `alarms` check of `${INDEX_URL}/index.meta.json`; a newer `${INDEX_URL}/index.json` is downloaded, checked (`format === 1`, sha256, and the ECDSA signature when `INDEX_PUBLIC_KEY` is set at build), stored in IndexedDB and replaces the in-memory `LoadedIndex`. Without `INDEX_URL` the list changes only with extension updates and "Check for updates" does nothing. Skipped in offline mode.
- `page/identified`: if the page has a DOI and no ISSN and not offline, resolve the DOI at Crossref to fill ISSNs, journal title, publisher and `articleNotices`. Evaluate. Set icon (state colour plus glyph) and badge (`!`, `✓`, `?`, `✕`), store per tab in `chrome.storage.session`.
- Citation PMIDs: the finder emits a `pmid` item (`CitationLinkItem.pmid`) for PubMed links and `PMID n` text in a container that has no DOI item (a container with a DOI keeps using the DOI). The lookup layer resolves them at NCBI (chunks of 100, same timeout and offline rules); the background evaluates with the work's issns, journal title, publisher, doi and notices, with the same keep/null rules as DOI items.
- Offline mode: no network at all; DOI-only citations stay unresolved and count as pending, not unknown.
- Settings defaults: `{ enabledSources: [], disabledSources: [], offline: false, scanMode: 'on-demand', freeText: false }` in `chrome.storage.sync`.

Citation markers: shadow-DOM host element inserted after the citation, colour plus icon plus short text (`✕ Flagged`, `! Disputed`, `✓ Listed`, `? Unknown`). Phase-3 markers have a dashed outline and say `matched by text`. Hover/focus card lists `verdict.evidence[].text`, `notes` and a "report an error" link. Unknown is neutral grey, never alarming. No marker when free-text matching finds nothing.

Report-an-error link: build-time `REPORT_URL` (default `https://github.com/manzari/kedzie/issues/new`) with `?title=` prefilled, until a public form exists.

Test data: sample indexes and fixtures may use real whitelisted journals (DOAJ, MEDLINE) but every blacklist and hijacked entry must be invented, with `.example` or `.test` domains and names like `Journal of Test Flagging`. Never name a real journal or publisher as flagged in code, tests or fixtures.
