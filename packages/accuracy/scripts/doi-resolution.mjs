// Resolves sets/dois-1000.json with the extension's lookup code (Crossref, 50 DOIs per request). Target: >= 98% resolved to a journal.
import { readJson, rel, resolve, report } from './lib.mjs';

const set = readJson(rel('../sets/dois-1000.json'));
const dois = set.items.map((i) => i.doi.toLowerCase());
let resolved = 0;
const failed = [];
for (let i = 0; i < dois.length; i += 100) {
  const batch = dois.slice(i, i + 100);
  const results = await resolve(batch);
  for (const d of batch) {
    const w = results[d];
    if (w && (w.journalTitle || (w.issns && w.issns.length))) resolved++;
    else failed.push(d);
  }
  console.log(`batch ${i / 100 + 1}: cumulative resolved ${resolved}/${Math.min(i + 100, dois.length)}`);
}
console.log(`unresolved: ${failed.length}`);
if (failed.length) console.log(failed.slice(0, 30).join('\n'));
report('DOI resolution', (100 * resolved) / dois.length, 98, '%');
