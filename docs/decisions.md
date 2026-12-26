# Decision log

Decisions taken while implementing `docs/plan.md`. Each entry says what was decided, why, and what it costs. **Status** is either *decided* (implementation choice, change freely) or *needs owner* (a product, legal or money question that the plan leaves open; the current setting is only a safe default).

Dates are 2026-11-10 unless noted.

## Open decisions for the owner

| # | Question | Current default | Where to change |
| --- | --- | --- | --- |
| [D-01](#d-01) | Which blacklists ship, license Cabells? Frontiers becomes Disputed with Beall's-derived lists | none on | `packages/pipeline/sources.config.json` |
| [D-02](#d-02) | Second whitelist for subscription journals | MEDLINE (currently indexed) | same file |
| [D-03](#d-03) | Permission for the Hijacked Journal Checker | adapter off | same file |
| [D-04](#d-04) | Phase 3 rules only or with an AI parser | rules only | not built |
| [D-05](#d-05) | Who answers correction requests | issues of the public GitHub mirror (decided 2026-12-26) | `REPORT_URL` at build time |
| [D-06](#d-06) | Funding model | none | — |
| [D-07](#d-07) | Licence for code and index | MPL-2.0 for the code (decided 2026-12-26) | `LICENSE` |
| [D-08](#d-08) | Backend domain and Crossref contact email | superseded by A-14 (no backend); `CONTACT_EMAIL` is now an optional extension build env | `CONTACT_EMAIL` build env |
| [D-09](#d-09) | Fixtures copied from copyrighted publisher pages | Nature and IOP pages removed (2026-12-26) | `packages/accuracy/fixtures` |
| [D-10](#d-10) | Proxy access logs on the host | superseded by A-14 (no server) | — |
| [D-11](#d-11) | Signed index updates | built, no key yet | `INDEX_SIGNING_KEY` / `INDEX_PUBLIC_KEY` |
| [D-12](#d-12) | Store publisher identity | Marco Manzari, add-on id `kedzie@manzari.dev` (decided 2026-12-26) | `scripts/manifest.mjs` |
| [D-13](#d-13) | CI runner | workflow committed, no runner seen | `.forgejo/workflows/ci.yml` |
| [D-14](#d-14) | Landing page address, operator details, recipients named in the privacy policy | operator details confirmed 2026-12-26; `kedzie.manzari.dev` still assumed | `promo/_config.yml`, `promo/engrossify.yaml` |

### D-01
Blacklists are off by default. The plan says to ship only lists whose terms allow redistribution and to get written permission otherwise. Adapters exist for Beall's 2017 archive, Kscien and the SPJ list, and any licensed list (Cabells) can be added as a `local` CSV source. Until a blacklist is enabled the extension shows only green, grey and retraction red. **Needs owner.**

Added 2026-11-10: the **SPJ list** (Stop Predatory Journals project on GitHub) is MIT-licensed, so redistribution is allowed, but its data last changed in May 2017 and is derived from Beall's list. 1,317 journals, 1,177 publishers, 115 clone domains, all with URLs and no ISSNs. Measured with it enabled on the full index (`packages/pipeline/out/spj`, config `out/spj.config.json`):

| Check | Result |
| --- | --- |
| Whitelisted journals turned red | 0 of 27,793 |
| Whitelisted journals turned Disputed | 250 of 27,793; 204 are Frontiers journals (publisher-level match on `frontiersin.org`), then AME Publishing (10), Business Perspectives (9), Athens Institute for Education and Research (7), WIT Press (4), 9 others |
| Blacklist coverage (200 sampled entries) | 100% flagged or disputed |

Frontiers was added to Beall's list in 2015 and the listing was widely contested; enabling SPJ or Beall's makes every Frontiers journal show Disputed. Options: ship without these lists, ship them with an override for Frontiers (`docs/corrections.md`), or ship them as is and let Disputed speak for itself. The source's display name is "SPJ list" because the project's own name contains a word the wording rules exclude; legal review should confirm that choice.

### D-02
MEDLINE is the second whitelist, restricted to journals *currently* indexed (NLM Catalog `currentlyindexed[All]`, 5,216 journals), joined with `J_Medline.txt` only for abbreviations. `J_Medline.txt` alone lists 38,000 journals ever referenced, including ones dropped from MEDLINE, which would have shown green. The Norwegian register was not evaluated. NLM states no explicit redistribution licence; its terms describe US-government data as free to reuse with credit. **Needs owner** (confirm licence reading).

### D-03
The Hijacked Journal Checker adapter is written but off and untested against real data: `docs.google.com` does not resolve from the build machine. Turn on only with written permission (draft request in `docs/legal/permission-requests.md`). **Needs owner.**

### D-04
Phase 3 matches citation text through Crossref `query.bibliographic` plus a validation rule, then falls back to exact journal-name matching. No language-model parser: it costs money per page and the plan makes it opt-in. **Needs owner.**

### D-05
"Report an error" links to this repository's issue form (`REPORT_URL`, default `https://git.hauptstadt.monster/manzari/blaubaer/issues/new`). The repository is private, so outside users cannot use it yet. **Needs owner.**

### D-06
No payments, accounts or licence checks are built. **Needs owner.**

### D-07
No `LICENSE` file. The plan wants open methods; DOAJ and Retraction Watch data are CC0, MEDLINE has no stated licence. **Needs owner.**

### D-08
Nothing is deployed. The backend should run with `CONTACT_EMAIL` set: Crossref allows 10 single and 3 list requests per second with it, 5 and 1 without (headers checked 2026-11-10). The extension's backend URL and host permission are fixed at build time. **Needs owner.** *Superseded by 2026-12-26 (A-14).* No backend remains; only the optional `CONTACT_EMAIL` and `INDEX_URL` build settings are left.

### D-09
Accuracy fixtures are saved copies of real article pages (scripts stripped). PLOS, Frontiers and Wikipedia pages are openly licensed; Nature and other publisher pages are not. Fine for private testing; remove or replace before the repository goes public. **Needs owner.**

### D-10
The backend writes no request logs, but the reverse proxy in front of it (Traefik under Coolify) may. The privacy policy draft promises no request logs, so check the proxy's access-log setting before launch or reword the policy. **Needs owner.** *Superseded by 2026-12-26 (A-14).* There is no proxy; the optional `INDEX_URL` static host may log index downloads (see the privacy policy).

### D-11
Downloaded index updates are checked for structure (`isValidIndex`) and sha256, and the update URL must be HTTPS (localhost excepted; it was the backend URL, now `INDEX_URL`, see A-14). Signing is built but inactive: with `INDEX_SIGNING_KEY` set, the pipeline signs `index.json` (ECDSA P-256, SHA-256, signature in `index.meta.json`); an extension built with `INDEX_PUBLIC_KEY` accepts only updates whose signature verifies. P-256 rather than Ed25519 because WebCrypto Ed25519 needs Chrome 137, above the extension's minimum of 120. Create keys with `node dist/cli.js --keygen` in `packages/pipeline`. Losing the private key means shipping a new extension version with a new public key. **Needs owner** (create and keep the key).

### D-12
The Firefox add-on id and store listing texts (`docs/legal/store-listing.md`) are placeholders until the publisher identity is decided. **Needs owner.**

### D-13
`.forgejo/workflows/ci.yml` runs type-checks, unit tests, the extension build with Firefox lint and the Chromium e2e. It was verified by running the same commands in fresh containers on a clean clone. Forgejo listed no Actions tasks for this repository (nor for other repositories with workflows), so a runner may need enabling. **Needs owner.**

### D-14
`promo/` holds a landing page built with the apppage engine, laid out like the CoolMarks one: a vendored copy of the engine (commit f678749, Impressum citing the DDG) plus this project's texts, images and legal config. Not deployed. Assumed and to confirm:
- Address `https://kedzie.manzari.dev`; Impressum, controller, supervisory authority (Berlin), host (Hetzner) and mail provider (Migadu) are copied from the CoolMarks page.
- No download link is set, so the buttons read "Coming soon".
- `promo/engrossify.yaml` describes the extension in `data_flows.backend_app` (added to engrossify 2026-12-25 for this: no account or SDKs, data sent to our own server). Superseded by 2026-12-26 (A-14): the texts now name Crossref and NCBI as recipients, contacted directly by the browser, and no server of ours. Earlier text: backend hosted at Hetzner, Art. 6(1)(b) for lookups and 6(1)(f) for rate limiting. Not reviewed by a lawyer.
- The page says "does not include a blacklist yet" (D-01) and named Crossref and OpenAlex as lookup services (OpenAlex dropped, A-14); update `promo/i18n/en.yml` when D-01 or D-08 change.
- Screenshots come from `npm run promo:shots` in `packages/extension` (Playwright image), built on `promo/screenshot-index.json`: the sample index without the clone-site list, with the invented lists renamed "Example blacklist" and "Example whitelist". **Needs owner.**

### D-15 Name: Kedzie — decided
The project was called blaubaer and the product "Journal Check"; blaubaer is a protected name, so both became **Kedzie** on 2026-12-25. Robert Kedzie bound arsenic-coloured wallpaper samples into a book in 1874 and sent it to libraries as a warning. Package scope `@kedzie/*`, add-on id `kedzie@manzari.dev` (still open under D-12), assumed site `kedzie.manzari.dev`. A knockout search (USPTO live marks and the DPMA register including EU marks, classes 9 and 42, exact spelling only) found no conflict; similar-sounding marks, company names and domains were not checked. Still carrying the old name: the Forgejo repository `manzari/blaubaer`, and with it the default `REPORT_URL` and the local directory.

## Architecture

### A-01 Monorepo of independent packages — decided
`core`, `pipeline`, `backend` (removed 2026-12-26, A-14), `extension`, `accuracy`, each with its own `package.json` and lockfile; `@kedzie/core` is consumed as `file:../core` and exports TypeScript source. Why: agents worked in parallel without fighting over one lockfile. Cost: consumers must bundle (esbuild) or run through vitest.

### A-02 Everything runs in Docker — decided
`scripts/dnode` runs Node 24 (or the Playwright image) with the repo mounted. Why: keep the host clean. npm 11 blocks install scripts; none were approved, esbuild works without its postinstall.

### A-03 Index format — decided
One JSON file (`JournalIndex`, format 1) with journals, publishers, hijacked domains and notices. Readable keys; notices as `[doi, kind, date]` tuples. Size: 9.3 MB raw, 2 MB gzipped, ~240 ms to load in the service worker.

### A-04 Bundled index ships gzipped — decided
`data/index.json.gz`, decompressed with `DecompressionStream`. Why: AMO's linter rejects text files over 5 MB; also shrinks the package to 2 MB. Downloaded updates are stored in IndexedDB.

### A-05 Retractions live in the local index — decided
67,341 Retraction Watch notices ship with the index, so the page check and offline mode flag retractions without contacting a server. The backend added Crossref `updated-by` and OpenAlex `is_retracted` notices for DOIs it resolved; since A-14 the extension adds Crossref `updated-by` (and PubMed retraction types) and OpenAlex is gone.

### A-06 Backend without a framework — decided (superseded by 2026-12-26, A-14)
Plain `node:http` and the built-in `node:sqlite` cache. No access log; IPs only in memory for rate limiting.

### A-07 Crossref etiquette — decided
One shared gate per Crossref pool matching the advertised limits (polite: single 10/s at concurrency 3, list 3/s at 3; public: 5/s and 1/s at 1), one retry after a 429, list-endpoint batches of 50 DOIs (`filter=doi:a,doi:b`) when more than 3 DOIs miss the cache. Found because the first version (concurrency 5 per request) got 429s. Since 2026-12-26 (A-14) the extension applies these limits itself, per browser; the one-retry rule is the server's and is not carried over by this entry.

### A-08 Transient lookup failures are omitted — decided
The HTTP endpoint is gone (A-14); the extension keeps the rule. `/v1/resolve` left out DOIs whose lookup failed (instead of `null`), so the extension shows them as pending rather than "Unknown".

### A-09 OpenAlex is optional — decided
Superseded by 2026-12-26 (A-14): OpenAlex is not used at all. It was used only with `OPENALEX_API_KEY`; Crossref alone resolved 1,000 of 1,000 sampled DOIs.

### A-11 Request cost and queue cap — decided
Superseded by 2026-12-26 (A-14): no server, no rate limiter, no shared queue. A request cost one rate-limit token plus one per 25 DOIs or per 5 citations, and the shared Crossref queue is capped at 500 waiting calls (beyond that lookups fail fast and the client retries). Found in review: one token bought up to 100 upstream lookups and the queue was unbounded.

### A-12 Known limits left as they are — decided
- (Superseded by A-14: the cache is local and article notices live 1 day.) Cached works kept OpenAlex/Crossref notices for 30 days; small requests (≤ 3 DOIs, the page check) refresh Crossref notices daily, and the weekly Retraction Watch index covers the rest.
- When some citation matches in a batch fail upstream, those come back as "no match" (no marker) rather than as an error; they are not cached, so the next scan retries them.

### A-13 PMIDs resolve through esummary, not the PMC ID converter — decided
PubMed links and `PMID n` text resolve via NCBI E-utilities `esummary` (journal, ISSNs, DOI, retraction pubtype for any PubMed record). The PMC ID converter only covers PMC articles, so most PMIDs would stay unresolved. Containers with a DOI keep using the DOI.

### A-10 Weekly index job inside the backend — decided (superseded by 2026-12-26, A-14)
Hourly check, rebuild when older than 7 days, one run at a time, atomic swap, 6-hour back-off after a failure. A failure (including the shrink guard) keeps the old index.

## Verdict rules

### V-01 Union of journal and publisher evidence — decided
A journal on a whitelist whose publisher is on a blacklist is **Disputed**, not green. The plan's table (row 3) reads "journal or publisher"; "journal-level outranks publisher-level" is applied to ordering and labelling (journal evidence listed first; "Flagged (publisher-level)" when only the publisher matched). Alternative considered: ignore publisher evidence when the journal itself matched — rejected as false comfort.

### V-02 Title matching only as a fallback — decided
Journal titles are matched only when no ISSN matched, exactly (after normalisation and abbreviation expansion, never fuzzy). When the page has ISSNs, a title match counts only if the entry shares one of them. Cost: some real journals come out Unknown when sources disagree on ISSNs (seen: Cochrane Database of Systematic Reviews). Accepted because imitator journals copy titles.

Revised after review: a blacklist entry without ISSNs (all of Beall's and Kscien) used to turn a page red on an exact title match even when the page carried a different ISSN. It now adds a neutral note ("A journal with the same title is listed on …. The ISSN on this page does not appear there.") and the verdict stays as the other evidence decides. Pages and citations without any ISSN still match such entries by title.

### V-03 URL matching skips shared hosts — decided
A page URL maps to a journal only when no ISSN matched, through the most specific URL key on the page's own host that belongs to exactly one journal; keys shared by several journals (publisher platforms) are skipped and parent domains are never used for journals. Hijacked domains and publisher domains do match parent domains (a clone or publisher owns its subdomains). Revised after review: previously a URL hit could add a second journal to an ISSN match and make a listed journal Disputed.

### V-04 Retraction beats journal verdicts — decided
The latest event decides: retracted when the latest dated retraction is later than the latest dated reinstatement (retracted, reinstated, retracted again is retracted). An undated retraction counts unless a dated reinstatement exists. Expressions of concern and corrections only add notes.

### V-05 Wording — decided
Labels: `Flagged: possible clone site`, `Flagged: retracted`, `Disputed`, `Flagged` / `Flagged (publisher-level)`, `Listed in <sources>`, `Unknown`. Evidence always names the list and its date. The words fake, predatory, scam, trustworthy and reputable never appear. Full inventory for legal review: `docs/legal/wording-inventory.md`.

### V-07 Publisher names keep their descriptive words — decided
`normalizePublisher` strips only legal forms (Ltd, Inc, GmbH, B.V., Pvt, …), not "Publishing", "Group", "Press" or "Publishers". Found in review: "Science Publishing Group", "Science Press" and "Science" all collapsed to one key, so a blacklisted publisher could attach to unrelated ones. Cost: a publisher written once with and once without "Group" no longer matches by name; URLs still match.

### V-06 No verdict when nothing was identified — decided
If only the domain was seen (no meta tags, JSON-LD or DOI) and nothing matched, the popup says "No journal or article detected" and the toolbar icon stays default, instead of a grey "Unknown" on every website.

## Data pipeline

### P-01 No cross-source merging by title — decided
Records merge by shared ISSN. Records without ISSN merge only within the same source and identical normalised title. Why: blacklist entries without ISSN must never attach to a whitelisted journal of the same name.

### P-02 Publisher records carry only publisher-level listings — decided
DOAJ and MEDLINE journals link to a publisher record for its name, but whitelist ids are never added to a publisher's sources: DOAJ vouches for journals, not publishers.

### P-03 Shrink guard — decided
A run fails if any source shrinks by more than 10% against the previous build or an enabled source returns nothing; `--allow-shrink` overrides. A failed fetch of any enabled source fails the run.

### P-04 Corrections through a public overrides file — decided
`packages/pipeline/overrides.json` removes specific records from specific source lists before compiling; it can never add a listing. Every entry has an id, date, reason and optional reference; malformed files fail the build. Process: `docs/corrections.md`.

### P-05 Config-aware rebuilds and a working shrink guard in the backend — decided (superseded by 2026-12-26, A-14)
The pipeline's `configSha256` and shrink guard remain; the automatic rebuild in the backend is gone.

Each index records a fingerprint of the pipeline config and overrides file (`configSha256`). The backend rebuilds when the deployed config differs from the one the served index was built with, so shipping a correction or enabling a list is a commit plus redeploy. Found in review: the backend built into a fresh temp directory, so the 10% shrink guard never saw the previous counts; the served meta is now copied in first.

## Extension

### E-01 Active tab by default — decided
Nothing runs until the toolbar button is clicked (`activeTab`). Automatic mode asks for `<all_urls>` as an optional permission; leaving automatic mode removes it.

### E-02 Citation scanning on demand by default — decided
`scanMode: 'on-demand'`; markers appear after "Scan citations".

### E-06 Free-text matching off by default — decided
Sending citation text is the most revealing data flow, so it is opt-in (privacy by default, GDPR Art. 25). Changed after the privacy-policy draft flagged it. Cost: phase 3 markers appear only for users who switch it on.

### E-03 Markers — decided
Shadow-DOM span after each citation: colour, icon and short text; dashed outline and "matched by text" for phase 3; no marker when text matching finds nothing; links that match nothing get no marker; unknown DOIs get a grey one.

### E-04 DOIs from URLs — decided
`extractDoisFromUrl` strips view suffixes (`/full`, `/abstract`, `/pdf`, `.pdf`, `.full.pdf`, a trailing file name) and bioRxiv/medRxiv version suffixes (`v2`). Found on real Wikipedia reference links.

### E-05 Timeouts and batch sizes — decided
Lookup calls time out after 20 s (resolve) and 60 s (match; they were calls to the backend, now direct calls, A-14); text matching goes in batches of 20 so markers appear progressively within Crossref's 3 list requests per second.

### E-07 Hardening from the code review — decided
- Messages that change settings, refresh the index or drive tabs are accepted only from extension pages; content scripts may only report pages and request citation verdicts.
- A verdict is written to a tab only if the tab still shows the same document; single-page-app navigations clear the old verdict and re-run identification (with the all-sites permission).
- Links inside editable regions, `pre`/`code` and SVG never get markers (they could end up in a user's saved text).
- The index update URL (formerly the backend URL) must be HTTPS except for localhost; downloaded indexes are validated structurally before use.
- Automatic scan mode works offline too (local verdicts only); content-script registration is serialised.

### E-09 Page DOI from links as a last resort — decided
When meta tags, JSON-LD and the URL give no DOI, `identify()` takes one from the canonical link or `og:url`, an element whose class or id contains "doi", or the first `doi.org` link, but only outside reference, citation, related-article or footnote containers and before a References heading. Reported as the `page-doi` signal. Why: a DOI lets the extension fill in the journal at Crossref; without it such pages fall back to the domain only. Risk: a stray DOI link in a page header; mitigated by the container and heading checks.

### E-08 Firefox browser tests — decided
Playwright cannot load Firefox extensions, so Firefox tests use selenium-webdriver with geckodriver and a real Firefox in a local Docker image (`packages/extension/e2e/firefox`). Hosts are routed with a PAC pref; the add-on UUID is pinned so the popup URL is known.

## Testing

### T-01 Test data never names a real journal as flagged — decided
All blacklist and hijacked entries in tests and fixtures are invented (`.example`/`.test` domains, `Journal of Test Flagging`). Real journals appear only as whitelisted.

### T-02 Page-impact measurement — decided
Measured as long-task time (>50 ms tasks) in Chromium while scanning real saved pages; verified the observer catches a synthetic 120 ms task.

### T-04 Blocking-time budget lives in the browser test — decided
The jsdom performance unit test failed intermittently under machine load, which would block CI and releases. It now only guards against gross regressions (1 s total, 200 ms per slice in jsdom); the plan's 200 ms budget is asserted in real Chromium by `npm run e2e:real`.

### T-03 Text-matching proxy — decided
Wikipedia references that already contain a DOI give an automatic answer key for text matching. On 500 references from seven articles (nutrition, Alzheimer's, CRISPR, dark matter, microplastics, vitamin D): 416 of 419 matches correct (99.3% precision), 91.5% recall. The three misses: a second DOI Crossref holds for the same Nature paper (same journal), a conference abstract in Thorax with the same title as a Lancet meta-analysis (wrong journal, both listed), and one reference whose cited DOI differs from the match. Not changed: tightening the rule with journal-name agreement would cost recall on abbreviated journal names. The 42 references without a DOI still need a person to label.

## Later changes

### A-14 Backend removed, lookups run in the extension — decided (2026-12-26)
`packages/backend`, `docker-compose.yml` and the Coolify deployment are gone. The extension's background script calls the Crossref REST API (`api.crossref.org`: DOIs single and in batches of 50, and `query.bibliographic` when free-text matching is on) and NCBI E-utilities esummary (`eutils.ncbi.nlm.nih.gov`: PubMed IDs) directly. Why: nothing to host, no server that sees user data, no operating cost. Consequences:

- Privacy: Crossref and NCBI now see the user's IP address together with the DOIs, PubMed IDs and (opt-in) citation text. Before, our server proxied this. Requests carry no cookies (`credentials: omit`), no referrer and no user ID. If the build sets `CONTACT_EMAIL`, that maintainer address is sent as Crossref `mailto` and NCBI `tool=kedzie&email=`; it is the maintainer's, not the user's. We operate no server for the extension and receive none of this data.
- OpenAlex is dropped: it needs a secret API key, which cannot ship in an extension. No NCBI API key either.
- Cache moved into the browser (IndexedDB in the extension's storage): found works and citation matches 30 days, misses 1 day, article notices 1 day. Citation texts are stored only as SHA-256 hashes. Nothing leaves the device. Cost: no cache shared between users, so more upstream calls overall.
- No per-IP rate limiter. The extension throttles itself: Crossref public pool 1 concurrent, 5 requests/s single, 1/s list; with `CONTACT_EMAIL` 3 concurrent, 10/s single, 3/s list; NCBI 3/s.
- Index updates: the index is bundled. A build may set `INDEX_URL`, a static base URL (we plan the Forgejo generic package registry) serving `index.json` and `index.meta.json`; the extension checks `index.meta.json` weekly and downloads `index.json` when newer, verifying sha256 and, with `INDEX_PUBLIC_KEY`, the ECDSA signature. Without `INDEX_URL` the list changes only with extension updates. The pipeline is run by hand or cron and uploaded with `scripts/publish-index.mjs` (needs `INDEX_URL` and `FORGEJO_TOKEN`). The weekly job and automatic rebuilds are gone.
- Manifest `host_permissions` are now the two API hosts plus the `INDEX_URL` host when set. The "Backend URL" option and `BACKEND_URL` are removed.
- The accuracy scripts run the extension's lookup code in Node against Crossref and need no backend.
- Supersedes: D-08, D-10, A-06, A-09, A-10, A-11, P-05 and parts of A-05, A-07, A-12, D-11, D-14, E-05, E-07. The HTTP API (`/v1/*`, `/healthz`) no longer exists; `ResolvedWork`, `CitationMatch` and `IndexMeta` remain in `packages/core/src/api.ts`.

### A-15 Public repository and AMO listing — decided (2026-12-26)
The owner decided to publish the repository and list the extension on addons.mozilla.org.

- Licence: MPL-2.0 for the code (`LICENSE`, closes D-07). The index is a compilation of third-party data under its own terms; the README names the sources.
- Home: hosted on git.hauptstadt.monster, mirrored to `github.com/manzari/kedzie`. The default `REPORT_URL`, the source links and the AMO homepage point to the GitHub mirror, where outside users can open issues (closes D-05 until a form exists).
- History: the public repository starts with a fresh history. The old commits contain the Nature and IOP fixture pages and the former name, and stay private. The three pages are deleted from the tree (closes D-09); the remaining fixtures are openly licensed, with a notice in the README. The Conversation page is CC BY-ND and is stored with scripts and styles stripped; remove it if that is read as a modification.
- Publisher: the operator details in `promo/engrossify.yaml` are confirmed for Kedzie and used in the privacy policy and listing. The add-on id `kedzie@manzari.dev` is fixed, 0.1.0 was signed under it (closes D-12).
- AMO: listed channel through `scripts/submit-amo.sh` (web-ext sign, listing data in `packages/extension/amo-metadata.json`, source archive attached). The store build sets no `INDEX_URL`, so it needs no update host, no signing key and no further recipient in the privacy policy; the list is renewed with each extension version. The extension version is 0.1.1 because AMO signs a version number once and 0.1.0 went to the self-hosted build. That build (`scripts/publish-firefox.sh`, `update_url`) stays possible under its own version numbers.
- Source archive: `release-extension.sh` adds `packages/pipeline/out/index.json` and `BUILD-ENV` to it, because rebuilding the index downloads the lists of that day and would not reproduce the shipped file. Steps for reviewers: `BUILDING.md`.
- The privacy policy has its placeholders filled; neither it nor the wording has had legal review. Category on AMO: "other", change it in the developer hub if another fits better.
