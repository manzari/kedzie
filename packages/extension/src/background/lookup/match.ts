import type { CitationMatch } from '@kedzie/core';
import { MAX_CITATION_LENGTH, validateCandidate } from '@kedzie/core';
import type { Cache } from './cache.ts';
import { mapLimit } from './pool.ts';
import { AllUpstreamsFailed, CROSSREF_CONCURRENCY, logUpstream } from './resolve.ts';
import type { Upstream } from './upstream.ts';
import { mapCrossrefWork } from './upstream.ts';

/** Cache key: the citation text itself is not stored. */
export async function citationKey(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim());
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function matchCitations(
  citations: string[],
  cache: Cache,
  up: Upstream,
): Promise<(CitationMatch | null)[]> {
  const usable = (t: string): boolean => !!t.trim() && t.length <= MAX_CITATION_LENGTH;
  const keys = await Promise.all(citations.map((t) => (usable(t) ? citationKey(t) : '')));
  const cached = await cache.getMatches([...new Set(keys.filter(Boolean))]);
  let ok = 0;
  let failed = 0;
  const out = await mapLimit(citations, CROSSREF_CONCURRENCY, async (text, i): Promise<CitationMatch | null> => {
    const key = keys[i];
    if (!key) return null;
    if (cached.has(key)) return cached.get(key) ?? null;
    try {
      const item = await up.crossrefMatch(text);
      ok++;
      let match: CitationMatch | null = null;
      const doi = typeof item?.DOI === 'string' ? item.DOI.toLowerCase() : '';
      if (item && doi) {
        const work = mapCrossrefWork(doi, item);
        const check = validateCandidate(text, { title: work.title, years: work.years, authorsFamily: work.authorsFamily });
        if (check.ok) match = { doi, score: check.score, work };
      }
      cache.setMatch(key, match);
      return match;
    } catch (e) {
      failed++;
      logUpstream(e);
      return null;
    }
  });
  await cache.flush();
  if (failed > 0 && ok === 0) throw new AllUpstreamsFailed();
  return out;
}
