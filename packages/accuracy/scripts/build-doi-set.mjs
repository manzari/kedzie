// Samples 1,000 journal-article DOIs from Crossref across publication years into sets/dois-1000.json.
import { writeFileSync } from 'node:fs';
import { sleep, rel } from './lib.mjs';

const mailto = process.env.CONTACT_EMAIL ? `&mailto=${encodeURIComponent(process.env.CONTACT_EMAIL)}` : '';
const ranges = [[1995, 2004], [2005, 2008], [2009, 2012], [2013, 2015], [2016, 2017], [2018, 2019], [2020, 2021], [2022, 2022], [2023, 2024], [2025, 2026]];
const seen = new Map();

async function call(from, to) {
  const f = `type:journal-article,from-pub-date:${from},until-pub-date:${to}`;
  const url = `https://api.crossref.org/works?sample=100&filter=${f}&select=DOI,container-title,publisher,issued${mailto}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'kedzie-accuracy/0.1' } });
  if (!res.ok) throw new Error(`Crossref HTTP ${res.status}`);
  for (const w of (await res.json()).message.items) {
    const doi = w.DOI.toLowerCase();
    if (!seen.has(doi)) seen.set(doi, { doi, journal: (w['container-title'] || [])[0] || null, publisher: w.publisher || null, year: w.issued?.['date-parts']?.[0]?.[0] ?? null });
  }
}

for (const [from, to] of ranges) {
  await call(from, to);
  await sleep(1500);
}
for (let i = 0; seen.size < 1000 && i < 5; i++) {
  await call(1995, 2026);
  await sleep(1500);
}
const items = [...seen.values()].slice(0, 1000);
writeFileSync(rel('../sets/dois-1000.json'), JSON.stringify({ generatedAt: new Date().toISOString(), count: items.length, items }, null, 1) + '\n');
console.log(`Saved ${items.length} DOIs from ${new Set(items.map((i) => i.publisher)).size} publishers`);
