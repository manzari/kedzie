import { vi } from 'vitest';

function area() {
  const data = new Map<string, unknown>();
  return {
    data,
    async get(keys?: string | string[] | null) {
      const list = keys == null ? [...data.keys()] : Array.isArray(keys) ? keys : [keys];
      return Object.fromEntries(list.filter((k) => data.has(k)).map((k) => [k, structuredClone(data.get(k))]));
    },
    async set(items: Record<string, unknown>) {
      for (const [k, v] of Object.entries(items)) data.set(k, structuredClone(v));
    },
    async remove(keys: string | string[]) {
      for (const k of Array.isArray(keys) ? keys : [keys]) data.delete(k);
    },
  };
}

export interface FakeChrome {
  storage: { sync: ReturnType<typeof area>; session: ReturnType<typeof area>; local: ReturnType<typeof area> };
  tabs: { get: ReturnType<typeof vi.fn>; sendMessage: ReturnType<typeof vi.fn> };
  scripting: { executeScript: ReturnType<typeof vi.fn>; getRegisteredContentScripts: ReturnType<typeof vi.fn> };
  action: Record<'setIcon' | 'setBadgeText' | 'setBadgeBackgroundColor' | 'setBadgeTextColor' | 'setTitle', ReturnType<typeof vi.fn>>;
  permissions: { contains: ReturnType<typeof vi.fn> };
  runtime: { getURL: (p: string) => string; id: string };
}

export function installFakeChrome(opts: { allSites?: boolean } = {}): FakeChrome {
  const fake: FakeChrome = {
    storage: { sync: area(), session: area(), local: area() },
    tabs: { get: vi.fn(), sendMessage: vi.fn(async () => undefined) },
    scripting: { executeScript: vi.fn(async () => []), getRegisteredContentScripts: vi.fn(async () => []) },
    action: {
      setIcon: vi.fn(async () => undefined),
      setBadgeText: vi.fn(async () => undefined),
      setBadgeBackgroundColor: vi.fn(async () => undefined),
      setBadgeTextColor: vi.fn(async () => undefined),
      setTitle: vi.fn(async () => undefined),
    },
    permissions: { contains: vi.fn(async () => opts.allSites ?? false) },
    runtime: { getURL: (p) => `chrome-extension://x/${p}`, id: 'x' },
  };
  (globalThis as unknown as { chrome: FakeChrome }).chrome = fake;
  return fake;
}
