import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { JournalIndex } from '@kedzie/core';
import { createIndexStore, sha256Hex } from '../src/background/index-store.ts';
import { defaultSettings } from '../src/shared/settings.ts';

const raw = JSON.parse(readFileSync(new URL('../data/sample-index.json', import.meta.url), 'utf8')) as JournalIndex;

async function keys() {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const spki = Buffer.from(await crypto.subtle.exportKey('spki', pair.publicKey)).toString('base64');
  const sign = async (b: Uint8Array<ArrayBuffer>) => Buffer.from(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, b)).toString('base64');
  return { spki, sign };
}

async function setup(over: { offline?: boolean; indexUrl?: string; mutateBytes?: boolean; publicKey?: string; sign?: (b: Uint8Array<ArrayBuffer>) => Promise<string> } = {}) {
  const newer: JournalIndex = { ...raw, builtAt: '2027-01-01T00:00:00.000Z' };
  const bytes = new TextEncoder().encode(JSON.stringify(newer));
  const sha = await sha256Hex(bytes.buffer as ArrayBuffer);
  const served = over.mutateBytes ? new TextEncoder().encode(JSON.stringify({ ...newer, journals: [] })) : bytes;
  const signature = over.sign ? await over.sign(bytes) : undefined;
  const fetchFn = vi.fn(async (url: string) => {
    if (url.endsWith('/index.meta.json')) return new Response(JSON.stringify({ format: 1, builtAt: newer.builtAt, sha256: sha, bytes: bytes.length, sourceCounts: {}, ...(signature ? { signature } : {}) }));
    return new Response(served);
  });
  let stored: { raw: JournalIndex; sha256: string } | undefined;
  let state = {};
  const store = createIndexStore({
    getSettings: async () => ({ ...defaultSettings(), offline: over.offline ?? false }),
    fetchFn: fetchFn as unknown as typeof fetch,
    readStored: async () => stored,
    writeStored: async (s) => void (stored = s),
    readState: async () => state,
    writeState: async (s) => void (state = s),
    loadBundledMeta: async () => ({ format: 1, builtAt: raw.builtAt, sha256: 'bundled' }),
    loadBundledRaw: async () => raw,
    now: () => new Date('2026-11-10T00:00:00Z'),
    publicKey: over.publicKey ?? '',
    indexUrl: over.indexUrl ?? 'https://files.test/kedzie/',
  });
  return { store, fetchFn, get stored() { return stored; } };
}

describe('index store', () => {
  it('starts from the bundled index', async () => {
    const { store } = await setup();
    expect((await store.info()).origin).toBe('bundled');
  });

  it('downloads a newer index after verifying sha256', async () => {
    const s = await setup();
    const info = await s.store.refresh();
    expect(info.origin).toBe('downloaded');
    expect(info.builtAt).toBe('2027-01-01T00:00:00.000Z');
    expect(info.lastCheck).toBe('2026-11-10T00:00:00.000Z');
    expect(s.stored).toBeDefined();
  });

  it('rejects an index whose checksum does not match', async () => {
    const s = await setup({ mutateBytes: true });
    const info = await s.store.refresh();
    expect(info.origin).toBe('bundled');
    expect(s.stored).toBeUndefined();
  });

  it('skips the network in offline mode', async () => {
    const s = await setup({ offline: true });
    await s.store.refresh();
    expect(s.fetchFn).not.toHaveBeenCalled();
  });

  it('with a pinned key, accepts only correctly signed updates', async () => {
    const k = await keys();
    const other = await keys();
    expect((await (await setup({ publicKey: k.spki, sign: k.sign })).store.refresh()).origin).toBe('downloaded');
    expect((await (await setup({ publicKey: k.spki })).store.refresh()).origin).toBe('bundled');
    expect((await (await setup({ publicKey: k.spki, sign: other.sign })).store.refresh()).origin).toBe('bundled');
  });
});
