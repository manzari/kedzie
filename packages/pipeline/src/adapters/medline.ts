import { readFile } from 'node:fs/promises';
import type { FetchContext, RawJournal, SourceConfig, SourceData } from '../types.ts';
import { dateLabel, download, headerDate, isoDate } from '../util.ts';
import { issnList } from './doaj.ts';

export const MEDLINE_URL = 'https://ftp.ncbi.nlm.nih.gov/pubmed/J_Medline.txt';
export const EUTILS = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';
const BATCH = 200;

export interface MedlineEntry extends RawJournal {
  nlmId?: string;
}

export function parseMedline(text: string): MedlineEntry[] {
  const out: MedlineEntry[] = [];
  for (const block of text.split(/^-{20,}\s*$/m)) {
    const f: Record<string, string> = {};
    for (const line of block.split(/\r?\n/)) {
      const i = line.indexOf(': ');
      if (i > 0) f[line.slice(0, i).trim()] = line.slice(i + 2).trim();
    }
    let title = f['JournalTitle'];
    if (!title) continue;
    const alts: string[] = [];
    const br = /^\[([^\]]+)\]\s*(.+)$/.exec(title);
    if (br) {
      alts.push(br[1]!);
      title = br[2]!;
    }
    for (const a of [f['MedAbbr'], f['IsoAbbr']]) if (a && !alts.includes(a)) alts.push(a);
    out.push({ title, altTitles: alts, issns: issnList(f['ISSN (Print)'] ?? '', f['ISSN (Online)'] ?? ''), nlmId: f['NlmId'] });
  }
  return out;
}

const unescapeXml = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

export interface CatalogRecord {
  nlmId: string;
  title: string;
  medlineTa?: string;
  issns: string[];
}

export function parseCatalog(xml: string): CatalogRecord[] {
  const out: CatalogRecord[] = [];
  for (const rec of xml.split('<NLMCatalogRecord ').slice(1)) {
    const src = /<IndexingSourceName[^>]*IndexingStatus="Currently-indexed"[^>]*>MEDLINE</.test(rec);
    const nlmId = /<NlmUniqueID>([^<]+)</.exec(rec)?.[1];
    const title = /<TitleMain>\s*<Title[^>]*>([^<]+)</.exec(rec)?.[1];
    if (!src || !nlmId || !title) continue;
    const ta = /<MedlineTA>([^<]+)</.exec(rec)?.[1];
    const issns = [...rec.matchAll(/<ISSN[^>]*ValidYN="Y"[^>]*>([^<]+)</g)].map((m) => m[1]!);
    out.push({ nlmId, title: unescapeXml(title).replace(/\s*[./]+$/, '').trim(), medlineTa: ta ? unescapeXml(ta) : undefined, issns: issnList(...issns) });
  }
  return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function currentlyIndexed(ctx: FetchContext, cfg: SourceConfig): Promise<CatalogRecord[]> {
  const email = process.env['CONTACT_EMAIL'];
  const extra = email ? `&tool=kedzie&email=${encodeURIComponent(email)}` : '';
  const base = cfg.url ?? EUTILS;
  const s = await download(ctx, `${base}/esearch.fcgi?db=nlmcatalog&term=currentlyindexed%5BAll%5D&retmax=10000&retmode=json${extra}`, 'nlm-esearch.json');
  const res = JSON.parse(await readFile(s.path, 'utf8')).esearchresult as { count: string; idlist: string[] };
  const ids = res.idlist ?? [];
  if (Number(res.count) > ids.length) throw new Error(`NLM esearch returned ${ids.length} of ${res.count} ids`);
  const out: CatalogRecord[] = [];
  for (let i = 0; i < ids.length; i += BATCH) {
    await sleep(ctx.paceMs ?? 400);
    const d = await download(ctx, `${base}/efetch.fcgi?db=nlmcatalog&id=${ids.slice(i, i + BATCH).join(',')}&retmode=xml${extra}`, 'nlm-efetch.xml');
    out.push(...parseCatalog(await readFile(d.path, 'utf8')));
  }
  return out;
}

export async function medline(ctx: FetchContext, cfg: SourceConfig): Promise<SourceData> {
  const dl = await download(ctx, MEDLINE_URL, 'J_Medline.txt');
  const byNlm = new Map<string, MedlineEntry>();
  for (const e of parseMedline(await readFile(dl.path, 'utf8'))) if (e.nlmId) byNlm.set(e.nlmId, e);
  const journals: RawJournal[] = [];
  for (const c of await currentlyIndexed(ctx, cfg)) {
    const e = byNlm.get(c.nlmId);
    const alts = [...(e?.altTitles ?? [])];
    if (c.medlineTa && !alts.includes(c.medlineTa)) alts.push(c.medlineTa);
    journals.push({ title: e?.title ?? c.title, altTitles: alts, issns: [...new Set([...(e?.issns ?? []), ...c.issns])] });
  }
  const date = headerDate(dl.lastModified, ctx.now) || isoDate(ctx.now);
  return {
    meta: {
      id: 'medline',
      name: 'MEDLINE',
      kind: 'whitelist',
      level: 'journal',
      date,
      dateLabel: dateLabel(date),
      url: 'https://www.nlm.nih.gov/medline/medline_journals.html',
      licence: 'NLM Catalog data via NCBI E-utilities and FTP, free to use; NLM terms and conditions apply, no redistribution licence stated',
      redistributable: true,
      defaultEnabled: true,
    },
    journals,
    publishers: [],
    hijacked: [],
    notices: [],
  };
}
