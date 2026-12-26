import type { ArticleNotice, ResolvedWork } from '@kedzie/core';
import type { Cache } from './cache.ts';
import { mapLimit } from './pool.ts';
import type { Upstream } from './upstream.ts';
import { UpstreamError } from './upstream.ts';

export const CROSSREF_CONCURRENCY = 3;
export const CROSSREF_BATCH = 50;
export const NOTICE_LOOKUP_MAX = 3;

export class AllUpstreamsFailed extends Error {}

const noticeKey = (n: ArticleNotice): string => `${n.sourceId}|${n.kind}|${n.noticeDoi ?? n.date ?? ''}`;

export async function resolveDois(
  dois: string[],
  cache: Cache,
  up: Upstream,
): Promise<Record<string, ResolvedWork | null>> {
  const results: Record<string, ResolvedWork | null> = {};
  const cached = await cache.getWorks(dois);
  for (const [doi, w] of cached) results[doi] = w;
  const pending = dois.filter((d) => !cached.has(d));

  let upstreamOk = 0;
  let upstreamFailed = 0;
  let missing = pending;

  try {
    if (missing.length > NOTICE_LOOKUP_MAX) {
      const batches: string[][] = [];
      for (let i = 0; i < missing.length; i += CROSSREF_BATCH) batches.push(missing.slice(i, i + CROSSREF_BATCH));
      const retry: string[] = [];
      await mapLimit(batches, CROSSREF_CONCURRENCY, async (batch) => {
        try {
          const found = await up.crossrefBatch(batch);
          upstreamOk++;
          for (const doi of batch) {
            if (doi.includes(',')) {
              retry.push(doi);
              continue;
            }
            const w = found.get(doi) ?? null;
            results[doi] = w;
            cache.setWork(doi, w);
          }
        } catch (e) {
          upstreamFailed++;
          logUpstream(e);
        }
      });
      missing = retry;
    }

    await mapLimit(missing, CROSSREF_CONCURRENCY, async (doi) => {
      try {
        const w = await up.crossrefWork(doi);
        upstreamOk++;
        results[doi] = w;
        cache.setWork(doi, w);
        if (w) cache.setNotices(doi, w.notices);
      } catch (e) {
        upstreamFailed++;
        logUpstream(e);
      }
    });

    if (upstreamFailed > 0 && upstreamOk === 0 && pending.length > 0) throw new AllUpstreamsFailed();

    if (dois.length <= NOTICE_LOOKUP_MAX) {
      const fresh = await cache.getNotices(dois.filter((d) => cached.get(d)));
      await mapLimit(dois, CROSSREF_CONCURRENCY, async (doi) => {
        const w = cached.get(doi);
        if (!w) return;
        let notices = fresh.get(doi);
        if (!notices) {
          try {
            notices = (await up.crossrefWork(doi))?.notices ?? [];
            cache.setNotices(doi, notices);
          } catch (e) {
            logUpstream(e);
            return;
          }
        }
        const seen = new Set<string>();
        const merged: ArticleNotice[] = [];
        for (const n of [...w.notices.filter((x) => x.sourceId !== 'crossref'), ...notices]) {
          if (!seen.has(noticeKey(n))) {
            seen.add(noticeKey(n));
            merged.push(n);
          }
        }
        results[doi] = { ...w, notices: merged };
      });
    }
  } finally {
    await cache.flush();
  }

  return results;
}

export async function resolvePmids(
  pmids: string[],
  cache: Cache,
  up: Upstream,
): Promise<Record<string, ResolvedWork | null>> {
  const results: Record<string, ResolvedWork | null> = {};
  const cached = await cache.getPmids(pmids);
  for (const [pmid, w] of cached) results[pmid] = w;
  const pending = pmids.filter((p) => !cached.has(p));
  let ok = 0;
  let failed = 0;
  for (let i = 0; i < pending.length; i += 100) {
    const part = pending.slice(i, i + 100);
    try {
      const found = await up.pubmedBatch(part);
      ok++;
      for (const pmid of part) {
        const w = found.get(pmid) ?? null;
        results[pmid] = w;
        cache.setPmid(pmid, w);
      }
    } catch (e) {
      failed++;
      logUpstream(e);
    }
  }
  await cache.flush();
  if (failed > 0 && ok === 0) throw new AllUpstreamsFailed();
  return results;
}

export function logUpstream(e: unknown): void {
  const name = e instanceof Error ? e.name : 'Error';
  const msg = e instanceof UpstreamError ? e.message : e instanceof Error ? name : 'unknown';
  console.warn(`lookup failure: ${msg}`);
}
