import { loadIndex } from '../src/index.ts';
import type { IndexHijacked, IndexJournal, IndexNoticeSet, IndexPublisher, JournalIndex, SourceMeta } from '../src/index.ts';

export function src(id: string, name: string, kind: SourceMeta['kind'], over: Partial<SourceMeta> = {}): SourceMeta {
  return {
    id, name, kind, level: 'journal', date: '2026-11-03', dateLabel: '3 Nov 2026', url: 'https://example.test',
    licence: 'test', redistributable: true, defaultEnabled: true, entryCount: 0, ...over,
  };
}

export const SOURCES: SourceMeta[] = [
  src('doaj', 'DOAJ', 'whitelist'),
  src('medline', 'MEDLINE', 'whitelist'),
  src('retraction-watch', 'Retraction Watch', 'notices', { level: 'article' }),
  src('hijacked', 'Hijacked Journal Checker', 'hijacked', { level: 'site', defaultEnabled: false }),
  src('bealls', "Beall's archive", 'blacklist', { level: 'mixed', dateLabel: '2017 snapshot', date: '2017-01-01', defaultEnabled: false }),
  src('kscien', 'Kscien list', 'blacklist', { level: 'mixed', dateLabel: '2024 snapshot', date: '2024-01-01', defaultEnabled: false }),
];

export function build(parts: Partial<JournalIndex> & { journals?: IndexJournal[]; publishers?: IndexPublisher[]; hijacked?: IndexHijacked[]; notices?: IndexNoticeSet[] }) {
  return loadIndex({
    format: 1, builtAt: '2026-11-03T00:00:00Z', sources: SOURCES, journals: [], publishers: [], hijacked: [], notices: [], ...parts,
  });
}

export const all = () => true;
