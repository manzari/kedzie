import { extractIssns } from '@kedzie/core';
import { pick, readCsv } from '../csv.ts';
import type { LocalListConfig, SourceData } from '../types.ts';
import { dateLabel } from '../util.ts';

export async function localCsv(cfg: LocalListConfig, id = `local-${cfg.name}`): Promise<SourceData> {
  const c = cfg.columns;
  const data: SourceData = {
    meta: {
      id,
      name: cfg.displayName ?? cfg.name,
      kind: cfg.kind,
      level: cfg.level,
      date: cfg.date,
      dateLabel: dateLabel(cfg.date),
      url: cfg.url ?? '',
      licence: cfg.licence,
      redistributable: false,
      defaultEnabled: false,
    },
    journals: [],
    publishers: [],
    hijacked: [],
    notices: [],
  };
  for await (const r of readCsv(cfg.path)) {
    const title = pick(r, c.title);
    if (!title) continue;
    const url = pick(r, c.url);
    const urls = url ? [url] : [];
    const type = pick(r, c.type);
    const asPublisher = cfg.level === 'publisher' || (cfg.level === 'mixed' && /publisher/i.test(type));
    if (asPublisher) {
      data.publishers.push({ name: title, urls });
      continue;
    }
    const alt = pick(r, c.altTitle);
    data.journals.push({
      title,
      altTitles: alt ? [alt] : [],
      issns: extractIssns([pick(r, c.issn), pick(r, c.eissn)].join(' ')),
      urls,
      publisher: pick(r, c.publisher) || undefined,
    });
  }
  return data;
}
