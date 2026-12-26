import type { ArticleNotice, NoticeKind, ResolvedWork } from '@kedzie/core';
import { normalizeIssn } from '@kedzie/core';
import { RateGate, crossrefLimits } from './gate.ts';
import type { CrossrefLimits } from './gate.ts';

export type Fetch = typeof fetch;

export interface UpstreamConfig {
  contactEmail: string;
  crossrefUrl?: string;
  ncbiUrl?: string;
}

export const CROSSREF_URL = 'https://api.crossref.org';
export const NCBI_URL = 'https://eutils.ncbi.nlm.nih.gov';

export class UpstreamError extends Error {
  service: string;
  status: number;

  constructor(service: string, status: number) {
    super(`${service} upstream error ${status}`);
    this.name = 'UpstreamError';
    this.service = service;
    this.status = status;
  }
}

const TIMEOUT_MS = 15_000;
const MAX_RETRY_WAIT_S = 5;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const asObj = (v: unknown): Record<string, any> => (v && typeof v === 'object' ? (v as Record<string, any>) : {});
const asArr = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

function issnList(vals: unknown[]): string[] {
  const out: string[] = [];
  for (const v of vals) {
    const n = typeof v === 'string' ? normalizeIssn(v) : null;
    if (n && !out.includes(n)) out.push(n);
  }
  return out;
}

function dateParts(v: unknown): { year?: number; date?: string } {
  const p = asArr(asObj(v)['date-parts'])[0];
  if (!Array.isArray(p) || typeof p[0] !== 'number') return {};
  const [y, m, d] = p as number[];
  const date = [y, m, d].filter((x) => typeof x === 'number').map((x, i) => (i ? String(x).padStart(2, '0') : String(x))).join('-');
  return { year: y, date };
}

const CROSSREF_KINDS: Record<string, NoticeKind> = {
  retraction: 'retraction',
  withdrawal: 'retraction',
  removal: 'retraction',
  expression_of_concern: 'expression-of-concern',
  correction: 'correction',
  erratum: 'correction',
  corrigendum: 'correction',
  addendum: 'correction',
  reinstatement: 'reinstatement',
};

export function crossrefNotices(message: Record<string, any>): ArticleNotice[] {
  const out: ArticleNotice[] = [];
  for (const u of asArr(message['updated-by'])) {
    const o = asObj(u);
    const kind = CROSSREF_KINDS[String(o.type ?? '').toLowerCase().replace(/-/g, '_')];
    if (!kind) continue;
    const n: ArticleNotice = { kind, sourceId: 'crossref', sourceName: 'Crossref' };
    const date = dateParts(o.updated).date;
    if (date) n.date = date;
    const doi = str(o.DOI);
    if (doi) {
      n.noticeDoi = doi.toLowerCase();
      n.url = `https://doi.org/${doi}`;
    }
    out.push(n);
  }
  return out;
}

export function mapCrossrefWork(doi: string, m: Record<string, any>, withNotices = true): ResolvedWork {
  const years: number[] = [];
  for (const k of ['issued', 'published-print', 'published-online']) {
    const y = dateParts(m[k]).year;
    if (y && !years.includes(y)) years.push(y);
  }
  const authorsFamily = asArr(m.author).map((a) => str(asObj(a).family)).filter((x): x is string => !!x);
  const work: ResolvedWork = {
    doi,
    issns: issnList([...asArr(m.ISSN), ...asArr(m['issn-type']).map((t) => asObj(t).value)]),
    years,
    authorsFamily,
    notices: withNotices ? crossrefNotices(m) : [],
    provider: 'crossref',
  };
  const title = str(asArr(m.title)[0]);
  if (title) work.title = title;
  const journal = str(asArr(m['container-title'])[0]);
  if (journal) work.journalTitle = journal;
  const publisher = str(m.publisher);
  if (publisher) work.publisher = publisher;
  const type = str(m.type);
  if (type) work.type = type;
  return work;
}

function pubmedYear(v: unknown): number | undefined {
  const y = Number(/^\d{4}/.exec(str(v) ?? '')?.[0]);
  return y || undefined;
}

export function mapPubmedSummary(pmid: string, r: Record<string, any>): ResolvedWork {
  const years: number[] = [];
  for (const k of ['pubdate', 'epubdate']) {
    const y = pubmedYear(r[k]);
    if (y && !years.includes(y)) years.push(y);
  }
  const authorsFamily = asArr(r.authors)
    .map((a) => asObj(a))
    .filter((a) => a.authtype === undefined || a.authtype === 'Author')
    .map((a) => str(a.name)?.split(/\s+/).slice(0, -1).join(' '))
    .filter((x): x is string => !!x);
  const doi = str(asArr(r.articleids).map(asObj).find((i) => i.idtype === 'doi')?.value)?.toLowerCase() ?? '';
  const work: ResolvedWork = {
    doi,
    pmid,
    issns: issnList([r.issn, r.essn]),
    years,
    authorsFamily,
    notices: [],
    provider: 'pubmed',
  };
  const title = str(r.title);
  if (title) work.title = title;
  const journal = str(r.fulljournalname) ?? str(r.source);
  if (journal) work.journalTitle = journal;
  const types = asArr(r.pubtype).map((t) => String(t));
  if (types.includes('Retracted Publication')) {
    work.notices.push({ kind: 'retraction', sourceId: 'pubmed', sourceName: 'PubMed', url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/` });
  }
  return work;
}

const CROSSREF_SELECT = 'DOI,title,type,publisher,container-title,ISSN,issn-type,issued,published-print,published-online,author,updated-by';

export class Upstream {
  private single: RateGate;
  private list: RateGate;
  private ncbi: RateGate;
  private cfg: UpstreamConfig;
  private fetchImpl: Fetch;
  private crossref: string;
  private ncbiBase: string;

  constructor(
    cfg: UpstreamConfig,
    fetchImpl: Fetch = (...a) => fetch(...a),
    limits: CrossrefLimits = crossrefLimits(!!cfg.contactEmail),
    ncbiPerSecond = 3,
  ) {
    this.cfg = cfg;
    this.fetchImpl = fetchImpl;
    this.crossref = cfg.crossrefUrl || CROSSREF_URL;
    this.ncbiBase = cfg.ncbiUrl || NCBI_URL;
    this.single = new RateGate(limits.single.concurrency, limits.single.perSecond);
    this.list = new RateGate(limits.list.concurrency, limits.list.perSecond);
    this.ncbi = new RateGate(1, ncbiPerSecond);
  }

  private async getJson(service: string, url: string, retry = true): Promise<{ status: number; json: any }> {
    const res = await this.fetchImpl(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (res.status === 429 && retry) {
      const wait = Math.min(Number(res.headers.get('retry-after')) || 1, MAX_RETRY_WAIT_S);
      await sleep(wait * 1000);
      return this.getJson(service, url, false);
    }
    if (res.status === 404) return { status: 404, json: null };
    if (!res.ok) throw new UpstreamError(service, res.status);
    return { status: res.status, json: await res.json() };
  }

  private mailto(): string {
    return this.cfg.contactEmail ? `&mailto=${encodeURIComponent(this.cfg.contactEmail)}` : '';
  }

  /** Crossref work, or null on 404. */
  async crossrefWork(doi: string): Promise<ResolvedWork | null> {
    const path = doi.split('/').map(encodeURIComponent).join('/');
    const { json } = await this.single.run(() =>
      this.getJson('crossref', `${this.crossref}/works/${path}?${this.mailto().slice(1)}`),
    );
    if (!json) return null;
    const m = asObj(asObj(json).message);
    return mapCrossrefWork(doi, m);
  }

  /** Up to 50 DOIs per call through the list endpoint. DOIs absent from the map were not found. */
  async crossrefBatch(dois: string[]): Promise<Map<string, ResolvedWork>> {
    const usable = dois.filter((d) => !d.includes(','));
    const out = new Map<string, ResolvedWork>();
    if (!usable.length) return out;
    const filter = usable.map((d) => `doi:${encodeURIComponent(d)}`).join(',');
    const url =
      `${this.crossref}/works?filter=${filter}&rows=${usable.length}` +
      `&select=${CROSSREF_SELECT}${this.mailto()}`;
    const { json } = await this.list.run(() => this.getJson('crossref', url));
    for (const item of asArr(asObj(asObj(json).message).items)) {
      const doi = str(asObj(item).DOI)?.toLowerCase();
      if (doi && usable.includes(doi)) out.set(doi, mapCrossrefWork(doi, asObj(item)));
    }
    return out;
  }

  async crossrefMatch(text: string): Promise<Record<string, any> | null> {
    const url =
      `${this.crossref}/works?query.bibliographic=${encodeURIComponent(text)}&rows=3` +
      `&select=${CROSSREF_SELECT}${this.mailto()}`;
    const { json } = await this.list.run(() => this.getJson('crossref', url));
    const items = asArr(asObj(asObj(json).message).items);
    return items.length ? asObj(items[0]) : null;
  }

  /** Up to 100 PMIDs per call. PMIDs absent from the map were not found. */
  async pubmedBatch(pmids: string[]): Promise<Map<string, ResolvedWork>> {
    const out = new Map<string, ResolvedWork>();
    if (!pmids.length) return out;
    let url = `${this.ncbiBase}/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=${pmids.join(',')}`;
    if (this.cfg.contactEmail) url += `&tool=kedzie&email=${encodeURIComponent(this.cfg.contactEmail)}`;
    const { json } = await this.ncbi.run(() => this.getJson('pubmed', url));
    const root = asObj(json);
    if (root.error) throw new UpstreamError('pubmed', 502);
    const result = asObj(root.result);
    for (const pmid of pmids) {
      const r = asObj(result[pmid]);
      if (r.uid === pmid && !r.error) out.set(pmid, mapPubmedSummary(pmid, r));
    }
    return out;
  }
}
