import { describe, expect, it } from 'vitest';
import { compile } from '../src/compile.ts';
import type { RawJournal, SourceData } from '../src/types.ts';

const src = (id: string, kind: 'whitelist' | 'blacklist', journals: RawJournal[], publishers: SourceData['publishers'] = []): SourceData => ({
  meta: { id, name: id, kind, level: 'mixed', date: '2026-01-01', dateLabel: 'x', url: '', licence: '', redistributable: true, defaultEnabled: true },
  journals,
  publishers,
  hijacked: [],
  notices: [],
});

describe('compile', () => {
  it('merges by shared ISSN across sources and unions titles, urls, ISSNs', () => {
    const idx = compile(
      [
        src('doaj', 'whitelist', [{ title: 'Test Journal', issns: ['0028-0836'], urls: ['https://www.a.example/tj/'] }]),
        src('medline', 'whitelist', [{ title: 'Test Journal', altTitles: ['Test J'], issns: ['0028-0836', '1476-4687'] }]),
        src('local-x', 'blacklist', [{ title: 'Other Name', issns: ['1476-4687'], urls: ['https://b.example'] }]),
      ],
      't',
    );
    expect(idx.journals).toHaveLength(1);
    expect(idx.journals[0]).toMatchObject({
      title: 'Test Journal',
      altTitles: ['Test J', 'Other Name'],
      issns: ['0028-0836', '1476-4687'],
      urls: ['a.example/tj', 'b.example'],
      sources: ['doaj', 'medline', 'local-x'],
    });
  });

  it('never merges ISSN-less records into others by title', () => {
    const idx = compile(
      [
        src('doaj', 'whitelist', [{ title: 'The Test Journal', issns: ['0028-0836'] }]),
        src('bealls', 'blacklist', [
          { title: 'Test Journal', issns: [], urls: ['https://x.example'] },
          { title: 'test journal!', issns: [], urls: ['https://y.example'] },
        ]),
        src('local-x', 'blacklist', [{ title: 'Test Journal', issns: [] }]),
      ],
      't',
    );
    expect(idx.journals.map((j) => j.sources)).toEqual([['doaj'], ['bealls'], ['local-x']]);
    expect(idx.journals[1]!.urls).toEqual(['x.example', 'y.example']);
  });

  it('bridges records when one journal links two ISSN groups', () => {
    const idx = compile(
      [
        src('doaj', 'whitelist', [
          { title: 'A', issns: ['0028-0836'] },
          { title: 'B', issns: ['1476-4687'] },
        ]),
        src('medline', 'whitelist', [{ title: 'AB', issns: ['0028-0836', '1476-4687'] }]),
      ],
      't',
    );
    expect(idx.journals).toHaveLength(1);
    expect(idx.journals[0]!.issns.sort()).toEqual(['0028-0836', '1476-4687']);
  });

  it('keeps publisher sources to whole-publisher lists only', () => {
    const idx = compile(
      [
        src('doaj', 'whitelist', [{ title: 'J', issns: ['0028-0836'], publisher: 'Example Publishing Ltd' }]),
        src('bealls', 'blacklist', [], [{ name: 'Example Publishing Limited', urls: ['https://p.example/'] }]),
      ],
      't',
    );
    expect(idx.publishers).toHaveLength(1);
    expect(idx.publishers[0]).toMatchObject({ sources: ['bealls'], urls: ['p.example'] });
    expect(idx.journals[0]!.publisher).toBe(0);
  });

  it('does not merge publishers that differ beyond their legal form', () => {
    const idx = compile(
      [
        src('doaj', 'whitelist', [{ title: 'J', issns: ['0028-0836'], publisher: 'Example Press' }]),
        src('bealls', 'blacklist', [], [{ name: 'Example Publishing Group', urls: ['https://p.example/'] }]),
      ],
      't',
    );
    expect(idx.publishers).toHaveLength(2);
    expect(idx.publishers[idx.journals[0]!.publisher!]!.sources).toEqual([]);
  });

  it('whitelist-only publishers get empty sources', () => {
    const idx = compile([src('doaj', 'whitelist', [{ title: 'J', issns: ['0028-0836'], publisher: 'Solo Press' }])], 't');
    expect(idx.publishers[0]!.sources).toEqual([]);
  });

  it('builds hijacked list, notice sets and entry counts', () => {
    const h: SourceData = { ...src('hijacked', 'blacklist', []), hijacked: [{ url: 'c.test', title: 'T', source: 'hijacked' }] };
    h.meta.kind = 'hijacked';
    const n: SourceData = { ...src('rw', 'blacklist', []), notices: [['10.1000/x', 'retraction', '2021-01-01']] };
    n.meta.kind = 'notices';
    const idx = compile([h, n], 't');
    expect(idx.hijacked).toHaveLength(1);
    expect(idx.notices).toEqual([{ source: 'rw', rows: [['10.1000/x', 'retraction', '2021-01-01']] }]);
    expect(idx.sources.map((s) => s.entryCount)).toEqual([1, 1]);
  });
});
