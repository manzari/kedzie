import type { PageIdentification, Verdict } from '@kedzie/core';
import type { CitationCounts } from '../shared/messages.ts';

export interface TabState {
  page?: PageIdentification;
  verdict?: Verdict;
  citations?: CitationCounts;
  updatedAt: number;
}

export const tabKey = (tabId: number): string => `tab:${tabId}`;

export async function getTabState(tabId: number): Promise<TabState | undefined> {
  const got = await chrome.storage.session.get(tabKey(tabId));
  return got[tabKey(tabId)] as TabState | undefined;
}

export async function setTabState(tabId: number, patch: Partial<TabState>, replace = false): Promise<TabState> {
  const prev = replace ? undefined : await getTabState(tabId);
  const next: TabState = { ...prev, ...patch, updatedAt: Date.now() };
  await chrome.storage.session.set({ [tabKey(tabId)]: next });
  return next;
}

export async function clearTabState(tabId: number): Promise<void> {
  await chrome.storage.session.remove(tabKey(tabId));
}
