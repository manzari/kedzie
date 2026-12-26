import { isValidIndex, loadIndex, makeSourceFilter } from '@kedzie/core';
import type { IndexMeta, JournalIndex, LoadedIndex } from '@kedzie/core';
import type { IndexInfo, Settings } from '../shared/messages.ts';
import { INDEX_PUBLIC_KEY, INDEX_URL } from '../shared/config.ts';
import { KV_STORE, withStore } from './idb.ts';
import { loadSettings } from '../shared/settings.ts';

const STATE_KEY = 'indexState';

interface IndexState {
  lastCheck?: string;
  sha256?: string;
}

export interface BundledMeta {
  format: 1;
  builtAt: string;
  sha256: string;
}

const idbGet = <T>(key: string): Promise<T | undefined> =>
  withStore(KV_STORE, 'readonly', (s) => s.get(key)).then((r) => r.result as T | undefined);

const idbPut = (key: string, value: unknown): Promise<void> =>
  withStore(KV_STORE, 'readwrite', (s) => void s.put(value, key));

const b64 = (s: string): ArrayBuffer => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer as ArrayBuffer;

export async function verifyIndexSignature(buf: ArrayBuffer, signature: string | undefined, publicKeySpki: string): Promise<boolean> {
  if (!signature) return false;
  try {
    const key = await crypto.subtle.importKey('spki', b64(publicKeySpki), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, b64(signature), buf);
  } catch {
    return false;
  }
}

export async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

interface Stored {
  raw: JournalIndex;
  sha256: string;
}

export interface IndexStoreDeps {
  getSettings?: () => Promise<Settings>;
  fetchFn?: typeof fetch;
  readStored?: () => Promise<Stored | undefined>;
  writeStored?: (s: Stored) => Promise<void>;
  loadBundledMeta?: () => Promise<BundledMeta>;
  loadBundledRaw?: () => Promise<JournalIndex>;
  readState?: () => Promise<IndexState>;
  writeState?: (s: IndexState) => Promise<void>;
  now?: () => Date;
  publicKey?: string;
  /** Static location of index.json and index.meta.json; empty means the bundled list is never replaced. */
  indexUrl?: string;
}

export function createIndexStore(deps: IndexStoreDeps = {}) {
  const getSettings = deps.getSettings ?? loadSettings;
  const fetchFn = deps.fetchFn ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const readStored = deps.readStored ?? (() => idbGet<Stored>('index'));
  const writeStored = deps.writeStored ?? ((s: Stored) => idbPut('index', s));
  const readState =
    deps.readState ?? (async () => ((await chrome.storage.local.get(STATE_KEY))[STATE_KEY] as IndexState | undefined) ?? {});
  const writeState = deps.writeState ?? (async (s: IndexState) => void (await chrome.storage.local.set({ [STATE_KEY]: s })));
  const now = deps.now ?? (() => new Date());
  const loadBundledMeta =
    deps.loadBundledMeta ?? (() => fetch(chrome.runtime.getURL('data/index.meta.json')).then((r) => r.json() as Promise<BundledMeta>));
  const loadBundledRaw =
    deps.loadBundledRaw ??
    (async () => {
      const res = await fetch(chrome.runtime.getURL('data/index.json.gz'));
      const text = await new Response(res.body!.pipeThrough(new DecompressionStream('gzip'))).text();
      return JSON.parse(text) as JournalIndex;
    });

  let loaded: { index: LoadedIndex; origin: IndexInfo['origin']; sha256: string } | undefined;
  let loading: Promise<NonNullable<typeof loaded>> | undefined;

  async function init(): Promise<NonNullable<typeof loaded>> {
    let stored: Stored | undefined;
    try {
      stored = await readStored();
    } catch {
      stored = undefined;
    }
    const meta = await loadBundledMeta();
    if (stored && stored.raw.format === 1 && stored.raw.builtAt > meta.builtAt) {
      return { index: loadIndex(stored.raw), origin: 'downloaded', sha256: stored.sha256 };
    }
    return { index: loadIndex(await loadBundledRaw()), origin: 'bundled', sha256: meta.sha256 };
  }

  async function current(): Promise<NonNullable<typeof loaded>> {
    if (loaded) return loaded;
    loading ??= init().then((l) => (loaded = l));
    try {
      return await loading;
    } finally {
      loading = undefined;
    }
  }

  async function info(): Promise<IndexInfo> {
    const cur = await current();
    const state = await readState();
    const out: IndexInfo = { builtAt: cur.index.raw.builtAt, origin: cur.origin, sources: cur.index.raw.sources };
    if (state.lastCheck) out.lastCheck = state.lastCheck;
    return out;
  }

  async function refresh(): Promise<IndexInfo> {
    const base = (deps.indexUrl ?? INDEX_URL).replace(/\/+$/, '');
    if (!base || (await getSettings()).offline) return info();
    const cur = await current();
    try {
      const metaRes = await fetchFn(`${base}/index.meta.json`, { credentials: 'omit', cache: 'no-store' });
      if (!metaRes.ok) throw new Error(`meta status ${metaRes.status}`);
      const meta = (await metaRes.json()) as IndexMeta;
      if (meta.format === 1 && meta.sha256 !== cur.sha256 && meta.builtAt > cur.index.raw.builtAt) {
        const res = await fetchFn(`${base}/index.json`, { credentials: 'omit', cache: 'no-store' });
        if (!res.ok) throw new Error(`index status ${res.status}`);
        const buf = await res.arrayBuffer();
        if ((await sha256Hex(buf)) !== meta.sha256) throw new Error('index checksum mismatch');
        const publicKey = deps.publicKey ?? INDEX_PUBLIC_KEY;
        if (publicKey && !(await verifyIndexSignature(buf, meta.signature, publicKey))) throw new Error('index signature invalid');
        const raw: unknown = JSON.parse(new TextDecoder().decode(buf));
        if (!isValidIndex(raw)) throw new Error('malformed index');
        const index = loadIndex(raw);
        await writeStored({ raw, sha256: meta.sha256 });
        loaded = { index, origin: 'downloaded', sha256: meta.sha256 };
      }
      await writeState({ lastCheck: now().toISOString(), sha256: meta.sha256 });
    } catch {
      // keep the current index; a failed check is not an error for the user
    }
    return info();
  }

  async function sourceFilter(): Promise<(id: string) => boolean> {
    const [cur, s] = await Promise.all([current(), getSettings()]);
    return makeSourceFilter(cur.index.raw.sources, { enabled: s.enabledSources, disabled: s.disabledSources });
  }

  return { getIndex: async () => (await current()).index, info, refresh, sourceFilter };
}

export type IndexStore = ReturnType<typeof createIndexStore>;
