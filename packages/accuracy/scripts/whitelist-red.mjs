// Usage: whitelist-red.mjs <index.json>. Evaluates 200 whitelisted journals with all sources on. Target: 0 red.
import { readFileSync } from 'node:fs';
import { loadIndex, evaluate } from '@kedzie/core';
import { sample, report } from './lib.mjs';

const path = process.argv[2];
if (!path) { console.error('usage: whitelist-red.mjs <index.json>'); process.exit(2); }
const raw = JSON.parse(readFileSync(path, 'utf8'));
const index = loadIndex(raw);
const white = new Set(raw.sources.filter((s) => s.kind === 'whitelist').map((s) => s.id));
const pool = raw.journals.filter((j) => j.sources.some((s) => white.has(s)));
const picked = sample(pool, 200);
const red = [];
const counts = { listed: 0, disputed: 0, flagged: 0, unknown: 0 };
for (const j of picked) {
  const v = evaluate(index, { issns: j.issns, journalTitle: j.title, url: j.urls[0] }, { isSourceEnabled: () => true });
  counts[v.state]++;
  if (v.colour === 'red') red.push({ title: j.title, issns: j.issns, reason: v.reason, evidence: v.evidence.map((e) => e.text) });
}
console.log(`Whitelisted journals in index: ${pool.length}; sampled ${picked.length}`);
console.log('States:', counts);
for (const r of red) console.log(`RED: ${r.title} [${r.issns.join(', ')}] ${r.reason}\n  ${r.evidence.join('\n  ')}`);
report('Wrong red flags', red.length, 0, '', false);
