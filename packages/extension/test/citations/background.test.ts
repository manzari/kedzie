import { describe, expect, it } from 'vitest';
import { matchCitationTexts, resolveCitationLinks } from '../../src/background/citations.ts';
import { fakeCtx } from './helpers.ts';

describe('resolveCitationLinks', () => {
  it('dedupes DOIs, chunks by 100 and evaluates with the resolved work', async () => {
    const ctx = fakeCtx();
    const items = Array.from({ length: 150 }, (_, i) => ({ id: `i${i}`, doi: `10.9999/x.${i}` }));
    items.push({ id: 'dup', doi: 'https://doi.org/10.9999/X.0' });
    items.push({ id: 'jte', doi: '10.1234/jte.2019.001' });
    const res = await resolveCitationLinks(ctx, items);
    expect(ctx.calls.resolve.map((c) => c.length)).toEqual([100, 51]);
    expect(res.find((r) => r.id === 'jte')!.verdict!.state).toBe('listed');
    expect(res.find((r) => r.id === 'jte')!.verdict!.label).toBe('Listed in DOAJ');
    expect(res.find((r) => r.id === 'dup')!.verdict!.state).toBe('unknown');
  });

  it('flags a blacklisted journal via the resolved work', async () => {
    const res = await resolveCitationLinks(fakeCtx(), [{ id: 'a', doi: '10.4444/fr.2021.12' }]);
    expect(res[0]!.verdict!.state).toBe('flagged');
  });

  it('offline: no lookup; null unless the local index knows', async () => {
    const ctx = fakeCtx({ offline: true });
    const res = await resolveCitationLinks(ctx, [
      { id: 'a', doi: '10.1234/jte.2019.001' },
      { id: 'b', doi: '10.1234/jte.2019.001', url: 'https://jte.example/a/1' },
    ]);
    expect(ctx.calls.resolve).toHaveLength(0);
    expect(res[0]!.verdict).toBeNull();
    expect(res[1]!.verdict!.state).toBe('listed');
  });

  it('resolves PMIDs, uses the work DOI, keeps resolved misses as unknown', async () => {
    const ctx = fakeCtx();
    const res = await resolveCitationLinks(ctx, [
      { id: 'a', pmid: '7001' },
      { id: 'b', pmid: '0007002' },
      { id: 'c', pmid: '9999' },
      { id: 'd', doi: '10.1234/jte.2019.001', pmid: '7001' },
    ]);
    expect(ctx.calls.pmids).toEqual([['7001', '7002', '9999']]);
    expect(res[0]!.verdict!.state).toBe('flagged');
    expect(res[1]!.verdict!.state).toBe('listed');
    expect(res[2]!.verdict!.state).toBe('unknown');
    expect(res[3]!.verdict!.state).toBe('listed');
  });

  it('PMIDs offline: no network, null verdict', async () => {
    const ctx = fakeCtx({ offline: true });
    const res = await resolveCitationLinks(ctx, [{ id: 'a', pmid: '7001' }]);
    expect(ctx.calls.pmids).toHaveLength(0);
    expect(res[0]!.verdict).toBeNull();
  });

  it('PMID lookup failure falls back to a null verdict', async () => {
    const ctx = fakeCtx();
    ctx.lookup.resolvePmids = async () => {
      throw new Error('down');
    };
    const res = await resolveCitationLinks(ctx, [{ id: 'a', pmid: '7001' }]);
    expect(res[0]!.verdict).toBeNull();
  });

  it('url-only items: verdict for known journals, null for random links', async () => {
    const res = await resolveCitationLinks(fakeCtx(), [
      { id: 'a', url: 'https://journal-of-test-flagging.example/articles/5' },
      { id: 'b', url: 'https://shop.example/x' },
    ]);
    expect(res[0]!.verdict!.state).toBe('flagged');
    expect(res[1]!.verdict).toBeNull();
  });

  it('survives a lookup failure by evaluating locally', async () => {
    const ctx = fakeCtx();
    ctx.lookup.resolve = async () => {
      throw new Error('down');
    };
    const res = await resolveCitationLinks(ctx, [{ id: 'a', doi: '10.1234/jte.2019.001' }]);
    expect(res[0]!.verdict).toBeNull();
  });
});

describe('matchCitationTexts', () => {
  it('uses the Crossref match and marks the verdict as matched by text', async () => {
    const ctx = fakeCtx();
    const res = await matchCitationTexts(ctx, [{ id: 't', text: 'Alpha A (2021). Matched Title. Somewhere 1:1.' }]);
    expect(res[0]!.verdict!.state).toBe('flagged');
    expect(res[0]!.verdict!.matchedByText).toBe(true);
    expect(res[0]!.verdict!.notes).toContain('Matched by text');
  });

  it('chunks match calls by 20', async () => {
    const ctx = fakeCtx();
    await matchCitationTexts(ctx, Array.from({ length: 120 }, (_, i) => ({ id: `${i}`, text: `text ${i}` })));
    expect(ctx.calls.match.map((c) => c.length)).toEqual([20, 20, 20, 20, 20, 20]);
  });

  it('falls back to exact journal-name hits, offline or on no match', async () => {
    const text = 'Epsilon, E. (2018). A title. Journal of Test Flagging, 4, 10-20.';
    for (const offline of [false, true]) {
      const ctx = fakeCtx({ offline });
      const res = await matchCitationTexts(ctx, [{ id: 't', text, emphasized: ['Journal of Test Flagging'] }]);
      expect(res[0]!.verdict!.state).toBe('flagged');
      expect(res[0]!.verdict!.matchedByText).toBe(true);
      if (offline) expect(ctx.calls.match).toHaveLength(0);
    }
  });

  it('returns null for similar but not exact names and for unknown journals', async () => {
    const res = await matchCitationTexts(fakeCtx(), [
      { id: 'a', text: 'Epsilon, E. (2018). A title. Journal of Test Flag, 4, 10-20.', emphasized: ['Journal of Test Flag'] },
      { id: 'b', text: 'Epsilon, E. (2018). A title. Unlisted Letters, 4, 10-20.', emphasized: ['Unlisted Letters'] },
    ]);
    expect(res.map((r) => r.verdict)).toEqual([null, null]);
  });
});
