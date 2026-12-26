// Reads the labelled sets/text-matching-sheet.csv (or argv[2]). Target: precision >= 95% over shown (matched) rows.
import { readFileSync } from 'node:fs';
import { rel, report } from './lib.mjs';

function parseCsv(s) {
  const rows = [];
  let row = [], cell = '', inQ = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQ) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') inQ = false; else cell += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const text = readFileSync(process.argv[2] ?? rel('../sets/text-matching-sheet.csv'), 'utf8');
const [head, ...body] = parseCsv(text);
const col = (n) => head.indexOf(n);
let yes = 0, no = 0, unlabelled = 0, shown = 0;
for (const r of body) {
  if (!r[col('matched_doi')]) continue;
  shown++;
  const v = (r[col('correct')] || '').trim().toLowerCase();
  if (['y', 'yes', '1', 'true'].includes(v)) yes++;
  else if (['n', 'no', '0', 'false'].includes(v)) no++;
  else unlabelled++;
}
console.log(`Shown markers: ${shown}; correct ${yes}; wrong ${no}; unlabelled ${unlabelled}`);
if (unlabelled) { console.log('FAIL: label every matched row first'); process.exit(2); }
report('Text matching precision', yes + no ? (100 * yes) / (yes + no) : 0, 95, '%');
