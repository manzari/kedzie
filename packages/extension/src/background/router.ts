import { evaluate } from '@kedzie/core';
import type { ArticleNotice, PageIdentification, PublicationQuery, Verdict } from '@kedzie/core';
import type { LookupClient, BackgroundContext } from '../shared/context.ts';
import type { PopupState, Request, ResponseFor, Settings } from '../shared/messages.ts';
import { noPublication } from '../shared/page.ts';
import { loadSettings, saveSettings } from '../shared/settings.ts';
import { identifyFromUrl, isPdfUrl } from '../content/identify.ts';
import { matchCitationTexts, resolveCitationLinks } from './citations.ts';
import { applyVisual, visualFor } from './icon.ts';
import type { IndexStore } from './index-store.ts';
import { hasAllSites, syncContentScripts } from './registration.ts';
import { clearTabState, getTabState, setTabState } from './tabstate.ts';

const CONTENT_TYPES = new Set<Request['type']>(['page/identified', 'citations/resolve', 'citations/match-text', 'citations/summary', 'settings/get']);

export const withoutHash = (u: string): string => u.split('#')[0] ?? u;

export function allowedSender(type: Request['type'], sender: chrome.runtime.MessageSender, extOrigin: string): boolean {
  return CONTENT_TYPES.has(type) || (!!sender.url && sender.url.startsWith(extOrigin));
}

export interface RouterDeps {
  index: IndexStore;
  lookup: LookupClient;
  getSettings?: () => Promise<Settings>;
  setSettings?: (s: Settings) => Promise<Settings>;
  afterSettings?: () => Promise<void>;
}

const isWeb = (url: string | undefined): url is string => !!url && /^https?:\/\//i.test(url);
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export function createRouter(deps: RouterDeps) {
  const getSettings = deps.getSettings ?? loadSettings;
  const setSettings = deps.setSettings ?? saveSettings;
  const afterSettings = deps.afterSettings ?? syncContentScripts;
  const inflight = new Map<number, Promise<Verdict>>();

  const ctx: BackgroundContext = {
    getIndex: () => deps.index.getIndex(),
    getSettings,
    isSourceEnabled: () => deps.index.sourceFilter(),
    lookup: deps.lookup,
  };

  async function enrich(page: PageIdentification, settings: Settings): Promise<{ page: PageIdentification; notices: ArticleNotice[] }> {
    if (!page.doi || page.issns?.length || settings.offline) return { page, notices: [] };
    try {
      const work = (await deps.lookup.resolve([page.doi]))[page.doi];
      if (!work) return { page, notices: [] };
      const next = { ...page };
      if (work.issns.length) next.issns = work.issns;
      if (!next.journalTitle && work.journalTitle) next.journalTitle = work.journalTitle;
      if (!next.publisher && work.publisher) next.publisher = work.publisher;
      return { page: next, notices: work.notices };
    } catch {
      return { page, notices: [] };
    }
  }

  async function stillOn(tabId: number, pageUrl: string): Promise<boolean> {
    try {
      const tab = await chrome.tabs.get(tabId);
      return !tab?.url || withoutHash(tab.url) === withoutHash(pageUrl);
    } catch {
      return false;
    }
  }

  async function runEvaluation(tabId: number, page: PageIdentification): Promise<Verdict> {
    const settings = await getSettings();
    const { page: full, notices } = await enrich(page, settings);
    const [index, isSourceEnabled] = await Promise.all([deps.index.getIndex(), deps.index.sourceFilter()]);
    const query: PublicationQuery = {};
    if (full.doi) query.doi = full.doi;
    if (full.issns) query.issns = full.issns;
    if (full.journalTitle) query.journalTitle = full.journalTitle;
    if (full.publisher) query.publisher = full.publisher;
    if (full.url) query.url = full.url;
    const verdict = evaluate(index, query, { isSourceEnabled, articleNotices: notices });
    if (!(await stillOn(tabId, full.pageUrl))) return verdict;
    const prev = await getTabState(tabId);
    const keep = prev?.page?.pageUrl === full.pageUrl ? prev.citations : undefined;
    await setTabState(tabId, { page: full, verdict, citations: keep }, true);
    await applyVisual(tabId, visualFor(noPublication(full, verdict) ? undefined : verdict));
    return verdict;
  }

  function handleIdentified(tabId: number, page: PageIdentification): Promise<Verdict> {
    const p = runEvaluation(tabId, page).finally(() => {
      if (inflight.get(tabId) === p) inflight.delete(tabId);
    });
    inflight.set(tabId, p);
    return p;
  }

  async function popupState(tabId: number): Promise<PopupState> {
    const [settings, index, tab, allSites] = await Promise.all([getSettings(), deps.index.info(), getTabState(tabId), hasAllSites()]);
    const state: PopupState = { tabId, settings, index, hasAllSitesPermission: allSites };
    if (tab?.page) state.page = tab.page;
    if (tab?.verdict) state.verdict = tab.verdict;
    if (tab?.citations) state.citations = tab.citations;
    return state;
  }

  async function check(tabId: number): Promise<PopupState> {
    const tab = await chrome.tabs.get(tabId);
    const url = tab.url;
    if (!isWeb(url)) {
      await clearTabState(tabId);
      return popupState(tabId);
    }
    if (isPdfUrl(url)) {
      await handleIdentified(tabId, identifyFromUrl(url));
      return popupState(tabId);
    }
    const started = Date.now();
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ['identify.js'] });
      for (let i = 0; i < 50; i++) {
        const running = inflight.get(tabId);
        if (running) {
          await running;
          break;
        }
        if (((await getTabState(tabId))?.updatedAt ?? 0) >= started) break;
        await sleep(40);
      }
    } catch {
      await handleIdentified(tabId, identifyFromUrl(url));
    }
    return popupState(tabId);
  }

  async function scan(tabId: number): Promise<{ ok: boolean; error?: string }> {
    const settings = await getSettings();
    if (settings.scanMode === 'off') return { ok: false, error: 'Citation scanning is switched off in the settings.' };
    try {
      try {
        await chrome.tabs.sendMessage(tabId, { type: 'content/scan' });
      } catch {
        await chrome.scripting.executeScript({ target: { tabId }, files: ['citations.js'] });
        await chrome.tabs.sendMessage(tabId, { type: 'content/scan' });
      }
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'Could not scan this page.' };
    }
  }

  async function handle<R extends Request>(req: R, sender?: chrome.runtime.MessageSender): Promise<ResponseFor<R>> {
    if (sender && !allowedSender(req.type, sender, chrome.runtime.getURL(''))) throw new Error('not allowed from this context');
    const r = req as Request;
    const tabId = sender?.tab?.id;
    switch (r.type) {
      case 'page/identified':
        if (tabId === undefined) throw new Error('page/identified needs a tab');
        return (await handleIdentified(tabId, r.page)) as ResponseFor<R>;
      case 'citations/resolve':
        try {
          return { results: await resolveCitationLinks(ctx, r.items) } as ResponseFor<R>;
        } catch {
          return { results: r.items.map((i) => ({ id: i.id, verdict: null })) } as ResponseFor<R>;
        }
      case 'citations/match-text':
        try {
          return { results: await matchCitationTexts(ctx, r.items) } as ResponseFor<R>;
        } catch {
          return { results: r.items.map((i) => ({ id: i.id, verdict: null })) } as ResponseFor<R>;
        }
      case 'citations/summary':
        if (tabId !== undefined) await setTabState(tabId, { citations: r.counts });
        return { ok: true } as ResponseFor<R>;
      case 'popup/state':
        return (await popupState(r.tabId)) as ResponseFor<R>;
      case 'popup/check':
        return (await check(r.tabId)) as ResponseFor<R>;
      case 'popup/scan':
        return (await scan(r.tabId)) as ResponseFor<R>;
      case 'settings/get':
        return (await getSettings()) as ResponseFor<R>;
      case 'settings/set': {
        const saved = await setSettings(r.settings);
        await afterSettings().catch(() => undefined);
        return saved as ResponseFor<R>;
      }
      case 'index/info':
        return (await deps.index.info()) as ResponseFor<R>;
      case 'index/refresh':
        return (await deps.index.refresh()) as ResponseFor<R>;
      default:
        throw new Error('Unknown request');
    }
  }

  return { handle, handleIdentified, ctx };
}

export type Router = ReturnType<typeof createRouter>;
