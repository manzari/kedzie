import { normalizeDoi, normalizePmid } from '@kedzie/core';
import type { LookupClient } from '../shared/context.ts';
import { CONTACT_EMAIL, CROSSREF_URL, NCBI_URL } from '../shared/config.ts';
import type { Settings } from '../shared/messages.ts';
import { Cache, idbStore } from './lookup/cache.ts';
import { matchCitations } from './lookup/match.ts';
import { resolveDois, resolvePmids } from './lookup/resolve.ts';
import { Upstream } from './lookup/upstream.ts';

export class OfflineError extends Error {
  constructor() {
    super('Offline mode: no network requests are made');
    this.name = 'OfflineError';
  }
}

export interface LookupOptions {
  upstream?: Upstream;
  cache?: Cache;
}

const clean = (list: string[], norm: (s: string) => string | null): string[] => [
  ...new Set(list.map((s) => norm(s)).filter((s): s is string => !!s)),
];

/** Looks works up at Crossref and PubMed straight from the browser. */
export function createLookupClient(getSettings: () => Promise<Settings>, opts: LookupOptions = {}): LookupClient & { sweep(): Promise<void> } {
  const upstream = opts.upstream ?? new Upstream({ contactEmail: CONTACT_EMAIL, crossrefUrl: CROSSREF_URL, ncbiUrl: NCBI_URL });
  const cache = opts.cache ?? new Cache(idbStore());

  async function online(): Promise<void> {
    if ((await getSettings()).offline) throw new OfflineError();
  }

  return {
    async resolve(dois) {
      const list = clean(dois, normalizeDoi);
      if (!list.length) return {};
      await online();
      return resolveDois(list, cache, upstream);
    },
    async resolvePmids(pmids) {
      const list = clean(pmids, normalizePmid);
      if (!list.length) return {};
      await online();
      return resolvePmids(list, cache, upstream);
    },
    async match(citations) {
      if (!citations.length) return [];
      await online();
      return matchCitations(citations, cache, upstream);
    },
    sweep: () => cache.sweep(),
  };
}
