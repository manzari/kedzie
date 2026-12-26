import type { PageIdentification, SourceMeta, Verdict } from '@kedzie/core';

export type ScanMode = 'off' | 'on-demand' | 'auto';

export interface Settings {
  enabledSources: string[];
  disabledSources: string[];
  offline: boolean;
  scanMode: ScanMode;
  freeText: boolean;
}

export interface CitationCounts {
  total: number;
  flagged: number;
  disputed: number;
  listed: number;
  unknown: number;
  pending: number;
}

export interface IndexInfo {
  builtAt: string;
  origin: 'bundled' | 'downloaded';
  sources: SourceMeta[];
  lastCheck?: string;
}

export interface CitationLinkItem {
  id: string;
  doi?: string;
  pmid?: string;
  url?: string;
}

export interface CitationTextItem {
  id: string;
  text: string;
  emphasized?: string[];
}

export interface CitationResult {
  id: string;
  verdict: Verdict | null;
}

export interface PopupState {
  tabId: number;
  page?: PageIdentification;
  verdict?: Verdict;
  citations?: CitationCounts;
  settings: Settings;
  index: IndexInfo;
  hasAllSitesPermission: boolean;
}

export type Request =
  | { type: 'page/identified'; page: PageIdentification }
  | { type: 'citations/resolve'; items: CitationLinkItem[] }
  | { type: 'citations/match-text'; items: CitationTextItem[] }
  | { type: 'citations/summary'; counts: CitationCounts }
  | { type: 'popup/state'; tabId: number }
  | { type: 'popup/check'; tabId: number }
  | { type: 'popup/scan'; tabId: number }
  | { type: 'settings/get' }
  | { type: 'settings/set'; settings: Settings }
  | { type: 'index/info' }
  | { type: 'index/refresh' };

export interface ResponseMap {
  'page/identified': Verdict;
  'citations/resolve': { results: CitationResult[] };
  'citations/match-text': { results: CitationResult[] };
  'citations/summary': { ok: true };
  'popup/state': PopupState;
  'popup/check': PopupState;
  'popup/scan': { ok: boolean; error?: string };
  'settings/get': Settings;
  'settings/set': Settings;
  'index/info': IndexInfo;
  'index/refresh': IndexInfo;
}

export type ResponseFor<R extends Request> = ResponseMap[R['type']];

export type ContentCommand = { type: 'content/scan' } | { type: 'content/clear' };
