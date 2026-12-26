import { describe, expect, it } from 'vitest';
import { emptyIndex, findJournalsByTitle, loadIndex, makeSourceFilter } from '../src/index.ts';
import type { IndexJournal, IndexNoticeRow, JournalIndex } from '../src/index.ts';
import { SOURCES, build } from './helpers.ts';

declare const performance: { now(): number };
declare const console: { log(...a: unknown[]): void };

describe('loadIndex', () => {
  const idx = build({
    publishers: [{ name: 'Example Press Ltd', altNames: ['EP Group'], urls: ['https://www.ep.example/'], sources: ['doaj'] }],
    journals: [
      { title: 'Journal of Tests', altTitles: ['J. Test.'], issns: ['1932-6203'], urls: ['https://jot.example/'], publisher: 0, sources: ['doaj'] },
    ],
    hijacked: [{ url: 'https://clone.example/j', title: 'Journal of Tests', source: 'hijacked' }],
    notices: [{ source: 'retraction-watch', rows: [['10.1000/ABC', 'retraction', '2021-03-04']] }],
  });
  it('fills all maps', () => {
    expect(idx.byIssn.get('1932-6203')).toEqual([0]);
    expect(idx.byTitle.get('journal of tests')).toEqual([0]);
    expect(idx.byTitle.get('journal test')).toEqual([0]);
    expect(idx.byUrlKey.get('jot.example')).toEqual([0]);
    expect(idx.publishersByName.get('example press')).toEqual([0]);
    expect(idx.publishersByName.get('ep group')).toEqual([0]);
    expect(idx.publishersByUrlKey.get('ep.example')).toEqual([0]);
    expect(idx.hijackedByUrlKey.get('clone.example/j')).toEqual([0]);
    expect(idx.noticesByDoi.get('10.1000/abc')?.[0]).toMatchObject({ kind: 'retraction', sourceName: 'Retraction Watch', sourceId: 'retraction-watch' });
  });
  it('finds by title exactly, never fuzzy', () => {
    expect(findJournalsByTitle(idx, 'The Journal of Tests')).toEqual([0]);
    expect(findJournalsByTitle(idx, 'J Test')).toEqual([0]);
    expect(findJournalsByTitle(idx, 'Journal of Test')).toEqual([]);
  });
  it('loads an empty index', () => {
    expect(loadIndex(emptyIndex()).byIssn.size).toBe(0);
  });

  it('loads 60k journals and 80k notices quickly', () => {
    const journals: IndexJournal[] = [];
    for (let i = 0; i < 60000; i++) {
      const a = String(1000 + (i % 9000)).padStart(4, '0');
      journals.push({
        title: `International Journal of Invented Studies ${i}`,
        altTitles: [`Int. J. Invent. Stud. ${i}`],
        issns: [`${a}-${String(i % 1000).padStart(3, '0')}X`, `${a}-${String((i + 7) % 1000).padStart(3, '0')}1`],
        urls: [`https://www.pub${i % 500}.example/journals/j${i}/`],
        publisher: i % 800,
        sources: ['doaj', 'medline'],
      });
    }
    const rows: IndexNoticeRow[] = [];
    for (let i = 0; i < 80000; i++) rows.push([`10.${1000 + (i % 9000)}/test.${i}`, 'retraction', '2020-01-01']);
    const raw: JournalIndex = {
      format: 1, builtAt: '2026-11-03T00:00:00Z', sources: SOURCES, journals,
      publishers: Array.from({ length: 800 }, (_, i) => ({ name: `Invented Publisher ${i} Ltd`, urls: [`https://pub${i}.example`], sources: ['doaj'] })),
      hijacked: [], notices: [{ source: 'retraction-watch', rows }],
    };
    const runs: number[] = [];
    let loaded = loadIndex(emptyIndex());
    for (let r = 0; r < 3; r++) {
      const t0 = performance.now();
      loaded = loadIndex(raw);
      runs.push(performance.now() - t0);
    }
    const ms = Math.min(...runs);
    console.log(`loadIndex(60k journals, 80k notices) ms per run: ${runs.map((x) => x.toFixed(0)).join(', ')}`);
    expect(loaded.noticesByDoi.size).toBe(80000);
    expect(ms).toBeLessThan(1500);
  }, 60000);
});

describe('makeSourceFilter', () => {
  const f = (enabled: string[], disabled: string[]) => makeSourceFilter(SOURCES, { enabled, disabled });
  it('follows defaults', () => {
    const on = f([], []);
    expect(on('doaj')).toBe(true);
    expect(on('bealls')).toBe(false);
    expect(on('hijacked')).toBe(false);
  });
  it('toggles override defaults', () => {
    expect(f(['bealls'], [])('bealls')).toBe(true);
    expect(f([], ['doaj'])('doaj')).toBe(false);
  });
  it('enabled wins over disabled', () => {
    expect(f(['doaj'], ['doaj'])('doaj')).toBe(true);
  });
  it('unknown ids are enabled unless disabled', () => {
    expect(f([], [])('crossref')).toBe(true);
    expect(f([], ['crossref'])('crossref')).toBe(false);
  });
});

describe('isValidIndex', () => {
  it('accepts a well-formed index and rejects broken shapes', async () => {
    const { isValidIndex, emptyIndex } = await import('../src/index-loader.ts');
    const ok = { ...emptyIndex(), sources: [{ id: 'doaj', name: 'DOAJ', kind: 'whitelist', level: 'journal', date: '2026-01-01', dateLabel: '1 Jan 2026', url: '', licence: 'CC0', redistributable: true, defaultEnabled: true, entryCount: 1 }], journals: [{ title: 'T', issns: ['1932-6203'], urls: [], sources: ['doaj'] }] };
    expect(isValidIndex(ok)).toBe(true);
    expect(isValidIndex({ ...ok, format: 2 })).toBe(false);
    expect(isValidIndex({ ...ok, journals: [{ title: 'T', issns: '1932-6203', urls: [], sources: [] }] })).toBe(false);
    expect(isValidIndex({ ...ok, journals: [{ title: 'T', issns: [], urls: [], sources: [], publisher: 3 }] })).toBe(false);
    expect(isValidIndex({ ...ok, notices: [{ source: 'x', rows: [[1, 'retraction', '']] }] })).toBe(false);
    expect(isValidIndex(null)).toBe(false);
  });
});
