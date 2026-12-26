# Kedzie: Privacy Policy

Last updated: 26 December 2026. Applies to the Kedzie browser extension (Firefox, Chrome, Edge). There is no Kedzie server.

## 1. Who is responsible

Marco Manzari, c/o COCENTER, Koppoldstr. 1, 86551 Aichach, Germany. Email: mail@manzari.dev

## 2. Summary

- The check of the page you are on runs inside your browser against a list stored on your device. The address of the page is never sent anywhere.
- Only DOIs and PubMed IDs, and, if you use free-text matching, the text of citations without a DOI, leave your browser. DOIs and citation text go to Crossref, PubMed IDs to PubMed (NCBI).
- These requests go straight from your browser to those services. We run no server in between and receive none of this data. They see your IP address, as any website you visit does.
- There is no account, user ID or cookie.
- Offline mode sends nothing at all.

## 3. What is processed

- **Verdict for the open page** (journal, ISSN, publisher, page address): on every check. Stays in your browser. Nothing is sent.
- **DOI of the open article, or DOIs found as citations on the page:** when a page or reference carries a DOI and offline mode is off. Sent to Crossref, directly from your browser. The DOI of the open article is sent only if the page names a DOI but no ISSN.
- **PubMed IDs found as citations on the page:** when a reference carries a PubMed ID and offline mode is off. Sent to PubMed (NCBI), directly from your browser.
- **Text of citations without a DOI** (up to 1,000 characters each): only when free-text matching is on and a citation scan runs. Sent to Crossref, directly from your browser.
- **Lookup results** (journal, ISSN, publisher, retraction notices): after each lookup. Stored on your device only (section 5).
- **Your settings** (enabled lists, scan mode, offline mode): stored by your browser. If browser sync is on, your browser vendor may sync them between your devices. We do not receive them.

The list of journals is part of the extension and is renewed with extension updates, which your browser fetches from the store you installed it from.

Citation scanning runs when you press "Scan citations". If you choose automatic mode (which asks for access to all sites), DOIs and citations are looked up on every page you open that contains them.

Because a DOI identifies an article, DOIs sent to Crossref and PubMed IDs sent to NCBI can reveal which articles you read, together with your IP address. We do not receive them and cannot link them to you.

Requests carry no cookies and no referrer. They may carry our own contact address (not yours) so that Crossref and NCBI can reach the maintainer of the tool in case of problems.

## 4. IP addresses and logs

Your IP address reaches Crossref and NCBI with each request, as with any website. We do not receive it and keep no logs, because we operate no server for the extension. Those services handle it under their own policies: https://www.crossref.org/operations-and-sustainability/privacy/ and https://www.nlm.nih.gov/web_policies.html

## 5. Cache

To answer faster and send fewer requests, the extension keeps the results of DOI, PubMed ID and citation lookups (journal, ISSN, publisher, retraction notices) in its own storage in your browser (IndexedDB). Found works and citation matches are kept up to 30 days, "not found" results and article notices 1 day, then ignored and replaced on the next lookup. Citation text is stored only as a one-way hash (SHA-256) used as the cache key. The cache never leaves your device; removing the extension deletes it.

## 6. Recipients

- Crossref (Publishers International Linking Association, Inc., USA): receives DOIs and, with free-text matching on, citation text to find journal metadata, directly from your browser.
- U.S. National Library of Medicine / NCBI (PubMed, USA): receives PubMed IDs, directly from your browser.
- Report link: "Report an error" opens github.com (GitHub, Inc., USA) in your browser. The link pre-fills a title with the journal name or DOI. Nothing is sent unless you open the link and submit.

Both lookup services are in the USA. Your browser contacts them directly when you use the functions described above; we do not pass any data on to them ourselves.

Kedzie does not sell data, show ads or use analytics.

## 7. Legal basis (GDPR)

- Looking up DOIs, PubMed IDs and citations you ask the extension to check: Art. 6(1)(b) GDPR, providing the function you requested. The recipients are Crossref and NCBI; we are not a recipient of this data.
- The local cache and the settings stay on your device.
- Automatic scanning and free-text matching are settings you control and can switch off at any time.

## 8. Retention

We hold no personal data. On your device, the cache keeps entries up to 30 days. Retention at Crossref and NCBI is governed by their policies.

## 9. Your rights

You may ask for access, rectification, erasure, restriction and objection (Art. 15-21 GDPR) and may complain to a supervisory authority, for example the Berliner Beauftragte für Datenschutz und Informationsfreiheit, Alt-Moabit 59-61, 10555 Berlin, Germany. Because we receive no data about you, we cannot identify any data as yours (Art. 11 GDPR); for data held by Crossref or NCBI, contact them. Contact: mail@manzari.dev

## 10. Offline mode

In Settings, "Offline mode" stops all network requests. Pages are still checked against the list on your device.

## 11. Changes

We will publish changes here and update the date above. Material changes will be noted in the extension's release notes.

---

## Appendix: notes for maintainers (not part of the published policy)

Not reviewed by a lawyer. The text above is what goes into the privacy policy field of the store listings; it describes the store build, which sets no `INDEX_URL` (no update host). A build with `INDEX_URL` also contacts that static host about once a week and on "Check for updates"; add the host and its country to sections 3, 4 and 6 before shipping such a build.

Checked against the code on 2026-12-26.

| Claim | Implemented in | Status |
| --- | --- | --- |
| Page check is local; page URL not sent | `packages/core/src/verdict.ts`, `packages/extension/src/background/router.ts` | Supported |
| Only DOIs, PubMed IDs and (opt-in) citation text in requests | `packages/extension/src/background/lookup/upstream.ts` | Supported |
| No cookies, no referrer, no user ID | `credentials: 'omit'`, `referrerPolicy: 'no-referrer'` in `lookup/upstream.ts` (`getJson`) | Supported |
| Offline mode: no requests | `OfflineError` in `background/lookup.ts`, `index-store.ts` `refresh()` | Supported |
| No server of ours | no backend in the repository | Supported |
| Cache 30 days / 1 day, local, SHA-256 keys for citations | `background/lookup/cache.ts`, `lookup/match.ts` (`citationKey`) | Supported |
| Update check only with `INDEX_URL` | `index-store.ts` | Supported |
| Contact email only if `CONTACT_EMAIL` set at build; sent as `mailto` / `email` | `lookup/upstream.ts`, `scripts/build.mjs` | Supported |

### Open points

1. **DOI of the open page is sent** when the page names a DOI but no ISSN, including in automatic mode (`router.ts` `enrich`). Stated in section 3.
2. **Operator contact email** is sent to Crossref and NCBI when `CONTACT_EMAIL` is set at build. Use a role address.
3. Firefox declares `data_collection_permissions.required: ['websiteContent']` for all users, even in offline mode.
4. **Third-country transfers.** Crossref and NCBI are US entities contacted by the user's browser. Section 6 says so plainly; whether a transfer mechanism is needed on our side has not had legal review, nor has the choice of Art. 6(1)(b) over consent.
