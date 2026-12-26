# Release checklist

Open decisions referenced below are in [decisions.md](decisions.md).

## Publishing the repository (once)

Decided 2026-12-26: the public repository is hosted on git.hauptstadt.monster and mirrored to `github.com/manzari/kedzie`; it starts with a fresh history, because the old commits hold copyrighted publisher pages and the former name (D-09, D-15).

- [x] `LICENSE` (MPL-2.0), licence fields in the packages, data and fixture notices in the README.
- [x] Nature and IOP fixture pages removed.
- [x] "Report an error" and the source links point to `github.com/manzari/kedzie`.
- [ ] Commit the cleaned tree, then create the public history from it and push it to a **new** repository (never push the old `main` there, and do not mirror the old `manzari/blaubaer`):
  ```sh
  git checkout --orphan public && git commit -m "Kedzie 0.1.1" && git push <new remote> public:main
  ```
  Give the commit an evening timestamp first if the eveningize guard applies.
- [ ] Create `github.com/manzari/kedzie` with issues enabled (the report link opens `issues/new` there) and set up the push mirror from Forgejo.
- [ ] The CI workflow is Forgejo-only (`.forgejo/workflows/ci.yml`); it does not run on the GitHub mirror.

## Before the first store release

- [x] Licence (D-07), publisher identity and add-on id (D-12), public issue tracker for `REPORT_URL` (D-05).
- [x] Privacy policy placeholders filled (`docs/legal/privacy-policy.md`). Still without legal review, as is the wording (`docs/legal/wording-inventory.md`).
- [ ] Decide the lists that ship (D-01, D-02, D-03). Current build: DOAJ, MEDLINE, Retraction Watch, no blacklist; the AMO listing text says so.
- [ ] Decide whether `CONTACT_EMAIL` is set in the build (role address; raises Crossref and NCBI rate limits).
- [ ] Store builds set no `INDEX_URL`: the list is renewed with each extension version. To add weekly list updates later: create the signing key (D-11, `cd packages/pipeline && node dist/cli.js --keygen`), pick the static host, upload with `scripts/publish-index.mjs`, and name the host in the privacy policy.
- [ ] AMO listing pictures: AMO takes PNG or JPG, the landing page pictures in `promo/images` are WebP. Upload screenshots in the AMO developer hub after the first submission.
- [ ] Beta with 20–50 researchers and librarians (plan); collect wrong verdicts through the report link.
- [ ] Fill the missing identification fixtures locally and rerun `packages/accuracy` (target ≥ 95% on 30 platforms).

## Every release

1. Bump `version` in `packages/extension/package.json`.
2. Rebuild the index: `cd packages/pipeline && ../../scripts/dnode sh -c "npm run build && npm start"` (with `INDEX_SIGNING_KEY` in the environment to sign). Publish it with `scripts/publish-index.mjs` if `INDEX_URL` is used.
3. Run all tests: unit tests per package, `npm run e2e`, `npm run e2e:firefox`, `npm run e2e:real` (needs network access to Crossref).
4. Commit, then build the release files from a clean tree:
   ```sh
   CONTACT_EMAIL=<role address> scripts/release-extension.sh
   ```
   All variables are optional (`INDEX_URL`, `INDEX_PUBLIC_KEY`, `REPORT_URL` too). Output in `release/<version>/`: Chrome/Edge zip, Firefox zip, source archive with the index and `BUILD-ENV` (AMO asks for it because the code is bundled; build steps in `BUILDING.md`), `SHA256SUMS`, `BUILD-INFO`.
5. Upload:
   - Chrome Web Store and Microsoft Edge Add-ons: `kedzie-chrome-<version>.zip`; texts, permission justifications and data-use answers in `docs/legal/store-listing.md`.
   - Firefox AMO: `scripts/submit-amo.sh` (needs `WEB_EXT_API_KEY` and `WEB_EXT_API_SECRET` in `.env`). It submits `dist/firefox` as a listed version with the source archive and the listing data in `packages/extension/amo-metadata.json`; update `release_notes` there first. For the first listed version, paste the privacy policy (text above the appendix of `docs/legal/privacy-policy.md`) into the listing afterwards; the API call cannot set it. If the API refuses the metadata, upload `kedzie-firefox-<version>.zip` and the source archive by hand at https://addons.mozilla.org/developers/ and copy the texts from the JSON.
   - A version number can be signed only once per add-on, listed or not: 0.1.0 was used for the self-hosted build. `scripts/publish-firefox.sh` (self-hosted, with `update_url`) and the AMO listing need different version numbers.
6. Tag the commit `v<version>` and push the tag.
