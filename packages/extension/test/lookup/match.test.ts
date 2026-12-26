import { describe, expect, it } from 'vitest';
import { AllUpstreamsFailed } from '../../src/background/lookup/resolve.ts';
import { crossrefMessage, harness, json, mockFetch } from './helpers.ts';

const REF = 'Smith A. Sample Article About Things. PLoS ONE. 2006;1(1):e1.';
const items = (...m: Record<string, unknown>[]) => ({ status: 'ok', message: { items: m } });

describe('citation text matching', () => {
  it('accepts a validated top item, caches it, and rejects mismatches', async () => {
    const f = mockFetch(() => json(items(crossrefMessage().message)));
    const c = harness(f.fn);
    const res = await c.match([REF, 'Jones B. A completely different paper on whales. Nature. 1999.']);
    expect(res[0]).toMatchObject({ doi: '10.1371/journal.pone.0000001', work: { journalTitle: 'PLoS ONE', issns: ['1932-6203'] } });
    expect(res[1]).toBeNull();
    expect(f.calls[0]?.searchParams.get('rows')).toBe('3');
    expect(f.calls[0]?.searchParams.get('query.bibliographic')).toBe(REF);
    const n = f.calls.length;
    expect((await c.match(['  ' + REF.toUpperCase()]))[0]).toMatchObject({ doi: '10.1371/journal.pone.0000001' });
    expect(f.calls.length).toBe(n);
  });

  it('returns null without a request for empty and overlong strings, and for no items', async () => {
    const f = mockFetch(() => json(items()));
    expect(await harness(f.fn).match([REF, '', 'a'.repeat(1001)])).toEqual([null, null, null]);
    expect(f.calls).toHaveLength(1);
  });

  it('fails when Crossref is down', async () => {
    await expect(harness(mockFetch(() => new Response('x', { status: 500 })).fn).match([REF])).rejects.toBeInstanceOf(AllUpstreamsFailed);
  });
});
