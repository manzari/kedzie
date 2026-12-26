// Usage: blacklist-coverage.mjs <index.json>. Evaluates 200 blacklist entries by their own identifiers. Target: >= 95% flagged or disputed.
import { readFileSync } from 'node:fs';
import { loadIndex, evaluate } from '@kedzie/core';
import { sample, report } from './lib.mjs';

const path = process.argv[2];
if (!path) { console.error('usage: blacklist-coverage.mjs <index.json>'); process.exit(2); }
const raw = JSON.parse(readFileSync(path, 'utf8'));
const index = loadIndex(raw);
const black = new Set(raw.sources.filter((s) => s.kind === 'blacklist').map((s) => s.id));
const entries = [
  ...raw.journals.filter((j) => j.sources.some((s) => black.has(s))).map((j) => ({ kind: 'journal', name: j.title, q: { issns: j.issns, journalTitle: j.title, url: j.urls[0] } })),
  ...raw.publishers.filter((p) => p.sources.some((s) => black.has(s))).map((p) => ({ kind: 'publisher', name: p.name, q: { publisher: p.name, url: p.urls[0] } })),
];
const picked = sample(entries, 200);
let hit = 0;
const misses = [];
for (const e of picked) {
  const v = evaluate(index, e.q, { isSourceEnabled: () => true });
  if (v.state === 'flagged' || v.state === 'disputed') hit++;
  else misses.push(`${e.kind}: ${e.name} -> ${v.state}`);
}
console.log(`Blacklist entries in index: ${entries.length}; sampled ${picked.length}`);
for (const m of misses.slice(0, 40)) console.log('MISS', m);
report('Blacklist coverage', picked.length ? (100 * hit) / picked.length : 0, 95, '%');
