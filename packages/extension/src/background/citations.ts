import { evaluate, findJournalsByTitle, journalNameCandidates, normalizeDoi, normalizePmid } from '@kedzie/core';
import type { PublicationQuery, ResolvedWork, Verdict } from '@kedzie/core';
import type { BackgroundContext } from '../shared/context.ts';
import type { CitationLinkItem, CitationResult, CitationTextItem } from '../shared/messages.ts';

const RESOLVE_CHUNK = 100;
const MATCH_CHUNK = 20;

function chunks<T>(arr: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

export async function resolveCitationLinks(ctx: BackgroundContext, items: CitationLinkItem[]): Promise<CitationResult[]> {
  const [index, isSourceEnabled, settings] = await Promise.all([ctx.getIndex(), ctx.isSourceEnabled(), ctx.getSettings()]);
  const works = new Map<string, ResolvedWork | null>();
  const pmidWorks = new Map<string, ResolvedWork | null>();
  if (!settings.offline) {
    const dois = [...new Set(items.map((i) => (i.doi ? normalizeDoi(i.doi) : null)).filter((d): d is string => !!d))];
    const pmids = [
      ...new Set(
        items
          .filter((i) => !(i.doi && normalizeDoi(i.doi)))
          .map((i) => (i.pmid ? normalizePmid(i.pmid) : null))
          .filter((p): p is string => !!p),
      ),
    ];
    for (const part of chunks(pmids, RESOLVE_CHUNK)) {
      try {
        const res = await ctx.lookup.resolvePmids(part);
        for (const p of part) if (p in res) pmidWorks.set(p, res[p] ?? null);
      } catch {
        // unresolved PMIDs fall back to the local evaluation
      }
    }
    for (const part of chunks(dois, RESOLVE_CHUNK)) {
      try {
        const res = await ctx.lookup.resolve(part);
        for (const d of part) if (d in res) works.set(d, res[d] ?? null);
      } catch {
        // unresolved DOIs fall back to the local evaluation
      }
    }
  }
  return items.map((item) => {
    const doi = item.doi ? normalizeDoi(item.doi) : null;
    const pmid = !doi && item.pmid ? normalizePmid(item.pmid) : null;
    const query: PublicationQuery = {};
    if (doi) query.doi = doi;
    if (item.url) query.url = item.url;
    const resolved = doi ? works.has(doi) : pmid ? pmidWorks.has(pmid) : false;
    const work = doi ? works.get(doi) : pmid ? pmidWorks.get(pmid) : undefined;
    if (work) {
      if (pmid && work.doi) query.doi = work.doi;
      query.issns = work.issns;
      if (work.journalTitle) query.journalTitle = work.journalTitle;
      if (work.publisher) query.publisher = work.publisher;
    }
    const verdict = evaluate(index, query, { isSourceEnabled, articleNotices: work?.notices });
    const keep = verdict.state !== 'unknown' || ((!!doi || !!pmid) && resolved);
    return { id: item.id, verdict: keep ? verdict : null };
  });
}

export async function matchCitationTexts(ctx: BackgroundContext, items: CitationTextItem[]): Promise<CitationResult[]> {
  const [index, isSourceEnabled, settings] = await Promise.all([ctx.getIndex(), ctx.isSourceEnabled(), ctx.getSettings()]);
  const matches = new Map<string, Awaited<ReturnType<typeof ctx.lookup.match>>[number]>();
  if (!settings.offline) {
    for (const part of chunks(items, MATCH_CHUNK)) {
      try {
        const res = await ctx.lookup.match(part.map((i) => i.text));
        part.forEach((it, k) => {
          const m = res[k];
          if (m) matches.set(it.id, m);
        });
      } catch {
        // fall back to journal-name matching
      }
    }
  }
  return items.map((item) => {
    const m = matches.get(item.id);
    if (m) {
      const w = m.work;
      const query: PublicationQuery = { doi: m.doi, issns: w.issns };
      if (w.journalTitle) query.journalTitle = w.journalTitle;
      if (w.publisher) query.publisher = w.publisher;
      const v = evaluate(index, query, { isSourceEnabled, articleNotices: w.notices, matchedByText: true });
      if (v.state !== 'unknown') return { id: item.id, verdict: v };
    }
    let found: Verdict | null = null;
    for (const name of journalNameCandidates(item.text, item.emphasized)) {
      if (findJournalsByTitle(index, name).length === 0) continue;
      const v = evaluate(index, { journalTitle: name }, { isSourceEnabled, matchedByText: true });
      if (v.state !== 'unknown') {
        found = v;
        break;
      }
    }
    return { id: item.id, verdict: found };
  });
}
