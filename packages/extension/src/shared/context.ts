import type { LoadedIndex, MatchResponse, ResolveResponse, ResolvedWork } from '@kedzie/core';
import type { Settings } from './messages.ts';

export interface LookupClient {
  resolve(dois: string[]): Promise<ResolveResponse['results']>;
  resolvePmids(pmids: string[]): Promise<Record<string, ResolvedWork | null>>;
  match(citations: string[]): Promise<MatchResponse['results']>;
}

export interface BackgroundContext {
  getIndex(): Promise<LoadedIndex>;
  getSettings(): Promise<Settings>;
  isSourceEnabled(): Promise<(sourceId: string) => boolean>;
  lookup: LookupClient;
}
