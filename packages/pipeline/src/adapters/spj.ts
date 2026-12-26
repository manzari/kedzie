import { urlKey, type IndexHijacked } from '@kedzie/core';
import { readCsv } from '../csv.ts';
import type { FetchContext, RawJournal, RawPublisher, SourceConfig, SourceData } from '../types.ts';
import { download } from '../util.ts';

export const SPJ_BASE = 'https://raw.githubusercontent.com/stop-predatory-journals/stop-predatory-journals.github.io/master/_data/';
export const SPJ_DATE = '2017-05-07';

const key = (u: string | undefined): string | null => {
  const s = u?.trim();
  if (!s) return null;
  return urlKey(/^https?:/i.test(s) ? s : `https://${s}`);
};

export async function spj(ctx: FetchContext, cfg: SourceConfig): Promise<SourceData> {
  const base = cfg.url ?? SPJ_BASE;
  const [j, p, h] = await Promise.all(
    ['journals', 'publishers', 'hijacked'].map((f) => download(ctx, `${base}${f}.csv`, `spj-${f}.csv`)),
  );
  const journals: RawJournal[] = [];
  for await (const r of readCsv(j!.path)) {
    const title = r.name?.trim();
    if (!title) continue;
    const u = key(r.url);
    journals.push({ title, issns: [], ...(u ? { urls: [u] } : {}) });
  }
  const publishers: RawPublisher[] = [];
  for await (const r of readCsv(p!.path)) {
    const name = r.name?.trim();
    if (!name) continue;
    const u = key(r.url);
    publishers.push({ name, ...(u ? { urls: [u] } : {}) });
  }
  const hijacked: IndexHijacked[] = [];
  const seen = new Set<string>();
  for await (const r of readCsv(h!.path)) {
    const title = (r.authentic || r.hijacked || '').trim();
    for (const raw of [r.hijackedurl, r.althijackedurl]) {
      const u = key(raw)?.split('/')[0];
      if (!u || !title || seen.has(u)) continue;
      seen.add(u);
      hijacked.push({ url: u, title, source: 'spj' });
    }
  }
  return {
    meta: {
      id: 'spj',
      name: 'SPJ list',
      kind: 'blacklist',
      level: 'mixed',
      date: SPJ_DATE,
      dateLabel: '2017 snapshot',
      url: 'https://github.com/stop-predatory-journals/stop-predatory-journals.github.io',
      licence: "MIT (Stop Predatory Journals project); community list derived from Beall's list, data last changed May 2017",
      redistributable: true,
      defaultEnabled: false,
    },
    journals,
    publishers,
    hijacked,
    notices: [],
  };
}
