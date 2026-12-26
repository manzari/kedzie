import { readFile } from 'node:fs/promises';
import { parse } from 'node-html-parser';
import type { FetchContext, RawJournal, RawPublisher, SourceConfig, SourceData } from '../types.ts';
import { download } from '../util.ts';

export const BEALLS_PUBLISHERS = 'https://web.archive.org/web/20170118114907id_/https://scholarlyoa.com/publishers/';
export const BEALLS_JOURNALS = 'https://web.archive.org/web/20170118050254id_/https://scholarlyoa.com/individual-journals/';

export interface BeallItem {
  name: string;
  url?: string;
}

function cleanHref(h: string | undefined): string | undefined {
  if (!h) return undefined;
  const m = /^(?:https?:\/\/web\.archive\.org)?\/web\/\d+(?:[a-z]{2}_)?\/(https?:.*)$/i.exec(h);
  const u = m ? m[1]! : h;
  if (!/^https?:\/\//i.test(u) || /scholarlyoa\.com|archive\.org/i.test(u)) return undefined;
  return u;
}

export function parseBeallList(html: string): BeallItem[] {
  const root = parse(html);
  const scope = root.querySelector('.entry-content') ?? root.querySelector('article') ?? root;
  const out: BeallItem[] = [];
  for (const li of scope.querySelectorAll('li')) {
    if (li.querySelector('li')) continue;
    const name = li.text.replace(/\s+/g, ' ').trim();
    if (!name || name.length > 200) continue;
    const url = cleanHref(li.querySelector('a')?.getAttribute('href'));
    out.push(url ? { name, url } : { name });
  }
  return out;
}

export async function bealls(ctx: FetchContext, cfg: SourceConfig): Promise<SourceData> {
  const pub = await download(ctx, cfg.url ?? BEALLS_PUBLISHERS, 'bealls-publishers.html', { reuse: true, retries: 6 });
  const jou = await download(ctx, BEALLS_JOURNALS, 'bealls-journals.html', { reuse: true, retries: 6 });
  const publishers: RawPublisher[] = parseBeallList(await readFile(pub.path, 'utf8')).map((i) => ({
    name: i.name,
    urls: i.url ? [i.url] : [],
  }));
  const journals: RawJournal[] = parseBeallList(await readFile(jou.path, 'utf8')).map((i) => ({
    title: i.name,
    issns: [],
    urls: i.url ? [i.url] : [],
  }));
  return {
    meta: {
      id: 'bealls',
      name: "Beall's archive",
      kind: 'blacklist',
      level: 'mixed',
      date: '2017-01-18',
      dateLabel: '2017 snapshot',
      url: 'https://web.archive.org/web/20170118114907/https://scholarlyoa.com/publishers/',
      licence: 'No licence; archived third-party list, subjective criteria',
      redistributable: false,
      defaultEnabled: false,
    },
    journals,
    publishers,
    hijacked: [],
    notices: [],
  };
}
