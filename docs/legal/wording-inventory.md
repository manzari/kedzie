# Wording inventory for legal review

Status: Draft for review, not legal advice.

Purpose: every user-facing string the extension can show, for the planned review of defamation and unfair-competition risk. Paths are relative to `packages/`. File:line references were taken before the backend was removed (2026-12-26) and may have shifted. `[3P]` marks a string that names a third party's list or can name a publisher or journal (dynamic data). Items in angle brackets are filled from list data at runtime.

Key points for the reviewer:
- Verdict labels `Flagged` and `Disputed` appear next to named journals and publishers, taken from third-party lists.
- Evidence texts name the list and date but contain no wording of our own about quality. Source names come from the pipeline (see section 9).
- Publisher-level matches (a journal flagged because its publisher is listed) are the highest-exposure case.

## 1. Popup (`extension/src/popup/`)

| File:line | String | Mark |
| --- | --- | --- |
| popup.html:11 | Checking this page… | |
| popup.html:6 | Kedzie (title) | |
| view.ts:7 | A listed journal can still publish a weak paper. | |
| view.ts:8 | Open a publication page and click the toolbar button to check it. | |
| view.ts:9 | No journal or article detected on this page. You can still scan its citations. | |
| view.ts:11 | Glyphs ✕ ! ✓ ? | |
| view.ts:14-18 | `<n> reference(s): <n> listed, <n> flagged, <n> disputed, <n> unknown, <n> pending` | |
| view.ts:39 | `<verdict label>` (heading, see section 5) | [3P] |
| view.ts:40 | `<journal title>` | [3P] |
| view.ts:41 | `<verdict summary>` (see section 5) | [3P] |
| view.ts:60 | Evidence (heading) + evidence texts | [3P] |
| view.ts:62 | Notes (heading) + note texts | [3P] |
| view.ts:66 | Checking this page… | |
| view.ts:71 | Offline mode is on: no network requests are made. | |
| view.ts:75 | Scan citations (button) | |
| view.ts:78 | Citation scanning is switched off in the settings. | |
| view.ts:83 | Settings | |
| view.ts:88 | Report an error | |
| popup.ts:14 | Scanning… | |
| popup.ts:18 | Scan started. Results appear next to each reference. | |
| popup.ts:18,20 | Could not scan this page. | |
| popup.ts:58 | Something went wrong. | |

## 2. Options page (`extension/src/options/`)

| File:line | String | Mark |
| --- | --- | --- |
| options.html:6,12 | Kedzie settings | |
| options.html:16 | Sources | |
| options.html:17 | Each source is a list with its own date and licence. Switch off any you do not want to use. | |
| options.html:22-24 | Network; Offline mode: make no network requests at all; DOI-only citations then stay unresolved and are shown as pending. | |
| options.html:33-38 | Citation scanning; Off; On demand: only when you press "Scan citations"; Automatic: scan every page (asks for access to all sites) | |
| options.html:41 | Match citations without a DOI by their text (sends the citation text to Crossref) | |
| options.html:45-47 | List data; Check for updates | |
| options.html:51 | Privacy: what leaves your browser | |
| options.ts:22 | `Use <source name>` (aria-label) | [3P] |
| options.ts:30 | `<source name>` | [3P] |
| options.ts:32 | `<kind>, <dateLabel>, licence: <licence>, <n> entries` | [3P] |
| options.ts:43-44 | `Bundled/Downloaded list built <date>, last checked <date>` / `, never checked for updates` | |
| options.ts:18 | Saved. | |
| options.ts:63 | Access to all sites was not granted, so scanning stays on demand. | |
| options.ts:89,93,95 | Checking for updates…; Offline mode is on, so no check was made.; Done.; Update check failed. | |
| options/logic.ts | `PRIVACY_POINTS`, five points, quoted in full below | [3P] |

`PRIVACY_POINTS` (options page, "Privacy: what leaves your browser"):
1. The check of the page you are on runs inside your browser, against a list stored on your device. The page address is never sent anywhere.
2. Only DOIs and PubMed IDs leave your browser: the DOI of a checked page that names no ISSN, and the DOIs and PubMed IDs of references when you scan citations. DOIs go to Crossref and PubMed IDs to PubMed (NCBI) to look up the journal. With free-text matching switched on, the text of citations without a DOI is sent to Crossref too during a scan.
3. These requests go straight from your browser to Crossref and PubMed. There is no Kedzie server in between, so those two services see your IP address, as any website you visit does.
4. No user ID, cookie or account is used. Lookup results are kept on your device for up to 30 days so the same reference is not asked for twice.
5. Offline mode sends nothing at all.

Licence strings shown in settings (pipeline `adapters/*.ts`, field `licence`) name third parties and make statements about their terms:
- bealls.ts:57: "No licence; archived third-party list, subjective criteria" [3P]
- hijacked.ts:49: "No licence stated; permission from Retraction Watch required before..." [3P]
- kscien.ts:16: "Terms not checked; local file only" [3P]
- doaj.ts:46: "CC0 (DOAJ terms, journal metadata)" [3P]
- retraction-watch.ts:45: "CC0 (published by Crossref)" [3P]
- medline.ts:107: "NLM Catalog data via NCBI E-utilities and FTP, free to use; NLM ter..." [3P]
- Local licensed lists: `licence` from config (`pipeline/src/adapters/local.ts:17`) [3P]

## 3. Toolbar (`extension/src/background/icon.ts`)

| File:line | String | Mark |
| --- | --- | --- |
| icon.ts:15 | Kedzie (title, no verdict) | |
| icon.ts:21 | `Kedzie: <verdict label>` (tooltip) | [3P] |
| icon.ts:11 | Badge glyphs ✕ ! ✓ ? | |
| background/router.ts:119 | Citation scanning is switched off in the settings. | |
| background/router.ts:129 | Could not scan this page. | |
| background/router.ts:173 | Unknown request | |
| background lookup module (formerly `backend.ts:8,62`; check the current messages) | Offline mode: no network requests are made; the failed-request message (formerly `Backend <path> failed with status <n>`) | |

## 4. Citation markers and cards (`extension/src/content/citations/marker.ts`)

| File:line | String | Mark |
| --- | --- | --- |
| marker.ts:10-14 | Chip texts: ✕ Flagged, ! Disputed, ✓ Listed, ? Unknown, … Checking | |
| marker.ts:83 | matched by text | |
| marker.ts:105 | Checking this reference | |
| marker.ts:109 | `<verdict label>` (card heading) or Unknown | [3P] |
| marker.ts:110 | `<verdict summary>` or the unknown sentence (section 5) | [3P] |
| marker.ts:113 | `<evidence text>` list | [3P] |
| marker.ts:118 | `<note>` list | [3P] |
| marker.ts:121 | Report an error | |
| marker.ts:58 | Prefilled issue title: `Verdict error: <journal or DOI> (<label>)` (also `shared/report.ts:6`, fallback "unknown journal" at report.ts:5) | [3P] |

The chip text "Flagged" on a reference appears without the list name; the name is in the hover card only.

## 5. Verdict labels and summaries (`core/src/verdict.ts`)

| File:line | String | Mark |
| --- | --- | --- |
| verdict.ts:179 | Label `Flagged: possible clone site`; summary = site evidence texts | [3P] |
| verdict.ts:181 | Label `Flagged: retracted`; summary = retraction texts | [3P] |
| verdict.ts:184 | Label `Disputed`; summary = blacklist and whitelist texts joined by `; ` | [3P] |
| verdict.ts:187 | Label `Flagged` or `Flagged (publisher-level)`; summary = blacklist texts | [3P] |
| verdict.ts:190 | Label `Listed in <source names joined with " and ">`; summary = whitelist texts | [3P] |
| verdict.ts:192 | Label `Unknown` | |
| verdict.ts:14 | Not on any enabled list. Free whitelists miss many good subscription journals. | |
| marker.ts:5 | same sentence, duplicated | |

## 6. Evidence templates (`core/src/verdict.ts`)

| File:line | Template | Mark |
| --- | --- | --- |
| verdict.ts:23 | `Listed in <list>, data from <date label>` (whitelist journal) | [3P] |
| verdict.ts:22-23 | `Publisher <name> listed in <list>, data from <date label>` | [3P] |
| verdict.ts:24 | `Listed on <list>, <date label>` (blacklist journal, e.g. "Listed on Beall's archive, 2017 snapshot") | [3P] |
| verdict.ts:22,24 | `Publisher <name> listed on <list>, <date label>` | [3P] |
| verdict.ts:55 | `Domain listed on <list> as a possible clone of <title>, <date label>` | [3P] |
| verdict.ts:91 | `Retracted on <date> (<source>)` / `Retracted (<source>)` | [3P] |

## 7. Note templates (`core/src/verdict.ts`)

| File:line | Template | Mark |
| --- | --- | --- |
| verdict.ts:27-31 | `Expression of concern, <date> (<source>)` / `Correction, <date> (<source>)` | [3P] |
| verdict.ts:121 | `A journal with the same title is listed on <list>, <date label>. The ISSN on this page does not appear there.` (shown instead of a flag when only the title matches a list entry without ISSN and the page has another ISSN) | [3P] |
| verdict.ts:215 | Matched by publisher only | |
| verdict.ts:216 | Matched by text | |

## 8. Store listing and manifest

- `extension/scripts/manifest.mjs`: name "Kedzie"; description "Shows which lists a journal appears on, with sources and dates. Pages are checked locally; only DOIs and citation text are sent."
- Store texts: see `docs/legal/store-listing.md`.

## 9. Source and list names shown to users

| Source id | Name shown | Date label | File:line | Mark |
| --- | --- | --- | --- | --- |
| doaj | DOAJ | `<date>` | pipeline/src/adapters/doaj.ts:40 | [3P] |
| medline | MEDLINE | `<date>` | adapters/medline.ts:101 | [3P] |
| retraction-watch | Retraction Watch | `<date>` | adapters/retraction-watch.ts:39 | [3P] |
| hijacked | Hijacked Journal Checker | `<date>` | adapters/hijacked.ts:43 | [3P] |
| bealls | Beall's archive | 2017 snapshot | adapters/bealls.ts:51,55 | [3P] |
| kscien | kscien (id; check display name) | | adapters/kscien.ts:10 | [3P] |
| local-* | from config (`displayName`) | | adapters/local.ts:11 | [3P] |
| crossref | Crossref (live retraction/correction notices) | | extension lookup module (formerly backend/src/upstream.ts:64) | [3P] |
| pubmed | PubMed (retracted-publication type) | | extension lookup module | [3P] |

OpenAlex (retraction flag) is no longer used (2026-12-26).

## 10. Open questions for the reviewer

1. Is "Flagged" acceptable for a blacklist match, or should it read "On a list" / "Listed on a blacklist"?
2. The label `Flagged: possible clone site` for the Hijacked Journal Checker.
3. Publisher-level matches: does `Flagged (publisher-level)` attribute another party's list entry to a journal fairly?
4. Is the green text "Listed in DOAJ" plus the caveat sufficient against reliance claims?
5. Chip text alone ("Flagged") in running text on third-party pages, without list name.
6. The report link publishes journal name and verdict in a public issue title.
