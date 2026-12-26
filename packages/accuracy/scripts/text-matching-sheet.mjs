// Extracts up to 500 reference strings from fixtures/citations, matches them with the extension's lookup code (Crossref), writes sets/text-matching-sheet.csv for human labelling.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { looksLikeCitation } from '@kedzie/core';
import { match, rel, sample } from './lib.mjs';

const dir = rel('../fixtures/citations/');
const manifest = JSON.parse(readFileSync(new URL('manifest.json', dir), 'utf8'));
const items = [];
for (const e of manifest.entries.filter((x) => x.status === 'ok')) {
  const doc = new JSDOM(readFileSync(new URL(e.file, dir), 'utf8')).window.document;
  const nodes = doc.querySelectorAll('li, p, cite, .reference-text, .gs_a');
  const seen = new Set();
  for (const n of nodes) {
    if (n.querySelector('li, p')) continue;
    const text = (n.textContent || '').replace(/\s+/g, ' ').trim();
    if (text.length > 1000 || seen.has(text) || !looksLikeCitation(text)) continue;
    seen.add(text);
    items.push({ file: e.file, text });
  }
}
const picked = sample(items, 500).sort((a, b) => a.file.localeCompare(b.file));
const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
const rows = [['id', 'file', 'citation', 'matched_doi', 'matched_title', 'score', 'correct'].join(',')];
let matched = 0;
for (let i = 0; i < picked.length; i += 50) {
  const batch = picked.slice(i, i + 50);
  const results = await match(batch.map((b) => b.text));
  batch.forEach((b, k) => {
    const m = results[k];
    if (m) matched++;
    rows.push([i + k + 1, q(b.file), q(b.text), q(m?.doi), q(m?.work?.title), m ? m.score.toFixed(2) : '', ''].join(','));
  });
}
writeFileSync(rel('../sets/text-matching-sheet.csv'), rows.join('\n') + '\n');
console.log(`${picked.length} citations, ${matched} matched. Fill the "correct" column (y/n) for rows with a matched_doi.`);
