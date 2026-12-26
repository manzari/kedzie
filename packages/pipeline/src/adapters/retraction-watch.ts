import { normalizeDoi, type IndexNoticeRow, type NoticeKind } from '@kedzie/core';
import { readCsv } from '../csv.ts';
import type { FetchContext, SourceConfig, SourceData } from '../types.ts';
import { dateLabel, download, headerDate } from '../util.ts';

export const RW_URL = 'https://gitlab.com/crossref/retraction-watch-data/-/raw/main/retraction_watch.csv';

const NATURE: Record<string, NoticeKind> = {
  retraction: 'retraction',
  correction: 'correction',
  'expression of concern': 'expression-of-concern',
  reinstatement: 'reinstatement',
};

export function rwDate(s: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s.trim());
  if (!m) return null;
  return `${m[3]}-${m[1]!.padStart(2, '0')}-${m[2]!.padStart(2, '0')}`;
}

export async function retractionWatch(ctx: FetchContext, cfg: SourceConfig): Promise<SourceData> {
  const dl = await download(ctx, cfg.url ?? RW_URL, 'retraction_watch.csv');
  const date = headerDate(dl.lastModified, ctx.now);
  const rows: IndexNoticeRow[] = [];
  const seen = new Set<string>();
  for await (const r of readCsv(dl.path)) {
    const kind = NATURE[(r['RetractionNature'] ?? '').trim().toLowerCase()];
    const doi = normalizeDoi(r['OriginalPaperDOI'] ?? '');
    const d = rwDate(r['RetractionDate'] ?? '');
    if (!kind || !doi || !d) continue;
    const key = `${doi}|${kind}|${d}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push([doi, kind, d]);
  }
  return {
    meta: {
      id: 'retraction-watch',
      name: 'Retraction Watch',
      kind: 'notices',
      level: 'article',
      date,
      dateLabel: dateLabel(date),
      url: 'https://gitlab.com/crossref/retraction-watch-data',
      licence: 'CC0 (published by Crossref)',
      redistributable: true,
      defaultEnabled: true,
    },
    journals: [],
    publishers: [],
    hijacked: [],
    notices: rows,
  };
}
