import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadIndex } from '@kedzie/core';
import type { JournalIndex, LoadedIndex, ResolvedWork } from '@kedzie/core';
import type { BackgroundContext } from '../../src/shared/context.ts';
import type { Settings } from '../../src/shared/messages.ts';

export function loadFixture(name: string): void {
  const html = readFileSync(join(process.cwd(), 'test/citations/fixtures', name), 'utf8');
  document.documentElement.innerHTML = html.replace(/^<!doctype html>/i, '').replace(/<\/?html[^>]*>/gi, '');
}

function issn(base: string): string {
  const d = base.split('').map(Number);
  const sum = d.reduce((s, x, i) => s + x * (8 - i), 0);
  const c = (11 - (sum % 11)) % 11;
  return `${base.slice(0, 4)}-${base.slice(4)}${c === 10 ? 'X' : c}`;
}

export const ISSN_EXAMPLES = issn('1234567');
export const ISSN_FIXTURE = issn('2345678');
export const ISSN_FLAGGING = issn('3456789');

export function testIndex(): LoadedIndex {
  const raw: JournalIndex = {
    format: 1,
    builtAt: '2026-11-01T00:00:00Z',
    sources: [
      { id: 'doaj', name: 'DOAJ', kind: 'whitelist', level: 'journal', date: '2026-11-03', dateLabel: '3 Nov 2026', url: 'https://doaj.org', licence: 'CC0', redistributable: true, defaultEnabled: true, entryCount: 2 },
      { id: 'testlist', name: 'Test blacklist', kind: 'blacklist', level: 'journal', date: '2017-01-01', dateLabel: '2017 snapshot', url: 'https://lists.example', licence: 'test', redistributable: true, defaultEnabled: true, entryCount: 1 },
    ],
    journals: [
      { title: 'Journal of Test Examples', issns: [ISSN_EXAMPLES], urls: ['jte.example'], sources: ['doaj'] },
      { title: 'Fixture Review', issns: [ISSN_FIXTURE], urls: [], sources: ['doaj'] },
      { title: 'Journal of Test Flagging', issns: [ISSN_FLAGGING], urls: ['journal-of-test-flagging.example'], sources: ['testlist'] },
    ],
    publishers: [],
    hijacked: [],
    notices: [],
  };
  return loadIndex(raw);
}

export const WORKS: Record<string, ResolvedWork> = {
  '10.1234/jte.2019.001': { doi: '10.1234/jte.2019.001', journalTitle: 'Journal of Test Examples', issns: [ISSN_EXAMPLES], years: [2019], authorsFamily: ['alpha'], notices: [], provider: 'crossref' },
  '10.5555/fr.2020.77': { doi: '10.5555/fr.2020.77', journalTitle: 'Fixture Review', issns: [ISSN_FIXTURE], years: [2020], authorsFamily: ['gamma'], notices: [], provider: 'crossref' },
  '10.4444/fr.2021.12': { doi: '10.4444/fr.2021.12', journalTitle: 'Journal of Test Flagging', issns: [ISSN_FLAGGING], years: [2021], authorsFamily: ['alpha'], notices: [], provider: 'crossref' },
};

export const PMID_WORKS: Record<string, ResolvedWork> = {
  '7001': { doi: '', pmid: '7001', journalTitle: 'Journal of Test Flagging', issns: [ISSN_FLAGGING], years: [2021], authorsFamily: ['alpha'], notices: [], provider: 'pubmed' },
  '7002': { doi: '10.1234/jte.2019.001', pmid: '7002', journalTitle: 'Journal of Test Examples', issns: [ISSN_EXAMPLES], years: [2019], authorsFamily: ['alpha'], notices: [], provider: 'pubmed' },
};

export const DEFAULT_SETTINGS: Settings = { enabledSources: [], disabledSources: [], offline: false, scanMode: 'auto', freeText: true };

export function fakeCtx(over: Partial<Settings> = {}, calls: { resolve: string[][]; match: string[][]; pmids: string[][] } = { resolve: [], match: [], pmids: [] }): BackgroundContext & { calls: typeof calls } {
  const index = testIndex();
  const settings = { ...DEFAULT_SETTINGS, ...over };
  return {
    calls,
    getIndex: async () => index,
    getSettings: async () => settings,
    isSourceEnabled: async () => () => true,
    lookup: {
      resolve: async (dois) => {
        calls.resolve.push(dois);
        return Object.fromEntries(dois.map((d) => [d, WORKS[d] ?? null]));
      },
      resolvePmids: async (pmids) => {
        calls.pmids.push(pmids);
        return Object.fromEntries(pmids.map((p) => [p, PMID_WORKS[p] ?? null]));
      },
      match: async (cits) => {
        calls.match.push(cits);
        return cits.map((c) => (c.includes('Matched Title') ? { doi: '10.4444/fr.2021.12', score: 0.9, work: WORKS['10.4444/fr.2021.12']! } : null));
      },
    },
  };
}
