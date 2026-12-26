import type { ArticleNotice, CitationMatch, ResolvedWork } from '@kedzie/core';
import { CACHE_STORE, withStore } from '../idb.ts';

const DAY = 86_400_000;
export const WORK_TTL = 30 * DAY;
export const MISS_TTL = DAY;
export const MATCH_TTL = 30 * DAY;
export const NOTICE_TTL = DAY;

export interface Entry {
  v: unknown;
  exp: number;
}

export interface CacheStore {
  getMany(keys: string[]): Promise<(Entry | undefined)[]>;
  setMany(items: [string, Entry][]): Promise<void>;
  sweep(now: number): Promise<void>;
}

export function memoryStore(): CacheStore {
  const data = new Map<string, Entry>();
  return {
    getMany: async (keys) => keys.map((k) => data.get(k)),
    setMany: async (items) => items.forEach(([k, e]) => void data.set(k, e)),
    sweep: async (now) => {
      for (const [k, e] of data) if (e.exp <= now) data.delete(k);
    },
  };
}

export function idbStore(): CacheStore {
  return {
    getMany: (keys) =>
      withStore(CACHE_STORE, 'readonly', (s) => {
        const out = new Array<Entry | undefined>(keys.length);
        keys.forEach((k, i) => {
          const r = s.get(k);
          r.onsuccess = () => (out[i] = r.result as Entry | undefined);
        });
        return out;
      }),
    setMany: (items) => withStore(CACHE_STORE, 'readwrite', (s) => items.forEach(([k, e]) => void s.put(e, k))),
    sweep: (now) =>
      withStore(CACHE_STORE, 'readwrite', (s) => {
        const req = s.openCursor();
        req.onsuccess = () => {
          const c = req.result;
          if (!c) return;
          if ((c.value as Entry).exp <= now) c.delete();
          c.continue();
        };
      }),
  };
}

/** Lookup results kept on the device. Storage errors never fail a lookup. */
export class Cache {
  private store: CacheStore;
  private now: () => number;
  private pending: [string, Entry][] = [];

  constructor(store: CacheStore, now: () => number = Date.now) {
    this.store = store;
    this.now = now;
  }

  private async get<T>(prefix: string, ids: string[]): Promise<Map<string, T>> {
    const out = new Map<string, T>();
    if (!ids.length) return out;
    try {
      const t = this.now();
      const rows = await this.store.getMany(ids.map((id) => prefix + id));
      rows.forEach((e, i) => {
        if (e && e.exp > t) out.set(ids[i] as string, e.v as T);
      });
    } catch {
      // treat as a miss
    }
    return out;
  }

  private set(key: string, value: unknown, ttl: number): void {
    this.pending.push([key, { v: value, exp: this.now() + ttl }]);
  }

  async flush(): Promise<void> {
    const items = this.pending.splice(0);
    if (!items.length) return;
    await this.store.setMany(items).catch(() => undefined);
  }

  async sweep(): Promise<void> {
    await this.store.sweep(this.now()).catch(() => undefined);
  }

  getWorks(dois: string[]): Promise<Map<string, ResolvedWork | null>> {
    return this.get('w:', dois);
  }
  setWork(doi: string, work: ResolvedWork | null): void {
    this.set(`w:${doi}`, work, work ? WORK_TTL : MISS_TTL);
  }
  getPmids(pmids: string[]): Promise<Map<string, ResolvedWork | null>> {
    return this.get('p:', pmids);
  }
  setPmid(pmid: string, work: ResolvedWork | null): void {
    this.set(`p:${pmid}`, work, work ? WORK_TTL : MISS_TTL);
  }
  getNotices(dois: string[]): Promise<Map<string, ArticleNotice[]>> {
    return this.get('n:', dois);
  }
  setNotices(doi: string, notices: ArticleNotice[]): void {
    this.set(`n:${doi}`, notices, NOTICE_TTL);
  }
  getMatches(keys: string[]): Promise<Map<string, CitationMatch | null>> {
    return this.get('m:', keys);
  }
  setMatch(key: string, match: CitationMatch | null): void {
    this.set(`m:${key}`, match, match ? MATCH_TTL : MISS_TTL);
  }
}
