import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { JournalIndex, PageIdentification, ResolvedWork } from '@kedzie/core';
import { createIndexStore } from '../src/background/index-store.ts';
import { allowedSender, createRouter } from '../src/background/router.ts';
import type { LookupClient } from '../src/shared/context.ts';
import { defaultSettings, saveSettings } from '../src/shared/settings.ts';
import { installFakeChrome, type FakeChrome } from './fake-chrome.ts';

const raw = JSON.parse(readFileSync(new URL('../data/sample-index.json', import.meta.url), 'utf8')) as JournalIndex;
const sender = (tabId: number) => ({ tab: { id: tabId } }) as chrome.runtime.MessageSender;
const page = (over: object): PageIdentification => ({ pageUrl: 'https://x.test/a', url: 'https://x.test/a', via: ['domain'], isPdf: false, ...over });

let fake: FakeChrome;
let lookup: { resolve: ReturnType<typeof vi.fn>; resolvePmids: ReturnType<typeof vi.fn>; match: ReturnType<typeof vi.fn> };
let router: ReturnType<typeof createRouter>;

beforeEach(() => {
  fake = installFakeChrome();
  lookup = { resolve: vi.fn(async () => ({})), resolvePmids: vi.fn(async () => ({})), match: vi.fn(async () => []) };
  const index = createIndexStore({
    loadBundledMeta: async () => ({ format: 1, builtAt: raw.builtAt, sha256: 'x' }),
    loadBundledRaw: async () => raw,
  });
  router = createRouter({ index, lookup: lookup as LookupClient, afterSettings: async () => undefined });
});

describe('router', () => {
  it('listed journal by ISSN sets state, icon and badge', async () => {
    const v = await router.handle({ type: 'page/identified', page: page({ issns: ['1932-6203'] }) }, sender(7));
    expect(v.state).toBe('listed');
    expect(v.label).toBe('Listed in DOAJ');
    const stored = (await fake.storage.session.get('tab:7'))['tab:7'] as { verdict: { state: string } };
    expect(stored.verdict.state).toBe('listed');
    expect(fake.action.setBadgeText).toHaveBeenCalledWith({ tabId: 7, text: '✓' });
    expect(fake.action.setIcon).toHaveBeenCalled();
    expect(lookup.resolve).not.toHaveBeenCalled();
  });

  it('flags an invented blacklisted journal and a clone site', async () => {
    const f = await router.handle({ type: 'page/identified', page: page({ issns: ['9000-0013'] }) }, sender(1));
    expect(f.label).toBe('Flagged');
    const c = await router.handle({ type: 'page/identified', page: page({ url: 'https://journal-of-test-clone.test:8080/x' }) }, sender(2));
    expect(c.label).toBe('Flagged: possible clone site');
  });

  it('reports unknown for an unlisted journal page', async () => {
    const v = await router.handle({ type: 'page/identified', page: page({ issns: ['0000-0019'], via: ['citation-meta', 'domain'] }) }, sender(3));
    expect(v.state).toBe('unknown');
    expect(fake.action.setBadgeText).toHaveBeenCalledWith({ tabId: 3, text: '?' });
  });

  it('keeps the default icon when no publication was detected', async () => {
    const v = await router.handle({ type: 'page/identified', page: page({ via: ['domain'] }) }, sender(5));
    expect(v.state).toBe('unknown');
    expect(fake.action.setBadgeText).toHaveBeenCalledWith({ tabId: 5, text: '' });
  });

  it('resolves a DOI without ISSN through the lookup and applies notices', async () => {
    const work: ResolvedWork = {
      doi: '10.5555/test.retracted.1', issns: ['1932-6203'], journalTitle: 'PLOS ONE', years: [2020], authorsFamily: [], notices: [], provider: 'crossref',
    };
    lookup.resolve.mockResolvedValue({ '10.5555/test.retracted.1': work });
    const v = await router.handle({ type: 'page/identified', page: page({ doi: '10.5555/test.retracted.1' }) }, sender(4));
    expect(lookup.resolve).toHaveBeenCalledWith(['10.5555/test.retracted.1']);
    expect(v.label).toBe('Flagged: retracted');
    const stored = (await fake.storage.session.get('tab:4'))['tab:4'] as { page: { issns: string[] } };
    expect(stored.page.issns).toEqual(['1932-6203']);
  });

  it('makes no lookup in offline mode and survives a failed one', async () => {
    await saveSettings({ ...defaultSettings(), offline: true });
    await router.handle({ type: 'page/identified', page: page({ doi: '10.5555/x' }) }, sender(5));
    expect(lookup.resolve).not.toHaveBeenCalled();
    await saveSettings(defaultSettings());
    lookup.resolve.mockRejectedValue(new Error('down'));
    const v = await router.handle({ type: 'page/identified', page: page({ doi: '10.5555/x' }) }, sender(5));
    expect(v.state).toBe('unknown');
  });

  it('honours disabled sources', async () => {
    await saveSettings({ ...defaultSettings(), disabledSources: ['doaj'] });
    const v = await router.handle({ type: 'page/identified', page: page({ issns: ['1932-6203'] }) }, sender(6));
    expect(v.state).toBe('unknown');
  });

  it('answers settings, index and citation summary requests', async () => {
    expect((await router.handle({ type: 'settings/get' })).scanMode).toBe('on-demand');
    const saved = await router.handle({ type: 'settings/set', settings: { ...defaultSettings(), freeText: false } });
    expect(saved.freeText).toBe(false);
    const info = await router.handle({ type: 'index/info' });
    expect(info.origin).toBe('bundled');
    expect(info.sources.length).toBeGreaterThan(3);
    await router.handle({ type: 'page/identified', page: page({}) }, sender(9));
    const counts = { total: 3, flagged: 1, disputed: 0, listed: 1, unknown: 1, pending: 0 };
    await router.handle({ type: 'citations/summary', counts }, sender(9));
    const state = await router.handle({ type: 'popup/state', tabId: 9 });
    expect(state.citations).toEqual(counts);
    expect(state.verdict?.state).toBe('unknown');
  });

  it('popup/check injects identify.js and returns the evaluated state', async () => {
    fake.tabs.get.mockResolvedValue({ id: 11, url: 'https://x.test/a' });
    fake.scripting.executeScript.mockImplementation(async () => {
      void router.handle({ type: 'page/identified', page: page({ issns: ['2050-084X'] }) }, sender(11));
      return [];
    });
    const s = await router.handle({ type: 'popup/check', tabId: 11 });
    expect(fake.scripting.executeScript).toHaveBeenCalledWith({ target: { tabId: 11 }, files: ['identify.js'] });
    expect(s.verdict?.label).toBe('Listed in DOAJ and MEDLINE');
  });

  it('popup/check handles PDFs from the URL and restricted pages', async () => {
    fake.tabs.get.mockResolvedValueOnce({ id: 12, url: 'https://files.test/doi/10.5555/test.retracted.1/paper.pdf' });
    const s = await router.handle({ type: 'popup/check', tabId: 12 });
    expect(fake.scripting.executeScript).not.toHaveBeenCalled();
    expect(s.verdict?.label).toBe('Flagged: retracted');
    fake.tabs.get.mockResolvedValueOnce({ id: 13, url: 'chrome://extensions' });
    expect((await router.handle({ type: 'popup/check', tabId: 13 })).verdict).toBeUndefined();
  });

  it('popup/scan injects citations.js when no listener answers', async () => {
    fake.tabs.sendMessage.mockRejectedValueOnce(new Error('no receiver')).mockResolvedValueOnce(undefined);
    expect(await router.handle({ type: 'popup/scan', tabId: 14 })).toEqual({ ok: true });
    expect(fake.scripting.executeScript).toHaveBeenCalledWith({ target: { tabId: 14 }, files: ['citations.js'] });
    await saveSettings({ ...defaultSettings(), scanMode: 'off' });
    expect((await router.handle({ type: 'popup/scan', tabId: 14 })).ok).toBe(false);
  });

  it('only lets extension pages change settings or drive tabs', async () => {
    const page = { tab: { id: 9 }, url: 'https://evil.example/' } as chrome.runtime.MessageSender;
    const ext = { url: 'chrome-extension://x/popup/popup.html' } as chrome.runtime.MessageSender;
    expect(allowedSender('settings/set', page, 'chrome-extension://x/')).toBe(false);
    expect(allowedSender('popup/scan', page, 'chrome-extension://x/')).toBe(false);
    expect(allowedSender('citations/resolve', page, 'chrome-extension://x/')).toBe(true);
    expect(allowedSender('settings/set', ext, 'chrome-extension://x/')).toBe(true);
    await expect(router.handle({ type: 'settings/set', settings: { ...defaultSettings(), offline: true } }, page)).rejects.toThrow(/not allowed/);
  });

  it('does not write a verdict for a tab that moved on', async () => {
    fake.tabs.get.mockResolvedValue({ id: 12, url: 'https://x.test/other' });
    await router.handle({ type: 'page/identified', page: page({ issns: ['1932-6203'], via: ['citation-meta'] }) }, sender(12));
    expect(fake.action.setBadgeText).not.toHaveBeenCalledWith(expect.objectContaining({ tabId: 12 }));
  });
});

