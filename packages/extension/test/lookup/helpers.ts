import { createLookupClient } from '../../src/background/lookup.ts';
import { Cache, memoryStore } from '../../src/background/lookup/cache.ts';
import { Upstream } from '../../src/background/lookup/upstream.ts';
import { defaultSettings } from '../../src/shared/settings.ts';

const FAST = { single: { concurrency: 3, perSecond: 1e6 }, list: { concurrency: 3, perSecond: 1e6 } };

export type Handler = (url: URL, init?: RequestInit) => Response | Promise<Response>;

export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export function mockFetch(handler: Handler) {
  const calls: URL[] = [];
  const inits: (RequestInit | undefined)[] = [];
  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    calls.push(u);
    inits.push(init);
    return handler(u, init);
  }) as typeof fetch;
  return { fn, calls, inits };
}

export function harness(fetchImpl: typeof fetch, opts: { offline?: boolean; contactEmail?: string; now?: () => number } = {}) {
  const cache = new Cache(memoryStore(), opts.now);
  const upstream = new Upstream({ contactEmail: opts.contactEmail ?? 'test@example.test' }, fetchImpl, FAST, 1e6);
  const settings = { ...defaultSettings(), offline: opts.offline ?? false };
  return createLookupClient(async () => settings, { upstream, cache });
}

export const crossrefMessage = (over: Record<string, unknown> = {}) => ({
  status: 'ok',
  message: {
    DOI: '10.1371/journal.pone.0000001',
    title: ['Sample Article About Things'],
    publisher: 'Public Library of Science (PLoS)',
    'container-title': ['PLoS ONE'],
    ISSN: ['1932-6203'],
    type: 'journal-article',
    issued: { 'date-parts': [[2006, 12, 20]] },
    'published-online': { 'date-parts': [[2007, 1]] },
    author: [{ family: 'Smith', given: 'A' }],
    ...over,
  },
});

export const crossrefList = (items: Record<string, unknown>[]) => ({
  status: 'ok',
  message: { 'total-results': items.length, items: items.map((i) => crossrefMessage(i).message) },
});
