export type ListKind = 'whitelist' | 'blacklist' | 'hijacked' | 'notices';
export type ListLevel = 'journal' | 'publisher' | 'mixed' | 'site' | 'article';

export interface SourceMeta {
  id: string;
  name: string;
  kind: ListKind;
  level: ListLevel;
  date: string;
  dateLabel: string;
  url: string;
  licence: string;
  redistributable: boolean;
  defaultEnabled: boolean;
  entryCount: number;
}

export interface IndexJournal {
  title: string;
  altTitles?: string[];
  issns: string[];
  urls: string[];
  publisher?: number;
  sources: string[];
}

export interface IndexPublisher {
  name: string;
  altNames?: string[];
  urls: string[];
  sources: string[];
}

export interface IndexHijacked {
  url: string;
  title: string;
  issns?: string[];
  source: string;
}

export type NoticeKind = 'retraction' | 'expression-of-concern' | 'correction' | 'reinstatement';

export type IndexNoticeRow = [doi: string, kind: NoticeKind, date: string];

export interface IndexNoticeSet {
  source: string;
  rows: IndexNoticeRow[];
}

export interface JournalIndex {
  format: 1;
  builtAt: string;
  sources: SourceMeta[];
  journals: IndexJournal[];
  publishers: IndexPublisher[];
  hijacked: IndexHijacked[];
  notices: IndexNoticeSet[];
}

export interface ArticleNotice {
  kind: NoticeKind;
  date?: string;
  sourceId: string;
  sourceName: string;
  noticeDoi?: string;
  url?: string;
}

export interface LoadedIndex {
  raw: JournalIndex;
  sourcesById: Map<string, SourceMeta>;
  byIssn: Map<string, number[]>;
  byTitle: Map<string, number[]>;
  byUrlKey: Map<string, number[]>;
  publishersByName: Map<string, number[]>;
  publishersByUrlKey: Map<string, number[]>;
  hijackedByUrlKey: Map<string, number[]>;
  noticesByDoi: Map<string, ArticleNotice[]>;
}

export interface PublicationQuery {
  doi?: string;
  issns?: string[];
  journalTitle?: string;
  publisher?: string;
  url?: string;
}

export type IdentificationSignal =
  | 'citation-meta'
  | 'dublin-core'
  | 'prism'
  | 'json-ld'
  | 'og'
  | 'url-doi'
  | 'page-doi'
  | 'domain';

export interface PageIdentification extends PublicationQuery {
  pageUrl: string;
  via: IdentificationSignal[];
  isPdf: boolean;
}

export type MatchedBy = 'issn' | 'title' | 'url' | 'publisher' | 'doi';
export type EvidenceLevel = 'journal' | 'publisher' | 'article' | 'site';

export interface Evidence {
  sourceId: string;
  sourceName: string;
  kind: ListKind;
  level: EvidenceLevel;
  matchedBy: MatchedBy;
  date: string;
  dateLabel: string;
  subject?: string;
  text: string;
}

export type VerdictState = 'flagged' | 'disputed' | 'listed' | 'unknown';
export type VerdictReason = 'hijacked' | 'retracted' | 'disputed' | 'blacklisted' | 'whitelisted' | 'none';
export type VerdictColour = 'red' | 'amber' | 'green' | 'grey';
export type VerdictIcon = 'cross' | 'warning' | 'check' | 'question';

export interface Verdict {
  state: VerdictState;
  reason: VerdictReason;
  colour: VerdictColour;
  icon: VerdictIcon;
  label: string;
  summary: string;
  publisherLevel: boolean;
  matchedByText: boolean;
  evidence: Evidence[];
  notes: string[];
  journal?: { title: string; issns: string[]; publisher?: string };
}

export interface SourceToggles {
  enabled: string[];
  disabled: string[];
}

export interface EvaluateOptions {
  isSourceEnabled: (sourceId: string) => boolean;
  articleNotices?: ArticleNotice[];
  matchedByText?: boolean;
}

export interface ParsedCitation {
  text: string;
  authorsFamily: string[];
  year?: number;
  title?: string;
  journal?: string;
  doi?: string;
}

export interface CandidateWork {
  title?: string;
  years: number[];
  authorsFamily: string[];
}

export interface CandidateCheck {
  ok: boolean;
  score: number;
  titleScore: number;
  yearOk: boolean;
  authorOk: boolean;
}
