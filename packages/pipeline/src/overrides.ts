import { readFile } from 'node:fs/promises';
import { normalizeDoi, normalizeIssn, normalizePublisher, normalizeTitle, urlKey } from '@kedzie/core';
import type { RawJournal, RawPublisher, SourceData } from './types.ts';

export type OverrideTarget = 'journal' | 'publisher' | 'hijacked' | 'notice';

export interface OverrideMatch {
  issn?: string;
  title?: string;
  name?: string;
  url?: string;
  doi?: string;
}

export interface Override {
  id: string;
  date: string;
  source: string;
  target: OverrideTarget;
  action: 'remove';
  match: OverrideMatch;
  reason: string;
  reference?: string;
}

export interface OverrideFile {
  format: 1;
  overrides: Override[];
}

export interface OverrideReport {
  applied: { id: string; removed: number }[];
  unmatched: string[];
}

const ALLOWED: Record<OverrideTarget, (keyof OverrideMatch)[]> = {
  journal: ['issn', 'title', 'url'],
  publisher: ['name', 'url'],
  hijacked: ['url'],
  notice: ['doi'],
};

export function validateOverrides(data: unknown): OverrideFile {
  const f = data as Partial<OverrideFile> | null;
  if (!f || f.format !== 1 || !Array.isArray(f.overrides)) throw new Error('overrides: expected { format: 1, overrides: [] }');
  const ids = new Set<string>();
  for (const [i, o] of f.overrides.entries()) {
    const where = `overrides[${i}]${o && typeof o.id === 'string' ? ` (${o.id})` : ''}`;
    if (!o || typeof o.id !== 'string' || !o.id.trim()) throw new Error(`${where}: id is required`);
    if (ids.has(o.id)) throw new Error(`${where}: duplicate id`);
    ids.add(o.id);
    if (typeof o.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.date)) throw new Error(`${where}: date must be YYYY-MM-DD`);
    if (typeof o.source !== 'string' || !o.source) throw new Error(`${where}: source is required`);
    if (!(o.target in ALLOWED)) throw new Error(`${where}: target must be one of ${Object.keys(ALLOWED).join(', ')}`);
    if (o.action !== 'remove') throw new Error(`${where}: action must be "remove"`);
    if (typeof o.reason !== 'string' || o.reason.trim().length < 10) throw new Error(`${where}: reason is required`);
    const keys = Object.keys(o.match ?? {}) as (keyof OverrideMatch)[];
    if (!keys.length) throw new Error(`${where}: match needs at least one field`);
    const bad = keys.filter((k) => !ALLOWED[o.target].includes(k) || typeof o.match[k] !== 'string' || !o.match[k]);
    if (bad.length) throw new Error(`${where}: invalid match field(s) ${bad.join(', ')} for target ${o.target}`);
  }
  return f as OverrideFile;
}

export async function loadOverrides(path: string, required: boolean): Promise<OverrideFile> {
  const text = await readFile(path, 'utf8').catch((e: NodeJS.ErrnoException) => {
    if (e.code === 'ENOENT' && !required) return '{"format":1,"overrides":[]}';
    throw new Error(`overrides file not readable: ${path}`);
  });
  return validateOverrides(JSON.parse(text));
}

const sameUrl = (a: string, b: string) => {
  const ka = urlKey(a);
  return !!ka && ka === urlKey(b);
};

const sameHost = (a: string, b: string) => {
  const ha = urlKey(a)?.split('/')[0];
  return !!ha && ha === urlKey(b)?.split('/')[0];
};

function journalMatches(j: RawJournal, m: OverrideMatch): boolean {
  if (m.issn) {
    const want = normalizeIssn(m.issn);
    if (!want || !j.issns.some((i) => normalizeIssn(i) === want)) return false;
  }
  if (m.title) {
    const want = normalizeTitle(m.title);
    if (![j.title, ...(j.altTitles ?? [])].some((t) => normalizeTitle(t) === want)) return false;
  }
  if (m.url && !(j.urls ?? []).some((u) => sameUrl(u, m.url!))) return false;
  return true;
}

function publisherMatches(p: RawPublisher, m: OverrideMatch): boolean {
  if (m.name) {
    const want = normalizePublisher(m.name);
    if (![p.name, ...(p.altNames ?? [])].some((n) => normalizePublisher(n) === want)) return false;
  }
  if (m.url && !(p.urls ?? []).some((u) => sameUrl(u, m.url!))) return false;
  return true;
}

export function applyOverrides(all: SourceData[], file: OverrideFile): OverrideReport {
  const report: OverrideReport = { applied: [], unmatched: [] };
  for (const o of file.overrides) {
    const data = all.find((d) => d.meta.id === o.source);
    let removed = 0;
    if (data) {
      const keep = <T>(list: T[], hit: (x: T) => boolean): T[] => {
        const out = list.filter((x) => !hit(x));
        removed += list.length - out.length;
        return out;
      };
      if (o.target === 'journal') data.journals = keep(data.journals, (j) => journalMatches(j, o.match));
      if (o.target === 'publisher') data.publishers = keep(data.publishers, (p) => publisherMatches(p, o.match));
      if (o.target === 'hijacked') data.hijacked = keep(data.hijacked, (h) => sameHost(h.url, o.match.url!));
      if (o.target === 'notice') {
        const doi = normalizeDoi(o.match.doi!);
        data.notices = keep(data.notices, (n) => normalizeDoi(n[0]) === doi);
      }
    }
    if (removed) report.applied.push({ id: o.id, removed });
    else report.unmatched.push(o.id);
  }
  return report;
}
