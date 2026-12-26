import type { FetchContext, SourceConfig, SourceData } from '../types.ts';
import { isoDate } from '../util.ts';
import { localCsv } from './local.ts';

export async function kscien(ctx: FetchContext, cfg: SourceConfig): Promise<SourceData> {
  if (!cfg.csvPath) {
    throw new Error('kscien: no machine-readable export exists; set sources.kscien.csvPath to a local CSV (columns: Title, ISSN, Publisher, URL, Type)');
  }
  const d = await localCsv({
    name: 'kscien',
    displayName: 'Kscien list',
    path: cfg.csvPath,
    kind: 'blacklist',
    level: 'mixed',
    date: isoDate(ctx.now),
    licence: 'Terms not checked; local file only',
    url: 'https://kscien.org/non-recommended-journals-lists/',
    columns: {
      title: ['Title', 'Name', 'Journal', 'Publisher name'],
      issn: ['ISSN', 'pISSN'],
      eissn: ['eISSN'],
      publisher: ['Publisher'],
      url: ['URL', 'Website'],
      type: ['Type', 'Kind'],
    },
  }, 'kscien');
  return d;
}
