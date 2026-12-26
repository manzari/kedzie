# Store listing texts

Status: Draft for review, not legal advice.

Wording rules: report, do not judge. Never use "fake", "predatory", "scam", "trustworthy", "reputable". Green reads "listed in DOAJ". Store character limits are as known at drafting time; recheck before submission.

## Name

Kedzie (6 characters; limits: Chrome 75, Edge 30, AMO 50)

## Short description

| Store | Limit | Text | Length |
| --- | --- | --- | --- |
| Chrome Web Store (summary, from manifest `description`) | 132 | Shows which public lists a journal appears on, with each list's name and date. Pages are checked locally. | 106 |
| Microsoft Edge Add-ons | uses manifest description | same as Chrome | 106 |
| Firefox AMO (summary) | 250 | Shows which public lists a journal or reference appears on, such as DOAJ, MEDLINE and Retraction Watch, with each list's name and date. Pages are checked on your device; only DOIs, PubMed IDs and citation text go to Crossref and PubMed. | 236 |

Manifest `description` currently reads "Shows which lists a journal appears on, with sources and dates. Pages are checked locally; only DOIs and citation text are sent." (fits 132; check that it still matches the privacy text, it omits PubMed IDs and the recipients). Keep it or use the Chrome text above.

## Long description (all stores)

The Firefox AMO listing is submitted from `packages/extension/amo-metadata.json` (summary, description, category, licence, notes for reviewers); keep it in step with this text. It says that this version ships no blacklist.

Kedzie tells you which public lists a journal appears on, so you can see the evidence yourself.

Open a journal or article page and click the toolbar button. You get one of four results:

- Listed in DOAJ (or another whitelist such as MEDLINE): the journal appears on that list.
- Flagged: the journal, publisher or website appears on a blacklist, the page's domain appears on a list of possible clone sites, or the article is recorded as retracted.
- Disputed: the journal appears on both a blacklist and a whitelist.
- Unknown: the journal is on none of your enabled lists. This is a normal result; free lists miss many journals.

Every result names the list and its date, for example "Listed on [list name], [date]". Kedzie reports what lists say. It does not rate journals, and it cannot say whether a particular paper is sound: a listed journal can still publish a weak paper.

Citations: press "Scan citations" to mark references on the page that carry a DOI or link. With free-text matching on, references without a DOI are matched by their text and marked "matched by text". Hover or focus a marker to see the sources.

Your control:
- Switch each list on or off in Settings.
- Offline mode makes no network requests at all.
- By default the extension works only on the page you click it on. Automatic scanning is optional and asks for access to all sites.

Privacy: the check of the open page runs on your device against a list stored in the extension. The page address is never sent. Only DOIs, PubMed IDs and, with free-text matching, citation text are sent, directly from your browser to Crossref and PubMed (NCBI) for journal details. There is no Kedzie server in between, so those services see your IP address. No account, no cookies, no analytics. The privacy policy is in the store listing.

Lists used (availability and defaults may change): DOAJ, MEDLINE, Retraction Watch database. Found an error? Use "Report an error" in the popup or marker card. How corrections are handled: https://github.com/manzari/kedzie/blob/main/docs/corrections.md

Publisher: Marco Manzari. Contact: mail@manzari.dev. Source code (MPL-2.0): https://github.com/manzari/kedzie

## Single-purpose statement

Kedzie has one purpose: to show, for the journal or reference on a web page, which public lists (whitelists, blacklists, retraction and clone-site lists) it appears on, with each list's name and date.

## Permission justifications

| Permission | Justification |
| --- | --- |
| `activeTab` | Lets the extension read the page's journal metadata (DOI, ISSN, journal title, publisher meta tags) only on the tab where the user clicked the toolbar button, and show the result there. No broad access is needed for the default mode. |
| `scripting` | Injects the page-reading script and, on request, the citation-marker script into the tab the user activated, or into sites where the user granted automatic mode. |
| `storage` | Saves the user's settings (enabled lists, scan mode, offline mode), the per-tab result and the date of the last list update check, and the cache of lookup results. |
| `alarms` | Schedules the weekly check for a newer list file (only when the build has an update address). It does nothing in offline mode. |
| `unlimitedStorage` | The list index (tens of thousands of journals and retraction notices) is stored locally in IndexedDB so that pages are checked on the device without sending the page address anywhere. The index can exceed the default quota. |
| Host permissions: `https://api.crossref.org/*`, `https://eutils.ncbi.nlm.nih.gov/*` and, when the build sets an update address, that host `[INDEX_URL host]` | Required to look up DOIs and citation text at Crossref, PubMed IDs at NCBI, and to download list updates. Limited to these origins. |
| Optional host permission `<all_urls>` | Requested only if the user selects "Automatic" scan mode in Settings, so the extension can read metadata and mark citations on every page without a click (journal sites, Wikipedia, PubMed, news). Never requested otherwise; the user can revoke it by switching back to "On demand". |

Remote code: none. All code ships in the package.

## Chrome Web Store: privacy practices tab

Data usage ("Does your extension collect or use...?"):

| Category | Answer | Reason |
| --- | --- | --- |
| Personally identifiable information | No | |
| Health information | No | |
| Financial and payment information | No | |
| Authentication information | No | |
| Personal communications | No | |
| Location | No | |
| Web history | No | The page address and history are never sent. |
| User activity | No | No clicks, scrolling or keystrokes are collected. |
| Website content | Yes (review) | DOIs found on pages and, with free-text matching, citation text are sent to Crossref and PubMed (NCBI) to look up journals. We receive and store none of it; results are cached on the device for up to 30 days. |

Certifications to tick: data is not sold to third parties; not used for purposes unrelated to the single purpose; not used for creditworthiness or lending.

Privacy policy: paste the text of `docs/legal/privacy-policy.md` above its appendix (AMO has a field for it), or link the landing page once it is deployed. Notes for reviewers: test with an article page from a DOAJ-listed journal; automatic mode requests `<all_urls>` through the options page.

Reviewer judgement call: a DOI of the article the user reads can be read as web history. The policy states this plainly; consider whether to answer "Web history: Yes" if the store reviewer asks.

## Firefox: data_collection_permissions

Current manifest value (`packages/extension/scripts/manifest.mjs`):

```json
"data_collection_permissions": { "required": ["websiteContent"] }
```

Rationale: the extension transmits website content, namely DOIs found on pages and, with free-text matching, citation text, to Crossref and PubMed (NCBI), directly from the browser, in order to identify journals. We run no server for this. This is core to the function, so it is declared as required. No personal identifiers, browsing history, location, authentication data or analytics are collected. Alternative to consider: move citation text to `optional` (it is only sent when the user keeps "Match citations without a DOI by their text" on and starts a scan) and keep DOIs required. AMO listing notes: the source archive and `BUILDING.md` go with every version (`scripts/submit-amo.sh`); the add-on id is `kedzie@manzari.dev` and can no longer change, version 0.1.0 was signed under it.
