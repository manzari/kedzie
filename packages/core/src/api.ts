import type { ArticleNotice } from './types.ts';

export const MAX_CITATION_LENGTH = 1000;

export interface ResolveRequest {
  dois: string[];
  pmids?: string[];
}

export interface ResolvedWork {
  doi: string;
  pmid?: string;
  title?: string;
  journalTitle?: string;
  issns: string[];
  publisher?: string;
  years: number[];
  authorsFamily: string[];
  type?: string;
  notices: ArticleNotice[];
  provider: 'crossref' | 'pubmed';
}

export interface ResolveResponse {
  results: Record<string, ResolvedWork | null>;
  pmids?: Record<string, ResolvedWork | null>;
}

export interface MatchRequest {
  citations: string[];
}

export interface CitationMatch {
  doi: string;
  score: number;
  work: ResolvedWork;
}

export interface MatchResponse {
  results: (CitationMatch | null)[];
}

export interface IndexMeta {
  format: 1;
  builtAt: string;
  sha256: string;
  bytes: number;
  sourceCounts: Record<string, number>;
  configSha256?: string;
  signature?: string;
}
