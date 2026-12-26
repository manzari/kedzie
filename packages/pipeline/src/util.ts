import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { FetchContext } from './types.ts';

const UA = 'kedzie-pipeline/0.1';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const isoDate = (d: Date): string => d.toISOString().slice(0, 10);

export function dateLabel(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface Downloaded {
  path: string;
  finalUrl: string;
  lastModified?: string;
}

export async function download(
  ctx: FetchContext,
  url: string,
  name: string,
  opts: { reuse?: boolean; retries?: number } = {},
): Promise<Downloaded> {
  const path = join(ctx.cacheDir, name);
  if (opts.reuse && (await stat(path).then((s) => s.size > 0, () => false))) {
    return { path, finalUrl: url };
  }
  await mkdir(dirname(path), { recursive: true });
  const retries = opts.retries ?? 3;
  for (let attempt = 0; ; attempt++) {
    const res = await ctx.fetchImpl(url, { redirect: 'follow', headers: { 'user-agent': UA } });
    if (res.ok && res.body) {
      const tmp = `${path}.part`;
      try {
        await pipeline(Readable.fromWeb(res.body as never), createWriteStream(tmp));
        await rename(tmp, path);
      } catch (e) {
        await rm(tmp, { force: true });
        throw e;
      }
      return { path, finalUrl: res.url || url, lastModified: res.headers.get('last-modified') ?? undefined };
    }
    await res.body?.cancel().catch(() => {});
    if (attempt >= retries || (res.status < 500 && res.status !== 429)) {
      throw new Error(`GET ${url} failed: HTTP ${res.status}`);
    }
    await sleep(Math.min(60_000, (ctx.retryDelayMs ?? 2000) * 2 ** attempt));
  }
}

export function headerDate(h: string | undefined, fallback: Date): string {
  const d = h ? new Date(h) : fallback;
  return isoDate(Number.isNaN(d.getTime()) ? fallback : d);
}
