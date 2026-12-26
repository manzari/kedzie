import { extractIssns, type IndexHijacked } from '@kedzie/core';
import { readCsv, type Row } from '../csv.ts';
import type { FetchContext, SourceConfig, SourceData } from '../types.ts';
import { dateLabel, download, isoDate } from '../util.ts';
import { urlKey } from '@kedzie/core';

export const HIJACKED_SHEET = 'https://docs.google.com/spreadsheets/d/1ak985WGOgGbJRJbZFanoktAN_UFeExpE/export?format=csv';

const col = (row: Row, re: RegExp, not?: RegExp): string => {
  for (const k of Object.keys(row)) if (re.test(k) && !(not && not.test(k)) && row[k]?.trim()) return row[k]!.trim();
  return '';
};

export function parseHijackedRow(r: Row): IndexHijacked[] {
  const urlCell = col(r, /url|website|link|domain/i, /original/i);
  const cloneTitle = col(r, /hijacked.*(title|journal)|^journal/i, /original/i);
  const original = col(r, /original.*(title|journal)/i) || cloneTitle;
  const issns = extractIssns([col(r, /original.*issn/i), col(r, /issn/i, /original/i)].join(' '));
  const out: IndexHijacked[] = [];
  for (const m of urlCell.matchAll(/(?:https?:\/\/)?[a-z0-9][a-z0-9.-]*\.[a-z]{2,}[^\s,;]*/gi)) {
    const key = urlKey(/^https?:/i.test(m[0]) ? m[0] : `https://${m[0]}`);
    if (key && original) out.push({ url: key, title: original, ...(issns.length ? { issns } : {}), source: 'hijacked' });
  }
  return out;
}

export async function hijacked(ctx: FetchContext, cfg: SourceConfig): Promise<SourceData> {
  let path = cfg.csvPath;
  if (!path) path = (await download(ctx, cfg.url ?? HIJACKED_SHEET, 'hijacked.csv')).path;
  const rows: IndexHijacked[] = [];
  const seen = new Set<string>();
  for await (const r of readCsv(path)) {
    for (const h of parseHijackedRow(r)) {
      if (seen.has(h.url)) continue;
      seen.add(h.url);
      rows.push(h);
    }
  }
  const date = isoDate(ctx.now);
  return {
    meta: {
      id: 'hijacked',
      name: 'Hijacked Journal Checker',
      kind: 'hijacked',
      level: 'site',
      date,
      dateLabel: dateLabel(date),
      url: 'https://retractionwatch.com/the-retraction-watch-hijacked-journal-checker/',
      licence: 'No licence stated; permission from Retraction Watch required before redistribution',
      redistributable: false,
      defaultEnabled: false,
    },
    journals: [],
    publishers: [],
    hijacked: rows,
    notices: [],
  };
}
