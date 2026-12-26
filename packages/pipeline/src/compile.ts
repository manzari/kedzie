import {
  normalizePublisher,
  normalizeTitle,
  urlKey,
  type IndexHijacked,
  type IndexJournal,
  type IndexNoticeSet,
  type IndexPublisher,
  type JournalIndex,
  type SourceMeta,
} from '@kedzie/core';
import type { SourceData } from './types.ts';

interface JRec {
  titles: string[];
  titleSet: Set<string>;
  issns: string[];
  urls: Set<string>;
  publisher?: number;
  sources: Set<string>;
  dead?: boolean;
}

interface PRec {
  name: string;
  altNames: string[];
  urls: Set<string>;
  sources: Set<string>;
}

export function entryCount(d: SourceData): number {
  return d.journals.length + d.publishers.length + d.hijacked.length + d.notices.length;
}

export function compile(all: SourceData[], builtAt: string): JournalIndex {
  const pubs: PRec[] = [];
  const pubByKey = new Map<string, number>();
  const pubIndex = (name: string, urls: string[] | undefined, source?: string, alt?: string[]): number | undefined => {
    const key = normalizePublisher(name);
    if (!key) return undefined;
    let i = pubByKey.get(key);
    if (i === undefined) {
      i = pubs.length;
      pubs.push({ name: name.trim(), altNames: [], urls: new Set(), sources: new Set() });
      pubByKey.set(key, i);
    }
    const p = pubs[i]!;
    for (const n of [name, ...(alt ?? [])]) if (n.trim() !== p.name && !p.altNames.includes(n.trim())) p.altNames.push(n.trim());
    for (const u of urls ?? []) {
      const k = urlKey(u);
      if (k) p.urls.add(k);
    }
    if (source) p.sources.add(source);
    return i;
  };

  const js: JRec[] = [];
  const byIssn = new Map<string, number>();
  const byNoIssn = new Map<string, number>();

  const mergeInto = (a: JRec, b: JRec) => {
    for (const t of b.titles) addTitle(a, t);
    for (const i of b.issns) if (!a.issns.includes(i)) a.issns.push(i);
    for (const u of b.urls) a.urls.add(u);
    for (const s of b.sources) a.sources.add(s);
    a.publisher ??= b.publisher;
  };
  const addTitle = (r: JRec, t: string) => {
    const k = normalizeTitle(t);
    if (!k || r.titleSet.has(k)) return;
    r.titleSet.add(k);
    r.titles.push(t.trim());
  };

  for (const d of all) {
    const sid = d.meta.id;
    for (const p of d.publishers) pubIndex(p.name, p.urls, sid, p.altNames);
    for (const j of d.journals) {
      const rec: JRec = { titles: [], titleSet: new Set(), issns: [...new Set(j.issns)], urls: new Set(), sources: new Set([sid]) };
      for (const t of [j.title, ...(j.altTitles ?? [])]) addTitle(rec, t);
      if (rec.titles.length === 0) continue;
      for (const u of j.urls ?? []) {
        const k = urlKey(u);
        if (k) rec.urls.add(k);
      }
      if (j.publisher) rec.publisher = pubIndex(j.publisher, undefined);
      let target: number | undefined;
      if (rec.issns.length) {
        for (const i of rec.issns) {
          const o = byIssn.get(i);
          if (o === undefined || o === target) continue;
          if (target === undefined) target = o;
          else {
            const dead = js[o]!;
            mergeInto(js[target]!, dead);
            dead.dead = true;
            for (const [k, v] of byIssn) if (v === o) byIssn.set(k, target);
          }
        }
      } else {
        target = byNoIssn.get(`${sid}|${normalizeTitle(j.title)}`);
      }
      if (target === undefined) {
        target = js.length;
        js.push(rec);
        if (!rec.issns.length) byNoIssn.set(`${sid}|${normalizeTitle(j.title)}`, target);
      } else {
        mergeInto(js[target]!, rec);
      }
      for (const i of js[target]!.issns) byIssn.set(i, target);
    }
  }

  const remap = new Map<number, number>();
  const journals: IndexJournal[] = [];
  js.forEach((r, i) => {
    if (r.dead) return;
    remap.set(i, journals.length);
    const [title, ...alt] = r.titles;
    const j: IndexJournal = { title: title!, issns: r.issns, urls: [...r.urls], sources: [...r.sources] };
    if (alt.length) j.altTitles = alt;
    if (r.publisher !== undefined) j.publisher = r.publisher;
    journals.push(j);
  });

  const publishers: IndexPublisher[] = pubs.map((p) => {
    const o: IndexPublisher = { name: p.name, urls: [...p.urls], sources: [...p.sources] };
    if (p.altNames.length) o.altNames = p.altNames;
    return o;
  });

  const hijacked: IndexHijacked[] = [];
  const notices: IndexNoticeSet[] = [];
  for (const d of all) {
    hijacked.push(...d.hijacked);
    if (d.meta.kind === 'notices') notices.push({ source: d.meta.id, rows: d.notices });
  }

  const sources: SourceMeta[] = all.map((d) => ({ ...d.meta, entryCount: entryCount(d) }));
  return { format: 1, builtAt, sources, journals, publishers, hijacked, notices };
}
