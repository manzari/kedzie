# Correction process

The plan promises publishers and users a way to contest a verdict: a public form, a reply within 14 days, and a versioned public file of every override. This is how the code supports it.

## Intake

The "Report an error" link in the popup and on every citation marker opens `REPORT_URL` (build-time setting) with the journal or DOI prefilled in the title. Until a public form exists it points at this repository's issue tracker, which outside users cannot reach while the repository is private (decision D-05).

## Triage, within 14 days

1. Reproduce: which list and which date produced the verdict? The popup and marker card name both.
2. Decide which case applies:
   - **The list itself is wrong or outdated.** Tell the requester to contact the list maintainer (DOAJ, NLM, Retraction Watch, …). If the evidence is clear, also add an override so users are not affected until the next list release.
   - **Our matching is wrong** (wrong journal by URL or title, merged records). Fix the code and add a regression test; an override is a stop-gap only.
   - **The verdict is correct.** Reply with the source, its date and the wording rules: the tool reports what lists say and adds no judgement of its own.
3. Reply to the requester with the outcome and, for overrides, the override id.

## Overrides

`packages/pipeline/overrides.json` is the public, versioned record; its git history is the version history. The pipeline applies it on every build, before compiling the index. Each entry removes matching records from one source's list:

```json
{
  "format": 1,
  "overrides": [
    {
      "id": "OVR-0001",
      "date": "2026-11-10",
      "source": "bealls",
      "target": "journal",
      "action": "remove",
      "match": { "issn": "9000-0013", "title": "Journal of Test Flagging" },
      "reason": "Listed under a domain the journal never used; confirmed by archive records.",
      "reference": "https://…/issues/12"
    }
  ]
}
```

| Field | Rule |
| --- | --- |
| `id` | unique, never reused; keep removed entries' ids retired |
| `date` | `YYYY-MM-DD`, the day the decision was made |
| `source` | source id from `sources.config.json` (`bealls`, `kscien`, `hijacked`, `retraction-watch`, `local-…`) |
| `target` | `journal` (match on `issn`, `title`, `url`), `publisher` (`name`, `url`), `hijacked` (`url`, compared by host), `notice` (`doi`) |
| `action` | `remove` only. Overrides never add a listing: the tool reports lists, it does not make its own. |
| `match` | every given field must match (ISSN, normalised title, URL key, normalised publisher name, DOI) |
| `reason` | required, at least 10 characters, written for the public |
| `reference` | optional link to the request |

The pipeline refuses to build when the file is malformed, and prints a warning for overrides that matched nothing (the list may already have dropped the entry; remove the override then, but keep its id retired). Removing a listing from an override never triggers the 10% shrink guard, because the guard compares counts before overrides are applied.

To ship a correction: commit the override, run the pipeline (`npm start` in `packages/pipeline`, with `INDEX_SIGNING_KEY` to sign) and upload the result with `scripts/publish-index.mjs`. Extensions built with `INDEX_URL` pick up the new index on their next weekly check or when the user presses "Check for updates". Without `INDEX_URL` the correction reaches users only with the next extension release.
