import { normalizePublisher, stripStopWords, titleKeys, urlKey } from './normalize.ts';
import type { ArticleNotice, JournalIndex, LoadedIndex } from './types.ts';

export function emptyIndex(): JournalIndex {
  return { format: 1, builtAt: new Date(0).toISOString(), sources: [], journals: [], publishers: [], hijacked: [], notices: [] };
}

function add<K>(map: Map<K, number[]>, key: K, pos: number): void {
  const list = map.get(key);
  if (!list) map.set(key, [pos]);
  else if (list[list.length - 1] !== pos) list.push(pos);
}

function indexKeys(title: string): string[] {
  const keys = titleKeys(title);
  const last = keys[keys.length - 1];
  if (last) {
    const stripped = stripStopWords(last);
    if (stripped && stripped !== last) keys.push(stripped);
  }
  return keys;
}

export function loadIndex(raw: JournalIndex): LoadedIndex {
  const sourcesById = new Map(raw.sources.map((s) => [s.id, s]));
  const byIssn = new Map<string, number[]>();
  const byTitle = new Map<string, number[]>();
  const byUrlKey = new Map<string, number[]>();
  const publishersByName = new Map<string, number[]>();
  const publishersByUrlKey = new Map<string, number[]>();
  const hijackedByUrlKey = new Map<string, number[]>();
  const noticesByDoi = new Map<string, ArticleNotice[]>();

  const journals = raw.journals;
  for (let i = 0; i < journals.length; i++) {
    const j = journals[i]!;
    for (const issn of j.issns) add(byIssn, issn, i);
    for (const k of indexKeys(j.title)) add(byTitle, k, i);
    if (j.altTitles) for (const t of j.altTitles) for (const k of indexKeys(t)) add(byTitle, k, i);
    for (const u of j.urls) {
      const k = urlKey(u);
      if (k) add(byUrlKey, k, i);
    }
  }
  const publishers = raw.publishers;
  for (let i = 0; i < publishers.length; i++) {
    const p = publishers[i]!;
    const n = normalizePublisher(p.name);
    if (n) add(publishersByName, n, i);
    if (p.altNames) for (const a of p.altNames) {
      const k = normalizePublisher(a);
      if (k) add(publishersByName, k, i);
    }
    for (const u of p.urls) {
      const k = urlKey(u);
      if (k) add(publishersByUrlKey, k, i);
    }
  }
  for (let i = 0; i < raw.hijacked.length; i++) {
    const k = urlKey(raw.hijacked[i]!.url);
    if (k) add(hijackedByUrlKey, k, i);
  }
  for (const set of raw.notices) {
    const sourceName = sourcesById.get(set.source)?.name ?? set.source;
    const shared = new Map<string, ArticleNotice>();
    for (const [doi, kind, date] of set.rows) {
      const key = doi.toLowerCase();
      const sk = kind + date;
      let notice = shared.get(sk);
      if (!notice) {
        notice = { kind, date, sourceId: set.source, sourceName };
        shared.set(sk, notice);
      }
      const list = noticesByDoi.get(key);
      if (list) list.push(notice);
      else noticesByDoi.set(key, [notice]);
    }
  }
  return { raw, sourcesById, byIssn, byTitle, byUrlKey, publishersByName, publishersByUrlKey, hijackedByUrlKey, noticesByDoi };
}

export function findJournalsByTitle(index: LoadedIndex, name: string): number[] {
  const out: number[] = [];
  const keys = titleKeys(name);
  if (keys.length === 2) keys.push(stripStopWords(keys[1]!));
  for (const k of keys) {
    const hits = index.byTitle.get(k);
    if (hits) for (const h of hits) if (!out.includes(h)) out.push(h);
  }
  return out;
}

const strArr = (v: unknown): boolean => Array.isArray(v) && v.every((x) => typeof x === 'string');

export function isValidIndex(raw: unknown): raw is JournalIndex {
  const r = raw as Partial<JournalIndex> | null;
  if (!r || r.format !== 1 || typeof r.builtAt !== 'string') return false;
  if (![r.sources, r.journals, r.publishers, r.hijacked, r.notices].every(Array.isArray)) return false;
  const kinds = new Set(['whitelist', 'blacklist', 'hijacked', 'notices']);
  if (!r.sources!.every((s) => s && typeof s.id === 'string' && typeof s.name === 'string' && kinds.has(s.kind) && typeof s.dateLabel === 'string')) return false;
  const pubs = r.publishers!.length;
  if (!r.journals!.every((j) => j && typeof j.title === 'string' && strArr(j.issns) && strArr(j.urls) && strArr(j.sources) && (j.publisher === undefined || (Number.isInteger(j.publisher) && j.publisher >= 0 && j.publisher < pubs)))) return false;
  if (!r.publishers!.every((p) => p && typeof p.name === 'string' && strArr(p.urls) && strArr(p.sources))) return false;
  if (!r.hijacked!.every((h) => h && typeof h.url === 'string' && typeof h.title === 'string' && typeof h.source === 'string')) return false;
  return r.notices!.every((n) => n && typeof n.source === 'string' && Array.isArray(n.rows) && n.rows.every((row) => Array.isArray(row) && typeof row[0] === 'string' && typeof row[1] === 'string'));
}
