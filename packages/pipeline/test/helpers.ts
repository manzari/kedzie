import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FetchContext } from '../src/types.ts';

export async function tmp(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'pipe-'));
}

export function mockFetch(routes: Record<string, string | { body: string; url?: string; headers?: Record<string, string> }>): typeof fetch {
  return (async (input: string | URL | Request) => {
    const u = String(input);
    const r = routes[u];
    if (r === undefined) return new Response('nope', { status: 404 });
    const o = typeof r === 'string' ? { body: r } : r;
    const res = new Response(o.body, { status: 200, headers: o.headers });
    if (o.url) Object.defineProperty(res, 'url', { value: o.url });
    return res;
  }) as typeof fetch;
}

export async function ctx(routes: Parameters<typeof mockFetch>[0]): Promise<FetchContext> {
  return { cacheDir: await tmp(), fetchImpl: mockFetch(routes), now: new Date('2026-11-10T12:00:00Z'), retryDelayMs: 1, paceMs: 0 };
}
