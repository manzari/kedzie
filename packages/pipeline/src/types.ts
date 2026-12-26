import type { IndexHijacked, IndexNoticeRow, SourceMeta } from '@kedzie/core';

export type SourceInfo = Omit<SourceMeta, 'entryCount'>;

export interface RawJournal {
  title: string;
  altTitles?: string[];
  issns: string[];
  urls?: string[];
  publisher?: string;
}

export interface RawPublisher {
  name: string;
  altNames?: string[];
  urls?: string[];
}

export interface SourceData {
  meta: SourceInfo;
  journals: RawJournal[];
  publishers: RawPublisher[];
  hijacked: IndexHijacked[];
  notices: IndexNoticeRow[];
}

export interface FetchContext {
  cacheDir: string;
  fetchImpl: typeof fetch;
  now: Date;
  retryDelayMs?: number;
  paceMs?: number;
}

export interface SourceConfig {
  enabled?: boolean;
  url?: string;
  csvPath?: string;
}

export interface LocalListConfig {
  name: string;
  enabled?: boolean;
  path: string;
  displayName?: string;
  kind: 'whitelist' | 'blacklist';
  level: 'journal' | 'publisher' | 'mixed';
  date: string;
  licence: string;
  url?: string;
  columns: Partial<Record<'title' | 'altTitle' | 'issn' | 'eissn' | 'publisher' | 'url' | 'type', string | string[]>>;
}

export interface PipelineConfig {
  sources: Record<string, SourceConfig>;
  local: LocalListConfig[];
  overridesPath?: string;
}
