import { findJournalsByTitle } from './index-loader.ts';
import { normalizeDoi, normalizeIssn, normalizePublisher, urlKeyCandidates } from './normalize.ts';
import type {
  ArticleNotice,
  Evidence,
  EvaluateOptions,
  LoadedIndex,
  MatchedBy,
  PublicationQuery,
  SourceMeta,
  Verdict,
} from './types.ts';

const UNKNOWN_SUMMARY = 'Not on any enabled list. Free whitelists miss many good subscription journals.';

function sourceInfo(index: LoadedIndex, id: string, fallbackName?: string) {
  const m: SourceMeta | undefined = index.sourcesById.get(id);
  return { meta: m, name: m?.name ?? fallbackName ?? id, date: m?.date ?? '', dateLabel: m?.dateLabel ?? '' };
}

function listText(kind: string, name: string, dateLabel: string, subject: string, publisher: boolean): string {
  const prefix = publisher ? `Publisher ${subject} listed ` : 'Listed ';
  if (kind === 'whitelist') return `${prefix}in ${name}, data from ${dateLabel}`;
  return `${prefix}on ${name}, ${dateLabel}`;
}

function noticeLabel(n: ArticleNotice): string {
  const when = n.date ? `, ${n.date}` : '';
  const name = n.kind === 'expression-of-concern' ? 'Expression of concern' : n.kind === 'correction' ? 'Correction' : '';
  return `${name}${when} (${n.sourceName})`;
}

export function evaluate(index: LoadedIndex, query: PublicationQuery, options: EvaluateOptions): Verdict {
  const on = options.isSourceEnabled;
  const evidence: Evidence[] = [];
  const notes: string[] = [];
  const urlCands = query.url ? urlKeyCandidates(query.url) : [];

  const seenSite = new Set<number>();
  for (const key of urlCands) {
    for (const pos of index.hijackedByUrlKey.get(key) ?? []) {
      const h = index.raw.hijacked[pos];
      if (!h || seenSite.has(pos) || !on(h.source)) continue;
      seenSite.add(pos);
      const s = sourceInfo(index, h.source);
      evidence.push({
        sourceId: h.source,
        sourceName: s.name,
        kind: 'hijacked',
        level: 'site',
        matchedBy: 'url',
        date: s.date,
        dateLabel: s.dateLabel,
        subject: h.title,
        text: `Domain listed on ${s.name} as a possible clone of ${h.title}, ${s.dateLabel}`,
      });
    }
  }
  const siteCount = evidence.length;

  const doi = query.doi ? normalizeDoi(query.doi) : null;
  const all = [...(doi ? index.noticesByDoi.get(doi) ?? [] : []), ...(options.articleNotices ?? [])];
  const notices: ArticleNotice[] = [];
  const seenNotice = new Set<string>();
  for (const n of all) {
    const k = `${n.kind}|${n.sourceId}|${n.date ?? ''}`;
    if (seenNotice.has(k) || !on(n.sourceId)) continue;
    seenNotice.add(k);
    notices.push(n);
  }
  const maxDate = (ns: ArticleNotice[]) => ns.reduce((m, n) => (n.date && n.date > m ? n.date : m), '');
  const allRetractions = notices.filter((n) => n.kind === 'retraction');
  const reinstated = notices.filter((n) => n.kind === 'reinstatement' && n.date);
  const isRetracted = allRetractions.length > 0 && (reinstated.length === 0 || maxDate(allRetractions) > maxDate(reinstated));
  const latestPerSource = new Map<string, ArticleNotice>();
  for (const r of allRetractions) {
    const cur = latestPerSource.get(r.sourceId);
    if (!cur || (r.date ?? '') > (cur.date ?? '')) latestPerSource.set(r.sourceId, r);
  }
  const retractions = isRetracted ? [...latestPerSource.values()] : [];
  for (const r of retractions) {
    const s = sourceInfo(index, r.sourceId, r.sourceName);
    evidence.push({
      sourceId: r.sourceId,
      sourceName: r.sourceName || s.name,
      kind: 'notices',
      level: 'article',
      matchedBy: 'doi',
      date: r.date ?? s.date,
      dateLabel: r.date ?? s.dateLabel,
      text: r.date ? `Retracted on ${r.date} (${r.sourceName})` : `Retracted (${r.sourceName})`,
    });
  }
  for (const n of notices) {
    if (n.kind === 'expression-of-concern' || n.kind === 'correction') notes.push(noticeLabel(n));
  }

  const queryIssns = (query.issns ?? []).map((i) => normalizeIssn(i)).filter((i): i is string => !!i);
  const matched = new Map<number, MatchedBy>();
  for (const issn of queryIssns) for (const pos of index.byIssn.get(issn) ?? []) if (!matched.has(pos)) matched.set(pos, 'issn');
  const issnFound = matched.size > 0;
  if (!issnFound) {
    const host = urlCands[0]?.split('/')[0];
    for (const key of urlCands) {
      if (key !== host && !key.startsWith(`${host}/`)) break;
      const hits = index.byUrlKey.get(key);
      if (hits && hits.length === 1) {
        matched.set(hits[0]!, 'url');
        break;
      }
    }
  }
  if (!issnFound && query.journalTitle) {
    for (const pos of findJournalsByTitle(index, query.journalTitle)) {
      const j = index.raw.journals[pos]!;
      if (queryIssns.length > 0 && !j.issns.some((i) => queryIssns.includes(i))) {
        if (j.issns.length === 0) {
          for (const sid of j.sources) {
            const s = sourceInfo(index, sid);
            if (s.meta?.kind === 'blacklist' && on(sid)) {
              notes.push(`A journal with the same title is listed on ${s.name}, ${s.dateLabel}. The ISSN on this page does not appear there.`);
            }
          }
        }
        continue;
      }
      if (!matched.has(pos)) matched.set(pos, 'title');
    }
  }
  const rank: Record<MatchedBy, number> = { issn: 0, url: 1, title: 2, publisher: 3, doi: 4 };
  const matchedList = [...matched.entries()].sort((a, b) => rank[a[1]] - rank[b[1]]);

  const pubMatched = new Map<number, MatchedBy>();
  const qp = query.publisher ? normalizePublisher(query.publisher) : '';
  if (qp) for (const pos of index.publishersByName.get(qp) ?? []) pubMatched.set(pos, 'publisher');
  for (const [pos] of matchedList) {
    const pi = index.raw.journals[pos]!.publisher;
    if (pi !== undefined && index.raw.publishers[pi] && !pubMatched.has(pi)) pubMatched.set(pi, 'publisher');
  }
  for (const key of urlCands) {
    for (const pos of index.publishersByUrlKey.get(key) ?? []) if (!pubMatched.has(pos)) pubMatched.set(pos, 'url');
  }

  const push = (e: Evidence) => {
    if (!evidence.some((x) => x.sourceId === e.sourceId && x.level === e.level && x.kind === e.kind && x.text === e.text)) evidence.push(e);
  };
  for (const [pos, by] of matchedList) {
    const j = index.raw.journals[pos]!;
    for (const sid of j.sources) {
      const s = sourceInfo(index, sid);
      if (!s.meta || !on(sid)) continue;
      push({
        sourceId: sid,
        sourceName: s.name,
        kind: s.meta.kind,
        level: 'journal',
        matchedBy: by,
        date: s.date,
        dateLabel: s.dateLabel,
        subject: j.title,
        text: listText(s.meta.kind, s.name, s.dateLabel, j.title, false),
      });
    }
  }
  for (const [pos, by] of pubMatched) {
    const p = index.raw.publishers[pos]!;
    for (const sid of p.sources) {
      const s = sourceInfo(index, sid);
      if (!s.meta || !on(sid)) continue;
      push({
        sourceId: sid,
        sourceName: s.name,
        kind: s.meta.kind,
        level: 'publisher',
        matchedBy: by,
        date: s.date,
        dateLabel: s.dateLabel,
        subject: p.name,
        text: listText(s.meta.kind, s.name, s.dateLabel, p.name, true),
      });
    }
  }

  const levelRank = { site: 0, article: 1, journal: 2, publisher: 3 } as const;
  const kindRank = (k: string) => (k === 'blacklist' ? 0 : k === 'whitelist' ? 1 : 2);
  const sorted = evidence
    .map((e, i) => ({ e, i }))
    .sort((a, b) => levelRank[a.e.level] - levelRank[b.e.level] || kindRank(a.e.kind) - kindRank(b.e.kind) || a.i - b.i)
    .map((x) => x.e);

  const listLevel = (e: Evidence) => e.level === 'journal' || e.level === 'publisher';
  const black = sorted.filter((e) => listLevel(e) && e.kind === 'blacklist');
  const white = sorted.filter((e) => listLevel(e) && e.kind === 'whitelist');
  const sites = sorted.filter((e) => e.level === 'site');
  const retracted = sorted.filter((e) => e.level === 'article');

  let v: Pick<Verdict, 'state' | 'reason' | 'colour' | 'icon' | 'label' | 'summary' | 'publisherLevel'>;
  if (siteCount > 0) {
    v = { state: 'flagged', reason: 'hijacked', colour: 'red', icon: 'cross', label: 'Flagged: possible clone site', summary: `${sites.map((e) => e.text).join('; ')}.`, publisherLevel: false };
  } else if (retracted.length > 0) {
    v = { state: 'flagged', reason: 'retracted', colour: 'red', icon: 'cross', label: 'Flagged: retracted', summary: `${retracted.map((e) => e.text).join('; ')}.`, publisherLevel: false };
  } else if (black.length > 0 && white.length > 0) {
    const decisive = [...black, ...white];
    v = { state: 'disputed', reason: 'disputed', colour: 'amber', icon: 'warning', label: 'Disputed', summary: `${decisive.map((e) => e.text).join('; ')}.`, publisherLevel: decisive.every((e) => e.level === 'publisher') };
  } else if (black.length > 0) {
    const pl = !black.some((e) => e.level === 'journal');
    v = { state: 'flagged', reason: 'blacklisted', colour: 'red', icon: 'cross', label: pl ? 'Flagged (publisher-level)' : 'Flagged', summary: `${black.map((e) => e.text).join('; ')}.`, publisherLevel: pl };
  } else if (white.length > 0) {
    const names = [...new Set(white.map((e) => e.sourceName))];
    v = { state: 'listed', reason: 'whitelisted', colour: 'green', icon: 'check', label: `Listed in ${names.join(' and ')}`, summary: `${white.map((e) => e.text).join('; ')}.`, publisherLevel: !white.some((e) => e.level === 'journal') };
  } else {
    v = { state: 'unknown', reason: 'none', colour: 'grey', icon: 'question', label: 'Unknown', summary: UNKNOWN_SUMMARY, publisherLevel: false };
  }

  if (v.publisherLevel) notes.push('Matched by publisher only');
  if (options.matchedByText) notes.push('Matched by text');

  const out: Verdict = { ...v, matchedByText: !!options.matchedByText, evidence: sorted, notes };
  const best = matchedList[0];
  if (best) {
    const j = index.raw.journals[best[0]]!;
    const pub = j.publisher !== undefined ? index.raw.publishers[j.publisher]?.name : undefined;
    out.journal = { title: j.title, issns: [...j.issns], ...(pub ? { publisher: pub } : {}) };
  }
  return out;
}
