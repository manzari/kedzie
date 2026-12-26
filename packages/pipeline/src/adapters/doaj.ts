import { normalizeIssn } from '@kedzie/core';
import { readCsv, pick } from '../csv.ts';
import type { FetchContext, SourceConfig, SourceData } from '../types.ts';
import { dateLabel, download, isoDate } from '../util.ts';

export const DOAJ_URL = 'https://doaj.org/csv';

export function issnList(...vals: string[]): string[] {
  const out: string[] = [];
  for (const v of vals) {
    for (const part of v.split(/[;,|\s]+/)) {
      const n = normalizeIssn(part);
      if (n && !out.includes(n)) out.push(n);
    }
  }
  return out;
}

export async function doaj(ctx: FetchContext, cfg: SourceConfig): Promise<SourceData> {
  const url = cfg.url ?? DOAJ_URL;
  const dl = await download(ctx, url, 'doaj.csv');
  const m = /_(\d{4})(\d{2})(\d{2})_/.exec(dl.finalUrl);
  const date = m ? `${m[1]}-${m[2]}-${m[3]}` : isoDate(ctx.now);
  const journals: SourceData['journals'] = [];
  for await (const r of readCsv(dl.path)) {
    const title = pick(r, 'Journal title');
    if (!title) continue;
    const alt = pick(r, 'Alternative title');
    journals.push({
      title,
      altTitles: alt ? [alt] : [],
      issns: issnList(pick(r, 'Journal ISSN (print version)'), pick(r, 'Journal EISSN (online version)')),
      urls: [pick(r, 'Journal URL')].filter(Boolean),
      publisher: pick(r, 'Publisher') || undefined,
    });
  }
  return {
    meta: {
      id: 'doaj',
      name: 'DOAJ',
      kind: 'whitelist',
      level: 'journal',
      date,
      dateLabel: dateLabel(date),
      url: 'https://doaj.org/',
      licence: 'CC0 (DOAJ terms, journal metadata)',
      redistributable: true,
      defaultEnabled: true,
    },
    journals,
    publishers: [],
    hijacked: [],
    notices: [],
  };
}
