# Kedzie Browser Extension: Implementation Plan

Nov 10, 2026 · @Mister

## Summary

The full version is a cross-browser extension plus a small data backend (removed 2026-12-26, see decisions A-14). One experienced developer can build it in about 14 weeks (estimate). It does three things:

1. Rates the publication on the page being viewed.
2. Flags citations that carry a DOI or a link.
3. Flags free-text citations, at lower confidence.

Every verdict is one of four states: flagged, disputed, listed as reputable, or unknown. Each verdict names the list it came from and that list's date. Retracted articles are marked whatever the journal.

The code is the smaller part of the work. The quality and legal handling of the lists decide whether people trust the tool.

## Architecture

&#91;embedded content: architecture · extension, backend, external sources\]

Verdicts for the current page come from the index stored in the extension, so browsing history never leaves the browser. Only DOIs and, in phase 3, citation text go to the backend, which caches answers from OpenAlex and Crossref. *Superseded 2026-12-26: the backend was removed and the extension calls Crossref and NCBI directly, see decisions A-14.*

The backend stays small: one weekly job, one cache and two endpoints. No API key is shipped inside the extension. *Superseded 2026-12-26: the backend was removed and the extension calls Crossref and NCBI directly, see decisions A-14.*

## Data sources

Five free sources cover whitelisting, retractions, clone sites and DOI lookup. The blacklists are the weak point: the free ones are thin or dated, and the maintained one is paid.

| Source | Role | Access | Reuse terms |
| --- | --- | --- | --- |
| [DOAJ journal CSV](https://doaj.org/docs/journal-csv) | Whitelist of open access journals | Free CSV, no login, within 30 days of live data. Premium: within 1 hour | Journal metadata is CC0 ([DOAJ terms](https://doaj.org/terms), v1.6) |
| [Crossref REST API](https://www.crossref.org/documentation/retrieve-metadata/) | DOI to journal, ISSN and publisher. Retractions in the `update-to` field | Free, no registration. Send a contact email with requests | Bibliographic metadata counts as facts, no copyright |
| [Retraction Watch database](https://www.crossref.org/documentation/retrieve-metadata/retraction-watch/) | Retracted articles | Free CSV in a git repository, updated every working day | CC0 |
| [Hijacked Journal Checker](https://retractionwatch.com/the-retraction-watch-hijacked-journal-checker/) | Clone sites of real journals | Public spreadsheet. [Over 400 entries](https://retractionwatch.com/2025/12/26/retraction-watch-hijacked-journal-checker-now-has-400-entries/) in December 2025, 70 to 80 new per year | No licence stated. Ask Retraction Watch for permission |
| [OpenAlex API](https://help.openalex.org/api/authentication/) | Batch DOI lookups, fallback metadata | Free key with $1 of usage per day, up to 100 IDs per filter, 30 requests per second | The key must stay on the backend; OpenAlex is not used (superseded 2026-12-26) |
| Beall's list, archived copy | Blacklist | Free. [Managed anonymously and updated infrequently](https://ese.arphahub.com/article_preview.php?id=118119) | No licence, subjective criteria, highest legal exposure |
| Kscien's list | Blacklist | Free | Terms not checked yet. The review that recommends it was written by Kscien members |
| Cabells Predatory Reports | Blacklist, actively maintained | Paid subscription | Needs a redistribution licence. Price unknown |

Gap to close in phase 0: DOAJ lists only open access journals, so subscription journals such as Nature would show as Unknown. A second whitelist is needed. Candidates are the journals indexed in MEDLINE and the Norwegian register of scientific journals; access terms for both are not checked yet.

The pipeline compiles all lists into one index keyed by ISSN, publisher and web domain. The index ships inside the extension and refreshes weekly.

## Verdict model

A verdict reports what the lists say; it does not judge the journal itself. Signals are checked in this order and the first match decides.

| Order | Signal | Verdict | Colour |
| --- | --- | --- | --- |
| 1 | Page domain is on the hijacked-journal list | Flagged: possible clone site | Red |
| 2 | Article is retracted | Flagged: retracted | Red |
| 3 | Journal or publisher is on a blacklist and on a whitelist | Disputed | Amber |
| 4 | Journal or publisher is on a blacklist only | Flagged | Red |
| 5 | Journal is on a whitelist only | Listed as reputable | Green |
| 6 | No match | Unknown | Grey |

Rules that apply to every verdict:

- The text names the source and its date, for example "Listed on Beall's archive, 2017 snapshot". It never says "fake journal".
- A journal-level match outranks a publisher-level match, and a publisher-level match is labelled as such.
- Unknown is a normal result, not a warning. Free whitelists miss many good subscription journals.
- An expression of concern or a correction adds a note but does not change the colour.
- Each list can be switched off by the user.
- Every colour comes with an icon and a text label, so the verdict does not depend on colour vision.

## Phase 1: rate the current page

Goal: a verdict on any publication page in under a second, in Chrome, Edge and Firefox from one codebase.

1. **Scaffold.** A WebExtension on Manifest V3, written in TypeScript, with a toolbar button, a popup and a settings page.
2. **Identify the publication.** Read the `citation_doi`, `citation_issn`, `citation_journal_title` and `citation_publisher` meta tags. Fall back to Dublin Core and JSON-LD, then a DOI in the URL, then the page domain.
3. **Resolve.** If the page gives a DOI but no ISSN, look the DOI up at Crossref for the ISSN, the publisher and any retraction notice.
4. **Match.** Look up ISSN, publisher and domain in the local index and apply the verdict order.
5. **Show.** Colour the toolbar icon. The popup lists the verdict, each source with its date, and a "report an error" link.
6. **Settings.** Switch lists on or off, and offer an offline mode that never contacts a server.

Out of scope in this phase: PDFs opened without a DOI in the URL.

Done when the journal is identified correctly on at least 95% of test pages from the 30 largest publisher platforms.

## Phase 2: flag citations with a DOI or link

Goal: every reference that carries a DOI or a publisher link gets a small marker beside it.

1. **Find.** Scan the page for `doi.org` links, bare DOIs in text, PubMed links and links to known journal domains. Keep watching for content that loads later.
2. **Resolve in batches.** Send new DOIs to the backend. It answers from its cache, or asks OpenAlex (100 DOIs per call) with Crossref as the second source. A DOI's journal rarely changes, so cached entries are kept long term. *Superseded 2026-12-26: the backend was removed and the extension calls Crossref and NCBI directly, see decisions A-14.* Now the extension asks Crossref (50 DOIs per call) and caches locally.
3. **Match.** Use the same index and verdict order as phase 1, including retractions.
4. **Show.** A marker with colour and icon after each citation, a hover card with the sources, and a count in the popup, for example "42 references: 36 listed, 2 flagged, 4 unknown".
5. **Stay light.** Resolve only citations near the visible part of the page. Offer an on-demand mode that scans only when the user clicks.

Target pages: article reference lists, Wikipedia, Google Scholar and PubMed result pages, and news articles that link to studies.

Done when at least 98% of DOIs resolve to a journal, and scanning a page with 100 references blocks the page for less than 200 ms.

## Phase 3: flag free-text citations

Goal: flag citations that have no DOI, and show nothing rather than a guess.

1. **Detect.** Find citation-shaped text: entries under a "References" heading, and inline strings with authors, a year and a journal name.
2. **Match to a DOI.** Send each string to Crossref's bibliographic search (`query.bibliographic`). Keep the top result only if title, year and first author agree. In a [Crossref test](https://www.crossref.org/blog/reference-matching-for-real-this-time/) on 2,000 real reference strings, search plus validation reached 98.1% precision and 94.6% recall.
3. **Fall back to the journal name.** If no DOI is found, match the journal name exactly against the index after expanding standard abbreviations. This step matters because many predatory journals register no DOIs. Never use fuzzy name matching alone: predatory journals imitate real titles.
4. **Optional AI parser.** A language model can split messy citations into fields before step 2. It runs on the backend (removed 2026-12-26), costs money per page and stays opt-in.
5. **Show the uncertainty.** Markers from this phase have a dashed outline and the label "matched by text".

Out of scope: vague mentions such as "a study shows" with no citation.

Done when at least 95% of the markers shown are correct on a hand-checked set of 500 citations.

## Legal and trust safeguards

The tool publishes negative statements about businesses, so wording and process matter as much as code.

- **Report, do not judge.** Every verdict is a sourced fact: which list, which date. The tool adds no wording of its own about a journal's quality.
- **Legal review before launch.** A lawyer checks the wording against defamation and unfair-competition law in the countries of release.
- **Correction process.** A public form for publishers and users, a reply within 14 days, and a versioned public file of every override.
- **Open methods.** Publish the code, the verdict order and the list of sources.
- **Licences.** Ship only lists whose terms allow redistribution. Get written permission for the Hijacked Journal Checker and for any blacklist without a licence.
- **Privacy.** The page check runs locally. Only DOIs and, in phase 3, citation text leave the browser, with no user ID, and the backend keeps no request logs. *Superseded 2026-12-26: the backend was removed and the extension calls Crossref and NCBI directly, see decisions A-14.* Now there is no server; Crossref and NCBI see the user's IP address. A short privacy policy states this and meets GDPR.
- **Permissions.** Ask for access to the active tab by default. Access to all sites is an opt-in for automatic scanning. This also eases store review.
- **No false comfort.** Green reads "listed in DOAJ", not "trustworthy". The popup says that a listed journal can still publish a weak paper.

## Testing and accuracy

A release ships only when every target below is met on hand-labelled test sets. The targets are proposals.

| Area | Test set | Target |
| --- | --- | --- |
| Journal identification (phase 1) | Saved pages from the 30 largest publisher platforms | At least 95% correct |
| Wrong red flags | 200 journals from the whitelists | None flagged red. Disputed is allowed |
| Blacklist coverage | 200 journals from the shipped blacklists | At least 95% flagged or disputed |
| DOI resolution (phase 2) | 1,000 DOIs across publishers and years | At least 98% resolved |
| Text matching (phase 3) | 500 hand-checked citations | At least 95% of shown markers correct |
| Page impact | A page with 100 references | Under 200 ms of blocking time |

- Automated browser tests run the extension in Chrome and Firefox on saved pages with every change.
- The pipeline refuses to publish an index if any list shrinks by more than 10%. This catches format changes at the source.
- A beta with 20 to 50 researchers and librarians collects wrong verdicts before the public launch.

## Timeline, effort and running costs

&#91;embedded content: roadmap · 5 stages, each with its gate\]

The plan needs about 14 person-weeks of development, one legal review and a part-time curator after launch. Each phase can be released on its own once its gate is passed.

| Running cost | Amount |
| --- | --- |
| Crossref, DOAJ and Retraction Watch data | Free |
| OpenAlex | Free up to $1 of usage per day per key |
| Hosting for the pipeline, cache and endpoints | Small at launch volumes (estimate, no quote yet); the cache and endpoints no longer exist (2026-12-26), only static hosting for index files is optional |
| Cabells licence, if chosen | Unknown, quote needed |
| AI parser in phase 3, if chosen | Usage-based, per page scanned |

## Risks and open decisions

The largest risks are legal and data-related, not technical.

| Risk | Mitigation |
| --- | --- |
| A flagged publisher threatens legal action | Sourced wording, legal review, correction process |
| Blacklists are dated or biased | Several lists, dates shown, the Disputed state, lists can be switched off |
| Green is read as a quality guarantee | Careful wording, retraction check, note in the popup |
| A data provider changes its terms, as OpenAlex did in 2026 with usage-based pricing | Two metadata providers (now Crossref and NCBI), a local cache (was: backend cache), a local index for the page check |
| A store rejects broad permissions | Active-tab access by default, all-sites access as opt-in |
| Upkeep stalls after launch | Automated weekly pipeline, 2 to 4 hours of curation per week (estimate) |

Decisions needed before phase 0 ends:

- [ ] Which blacklists ship by default, and whether to license Cabells
- [ ] Which second whitelist covers subscription journals
- [ ] Permission from Retraction Watch to use the Hijacked Journal Checker
- [ ] Phase 3 with rules only, or with an AI parser
- [ ] Who answers correction requests
- [ ] Funding: free, donations or institutional licences
- [ ] Open source licence for the code and the index

## Sources

- [DOAJ: Journal CSV](https://doaj.org/docs/journal-csv)
- [DOAJ: Terms and conditions](https://doaj.org/terms)
- [Crossref: Metadata Retrieval](https://www.crossref.org/documentation/retrieve-metadata/)
- [Crossref: Retraction Watch data](https://www.crossref.org/documentation/retrieve-metadata/retraction-watch/)
- [Crossref: Reference matching, for real this time](https://www.crossref.org/blog/reference-matching-for-real-this-time/)
- [OpenAlex: Authentication](https://help.openalex.org/api/authentication/)
- [Retraction Watch: Hijacked Journal Checker](https://retractionwatch.com/the-retraction-watch-hijacked-journal-checker/)
- [Retraction Watch: the Checker now has 400 entries](https://retractionwatch.com/2025/12/26/retraction-watch-hijacked-journal-checker-now-has-400-entries/)
- [European Science Editing: Lists of predatory journals and publishers](https://ese.arphahub.com/article_preview.php?id=118119)
