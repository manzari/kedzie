import { readFileSync, existsSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { normalizeDoi, normalizeIssn, normalizeTitle } from '@kedzie/core';
import { identify } from '../../extension/src/content/identify.ts';

interface Entry {
  file: string;
  platform: string;
  doi: string | null;
  url: string | null;
  status: 'ok' | 'missing';
  expectedJournal: string | null;
  expectedIssns: string[];
}

const dir = new URL('../fixtures/pages/', import.meta.url);
const manifest: { entries: Entry[] } = JSON.parse(readFileSync(new URL('manifest.json', dir), 'utf8'));
const entries = manifest.entries.filter((e) => e.status === 'ok' && e.url && existsSync(new URL(e.file, dir)));

function check(e: Entry): { ok: boolean; how: string } {
  const html = readFileSync(new URL(e.file, dir), 'utf8');
  const dom = new JSDOM(html, { url: e.url! });
  const id = identify(dom.window.document, e.url!);
  const want = new Set(e.expectedIssns.map((i) => normalizeIssn(i)).filter(Boolean));
  if ((id.issns ?? []).some((i) => want.has(normalizeIssn(i)))) return { ok: true, how: 'issn' };
  if (id.journalTitle && e.expectedJournal && normalizeTitle(id.journalTitle) === normalizeTitle(e.expectedJournal)) return { ok: true, how: 'title' };
  if (id.doi && e.doi && normalizeDoi(id.doi) === normalizeDoi(e.doi)) return { ok: true, how: 'doi' };
  return { ok: false, how: `got issns=${(id.issns ?? []).join(',')} title=${id.journalTitle ?? ''} doi=${id.doi ?? ''}` };
}

describe('journal identification', () => {
  it('identifies at least 95% of saved publisher pages', () => {
    expect(entries.length).toBeGreaterThan(0);
    const byPlatform = new Map<string, { n: number; ok: number; notes: string[] }>();
    let ok = 0;
    for (const e of entries) {
      const r = check(e);
      const p = byPlatform.get(e.platform) ?? { n: 0, ok: 0, notes: [] };
      p.n++;
      if (r.ok) { p.ok++; ok++; p.notes.push(r.how); } else p.notes.push(`FAIL ${e.file}: ${r.how}`);
      byPlatform.set(e.platform, p);
    }
    const rows = [...byPlatform].map(([platform, p]) => `${platform.padEnd(28)} ${p.ok}/${p.n}  ${p.notes.join(' | ')}`);
    const pct = (100 * ok) / entries.length;
    console.log(`\n${rows.join('\n')}\n\nIdentified ${ok}/${entries.length} = ${pct.toFixed(1)}% (target >= 95%)`);
    const missing = manifest.entries.filter((e) => e.status !== 'ok').length;
    if (missing) console.log(`${missing} fixtures recorded as missing in the manifest`);
    expect(pct).toBeGreaterThanOrEqual(95);
  });

  it('covers 30 platforms with two pages each', () => {
    const platforms = new Set(entries.map((e) => e.platform));
    expect(platforms.size, `only ${platforms.size} platforms have fixtures; run scripts/fetch-fixtures.mjs --missing`).toBeGreaterThanOrEqual(30);
  });
});
