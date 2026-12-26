import { describe, expect, it } from 'vitest';
import { AllUpstreamsFailed } from '../../src/background/lookup/resolve.ts';
import { harness, json, mockFetch } from './helpers.ts';

const rec = (uid: string, over: Record<string, unknown> = {}) => ({
  uid,
  pubdate: '2020 Jan',
  epubdate: '2019 Oct 21',
  authors: [
    { name: 'Smith A', authtype: 'Author' },
    { name: 'van der Berg JK', authtype: 'Author' },
    { name: 'Consortium X', authtype: 'CollectiveName' },
  ],
  title: 'A sample article.',
  issn: '1932-6203',
  essn: '1549-7852',
  pubtype: ['Journal Article'],
  articleids: [
    { idtype: 'pubmed', value: uid },
    { idtype: 'doi', value: '10.1371/JOURNAL.PONE.0000001' },
  ],
  fulljournalname: 'PLoS ONE',
  ...over,
});

const summary = (recs: Record<string, unknown>[]) => ({
  header: { type: 'esummary' },
  result: { uids: recs.map((r) => r.uid), ...Object.fromEntries(recs.map((r) => [r.uid as string, r])) },
});

describe('PubMed ID lookup', () => {
  it('maps esummary, flags retractions, marks misses and caches', async () => {
    const f = mockFetch((u) =>
      u.hostname === 'eutils.ncbi.nlm.nih.gov'
        ? json(
            summary([
              rec('11'),
              rec('12', { pubtype: ['Journal Article', 'Retracted Publication'], articleids: [{ idtype: 'pubmed', value: '12' }] }),
              { uid: '13', error: 'cannot get document summary' },
            ]),
          )
        : json({}, 500),
    );
    const c = harness(f.fn);
    const r = await c.resolvePmids(['0011', '12', '13', 'x', '11']);
    expect(Object.keys(r)).toEqual(['11', '12', '13']);
    expect(r['11']).toMatchObject({
      pmid: '11',
      doi: '10.1371/journal.pone.0000001',
      journalTitle: 'PLoS ONE',
      issns: ['1932-6203', '1549-7852'],
      years: [2020, 2019],
      authorsFamily: ['Smith', 'van der Berg'],
      notices: [],
    });
    expect(r['12']?.doi).toBe('');
    expect(r['12']?.notices).toMatchObject([{ kind: 'retraction', sourceId: 'pubmed', sourceName: 'PubMed' }]);
    expect(r['13']).toBeNull();
    expect(f.calls).toHaveLength(1);
    const q = f.calls[0]!.searchParams;
    expect(q.get('id')).toBe('11,12,13');
    expect(q.get('tool')).toBe('kedzie');
    expect(q.get('email')).toBe('test@example.test');
    expect(q.get('api_key')).toBeNull();
    await c.resolvePmids(['11', '13']);
    expect(f.calls).toHaveLength(1);
  });

  it('keeps transient failures out of the cache and fails when all fail', async () => {
    let fail = true;
    const f = mockFetch(() => (fail ? json({}, 500) : json(summary([rec('7')]))));
    const c = harness(f.fn);
    await expect(c.resolvePmids(['7'])).rejects.toBeInstanceOf(AllUpstreamsFailed);
    fail = false;
    expect((await c.resolvePmids(['7']))['7']?.pmid).toBe('7');
    expect(await c.resolvePmids([])).toEqual({});
  });
});
