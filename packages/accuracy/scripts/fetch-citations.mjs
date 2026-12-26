// Fetches the citation fixtures into fixtures/citations and records the DOIs found on each page.
import { writeFile, mkdir } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { extractDois } from '@kedzie/core';
import { sanitize } from './lib-sanitize.mjs';
import { sleep } from './lib.mjs';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const PAGES = [
  { file: 'wikipedia-ketogenic-diet.html', kind: 'wikipedia article with long reference list', url: 'https://en.wikipedia.org/wiki/Ketogenic_diet' },
  { file: 'wikipedia-intermittent-fasting.html', kind: 'wikipedia article with long reference list', url: 'https://en.wikipedia.org/wiki/Intermittent_fasting' },
  { file: 'wikipedia-crispr-gene-editing.html', kind: 'wikipedia article with long reference list', url: 'https://en.wikipedia.org/wiki/CRISPR_gene_editing' },
  { file: 'wikipedia-alzheimers-disease.html', kind: 'wikipedia article with long reference list', url: 'https://en.wikipedia.org/wiki/Alzheimer%27s_disease' },
  { file: 'wikipedia-dark-matter.html', kind: 'wikipedia article with long reference list', url: 'https://en.wikipedia.org/wiki/Dark_matter' },
  { file: 'wikipedia-microplastics.html', kind: 'wikipedia article with long reference list', url: 'https://en.wikipedia.org/wiki/Microplastics' },
  { file: 'wikipedia-vitamin-d.html', kind: 'wikipedia article with long reference list', url: 'https://en.wikipedia.org/wiki/Vitamin_D' },
  { file: 'pubmed-search.html', kind: 'pubmed search results', url: 'https://pubmed.ncbi.nlm.nih.gov/?term=intermittent+fasting+randomized+controlled+trial' },
  { file: 'scholar-search.html', kind: 'google scholar results', url: 'https://scholar.google.com/scholar?q=intermittent+fasting+randomized+trial' },
  { file: 'news-conversation.html', kind: 'news article linking to studies', url: 'https://theconversation.com/a-brief-history-of-the-food-pyramid-and-its-many-false-starts-295690' },
];
const dir = new URL('../fixtures/citations/', import.meta.url).pathname;
await mkdir(dir, { recursive: true });
const today = new Date().toISOString().slice(0, 10);
const bad = /captcha|unusual traffic|just a moment|access denied|before you continue|sorry|verifying/i;
const get = async (u) => {
  try {
    const r = await fetch(u, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' }, redirect: 'follow', signal: AbortSignal.timeout(30000) });
    return { status: r.status, html: await r.text() };
  } catch (e) { return { status: 0, html: '' }; }
};
// Drops Wikipedia chrome and bulky non-reference blocks so the sanitizer's size cap keeps the reference list.
function pruneWikipedia(html) {
  const doc = new JSDOM(html).window.document;
  doc.querySelectorAll('.navbox, .infobox, .sidebar, .metadata, .thumb, figure, .mw-editsection, .hatnote, .vector-header-container, .vector-column-start, .vector-column-end, .mw-footer, .catlinks, #p-lang-btn, table:not(.references)').forEach((e) => e.remove());
  doc.querySelectorAll('sup.reference, style, link, script:not([type="application/ld+json"])').forEach((e) => e.remove());
  const content = doc.querySelector('#mw-content-text');
  if (content) doc.body.replaceChildren(doc.querySelector('h1') ?? '', content);
  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}

const entries = [];
for (const p of PAGES) {
  let r = await get(p.url);
  let via = 'live';
  if (r.status !== 200 || r.html.length < 3000 || bad.test((r.html.match(/<title[^>]*>([^<]*)/i) || [])[1] || '')) {
    const note = `live: HTTP ${r.status} or challenge page`;
    await sleep(2000);
    r = await get(`https://web.archive.org/web/2025id_/${p.url}`);
    via = 'wayback';
    if (r.status !== 200 || r.html.length < 3000 || bad.test((r.html.match(/<title[^>]*>([^<]*)/i) || [])[1] || '')) {
      entries.push({ file: p.file, kind: p.kind, url: p.url, status: 'missing', reason: `${note}; wayback HTTP ${r.status}`, dois: [] });
      console.log('MISSING', p.file);
      continue;
    }
  }
  const html = sanitize(/wikipedia\.org/.test(p.url) ? pruneWikipedia(r.html) : r.html, p.url, 980 * 1000);
  await writeFile(dir + p.file, html);
  const doc = new JSDOM(html).window.document;
  const text = [...doc.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')).join('\n') + '\n' + (doc.body?.textContent ?? '');
  const dois = extractDois(text);
  entries.push({ file: p.file, kind: p.kind, url: p.url, status: 'ok', fetchedVia: via, fetchDate: today, bytes: Buffer.byteLength(html), dois });
  console.log('OK', via, p.file, Buffer.byteLength(html), dois.length, 'DOIs');
  await sleep(3000);
}
await writeFile(dir + 'manifest.json', JSON.stringify({ entries }, null, 2) + '\n');
