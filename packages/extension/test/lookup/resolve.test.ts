import { describe, expect, it } from 'vitest';
import { OfflineError } from '../../src/background/lookup.ts';
import { AllUpstreamsFailed } from '../../src/background/lookup/resolve.ts';
import { crossrefList, crossrefMessage, harness, json, mockFetch } from './helpers.ts';

const DOI = '10.1371/journal.pone.0000001';

describe('DOI lookup', () => {
  it('asks Crossref, normalises input and caches the result', async () => {
    const f = mockFetch((u) => (u.hostname === 'api.crossref.org' ? json(crossrefMessage()) : json({}, 500)));
    const c = harness(f.fn);
    const r1 = await c.resolve([`https://doi.org/${DOI.toUpperCase()}`, 'junk', DOI]);
    expect(Object.keys(r1)).toEqual([DOI]);
    expect(r1[DOI]).toMatchObject({
      journalTitle: 'PLoS ONE',
      issns: ['1932-6203'],
      publisher: 'Public Library of Science (PLoS)',
      years: [2006, 2007],
      authorsFamily: ['Smith'],
      type: 'journal-article',
      provider: 'crossref',
    });
    expect(f.calls.every((u) => u.hostname === 'api.crossref.org')).toBe(true);
    expect(f.calls[0]?.searchParams.get('mailto')).toBe('test@example.test');
    const n = f.calls.length;
    expect((await c.resolve([DOI]))[DOI]).toMatchObject({ journalTitle: 'PLoS ONE' });
    expect(f.calls.length).toBe(n);
  });

  it('sends no cookies, referrer or contact address unless configured', async () => {
    const f = mockFetch(() => json(crossrefMessage()));
    await harness(f.fn, { contactEmail: '' }).resolve([DOI]);
    expect(f.calls[0]?.searchParams.has('mailto')).toBe(false);
    expect(f.inits[0]).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
  });

  it('resolves larger requests through Crossref list batches', async () => {
    const dois = Array.from({ length: 60 }, (_, i) => `10.1000/b${i}`);
    const f = mockFetch((u) => {
      if (u.pathname !== '/works') return json({}, 500);
      const want = (u.searchParams.get('filter') ?? '').split(',').map((x) => x.slice(4));
      return json(crossrefList(want.filter((d) => d !== '10.1000/b7').map((d) => ({ DOI: d.toUpperCase() }))));
    });
    const res = await harness(f.fn).resolve(dois);
    expect(f.calls).toHaveLength(2);
    expect(f.calls[0]?.searchParams.get('rows')).toBe('50');
    expect(res['10.1000/b0']).toMatchObject({ doi: '10.1000/b0', journalTitle: 'PLoS ONE', provider: 'crossref' });
    expect(res['10.1000/b7']).toBeNull();
    expect(Object.keys(res)).toHaveLength(60);
  });

  it('omits DOIs whose lookup failed so they can be retried', async () => {
    let n = 0;
    const f = mockFetch(() => (n++ === 0 ? json(crossrefMessage()) : new Response('busy', { status: 503 })));
    const res = await harness(f.fn).resolve([DOI, '10.1000/fails']);
    expect(res[DOI]).toMatchObject({ journalTitle: 'PLoS ONE' });
    expect('10.1000/fails' in res).toBe(false);
  });

  it('retries once after a 429', async () => {
    let n = 0;
    const f = mockFetch(() => (n++ === 0 ? new Response('slow down', { status: 429, headers: { 'Retry-After': '0' } }) : json(crossrefMessage())));
    expect((await harness(f.fn).resolve([DOI]))[DOI]).toMatchObject({ journalTitle: 'PLoS ONE' });
  });

  it('returns null for unknown DOIs and caches the miss for a day', async () => {
    let t = 0;
    const f = mockFetch(() => new Response('Resource not found.', { status: 404 }));
    const c = harness(f.fn, { now: () => t });
    expect(await c.resolve(['10.9999/nope'])).toEqual({ '10.9999/nope': null });
    const n = f.calls.length;
    await c.resolve(['10.9999/nope']);
    expect(f.calls.length).toBe(n);
    t = 86_400_001;
    await c.resolve(['10.9999/nope']);
    expect(f.calls.length).toBeGreaterThan(n);
  });

  it('maps Crossref updated-by notices', async () => {
    const f = mockFetch(() =>
      json(
        crossrefMessage({
          'updated-by': [
            { DOI: '10.1/ret', type: 'retraction', updated: { 'date-parts': [[2021, 3, 4]] }, source: 'publisher' },
            { DOI: '10.1/eoc', type: 'expression_of_concern', updated: { 'date-parts': [[2020, 1]] } },
            { DOI: '10.1/cor', type: 'correction', updated: { 'date-parts': [[2019]] } },
            { DOI: '10.1/rei', type: 'reinstatement', updated: { 'date-parts': [[2022, 5, 6]] } },
            { DOI: '10.1/new', type: 'new_edition' },
          ],
        }),
      ),
    );
    const w = (await harness(f.fn).resolve([DOI]))[DOI];
    expect(w?.notices.map((n) => [n.kind, n.sourceId, n.date, n.noticeDoi])).toEqual([
      ['retraction', 'crossref', '2021-03-04', '10.1/ret'],
      ['expression-of-concern', 'crossref', '2020-01', '10.1/eoc'],
      ['correction', 'crossref', '2019', '10.1/cor'],
      ['reinstatement', 'crossref', '2022-05-06', '10.1/rei'],
    ]);
  });

  it('refreshes the notices of a cached work after a day', async () => {
    let t = 0;
    let retracted = false;
    const f = mockFetch(() =>
      json(crossrefMessage(retracted ? { 'updated-by': [{ DOI: '10.1/ret', type: 'retraction', updated: { 'date-parts': [[2021, 3, 4]] } }] } : {})),
    );
    const c = harness(f.fn, { now: () => t });
    expect((await c.resolve([DOI]))[DOI]?.notices).toEqual([]);
    retracted = true;
    expect((await c.resolve([DOI]))[DOI]?.notices).toEqual([]);
    expect(f.calls).toHaveLength(1);
    t = 86_400_001;
    expect((await c.resolve([DOI]))[DOI]?.notices).toEqual([expect.objectContaining({ kind: 'retraction', sourceId: 'crossref' })]);
    expect(f.calls).toHaveLength(2);
  });

  it('fails when every request fails, and makes none when offline or empty', async () => {
    await expect(harness(mockFetch(() => new Response('boom', { status: 503 })).fn).resolve([DOI])).rejects.toBeInstanceOf(AllUpstreamsFailed);
    const f = mockFetch(() => json(crossrefMessage()));
    await expect(harness(f.fn, { offline: true }).resolve([DOI])).rejects.toBeInstanceOf(OfflineError);
    await expect(harness(f.fn, { offline: true }).match(['x'])).rejects.toBeInstanceOf(OfflineError);
    expect(await harness(f.fn).resolve(['nonsense'])).toEqual({});
    expect(await harness(f.fn).match([])).toEqual([]);
    expect(f.calls).toHaveLength(0);
  });
});
