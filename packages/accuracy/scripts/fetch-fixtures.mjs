// Usage: dnode node scripts/fetch-fixtures.mjs [--source commoncrawl] [--no-swap] [--no-wayback] [--missing] [platform ...]  (fetches page fixtures listed in scripts/platforms.mjs)
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const pexec = promisify(execFile);
import { sanitize } from './lib-sanitize.mjs';
import { PLATFORMS } from './platforms.mjs';
import { listCrawls, stats, findRecord, fetchRecord, variants, captureStamp } from './lib-commoncrawl.mjs';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const MAILTO = process.env.CONTACT_EMAIL ? `&mailto=${encodeURIComponent(process.env.CONTACT_EMAIL)}` : '';
const MAX = 290 * 1024;
const dir = new URL('../fixtures/pages/', import.meta.url).pathname;
const manifestPath = dir + 'manifest.json';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const today = new Date().toISOString().slice(0, 10);

const args = process.argv.slice(2);
const noWayback = args.includes('--no-wayback');
const onlyMissing = args.includes('--missing');
const srcIdx = args.indexOf('--source');
const source = srcIdx >= 0 ? args[srcIdx + 1] : 'live';
const noSwap = args.includes('--no-swap');
const only = new Set(args.filter((a, i) => !a.startsWith('--') && i !== srcIdx + 1));
await mkdir(dir, { recursive: true });
const manifest = existsSync(manifestPath) ? JSON.parse(await readFile(manifestPath, 'utf8')) : { entries: [] };

async function crossref(doi) {
  const r = await fetch(`https://api.crossref.org/works/${doi}?${MAILTO.slice(1)}`, { headers: { 'User-Agent': 'kedzie-accuracy/0.1' } });
  if (!r.ok) return null;
  const m = (await r.json()).message;
  return { title: (m['container-title'] || [])[0], issns: m.ISSN || [], doi: m.DOI.toLowerCase(), publisher: m.publisher, primaryUrl: m.resource?.primary?.URL, url: m.URL };
}

async function resolveUrl(doi) {
  let url = `https://doi.org/${doi}`;
  for (let i = 0; i < 3; i++) {
    let r;
    try { r = await fetch(url, { redirect: 'manual', headers: { 'User-Agent': UA } }); } catch { break; }
    const loc = r.headers.get('location');
    if (r.status < 300 || r.status >= 400 || !loc) break;
    url = new URL(loc, url).href;
    if (!/linkinghub|doi\.org/.test(new URL(url).host)) break;
  }
  return url;
}

const blocked = /captcha|just a moment|access denied|attention required|request blocked|enable javascript and cookies|pardon our interruption/i;
function usable(html) {
  if (!html || html.length < 3000) return false;
  const hasMeta = /(name|property)=["'](citation_|dc\.|prism\.)|application\/ld\+json|og:title/i.test(html);
  if (!hasMeta) return false;
  const title = (html.match(/<title[^>]*>([^<]*)/i) || [])[1] || '';
  return !blocked.test(title);
}

const jar = '/tmp/fx-cookies.txt';
async function get(url) {
  try {
    const { stdout } = await pexec('curl', ['-sL', '--max-time', '40', '-b', jar, '-c', jar, '-A', UA, '-H', 'Accept-Language: en-US,en;q=0.9', '-w', '\n%{http_code}|%{url_effective}', url], { maxBuffer: 64 * 1024 * 1024 });
    const i = stdout.lastIndexOf('\n');
    const [code, eff] = stdout.slice(i + 1).split('|');
    return { status: Number(code), html: stdout.slice(0, i), finalUrl: (eff || url).replace(/[?&]error=cookies_not_supported.*$/, '') };
  } catch (e) {
    return { status: 0, html: '', error: String(e).slice(0, 100) };
  }
}

async function getWayback(url) {
  let r;
  for (let t = 0; t < 3; t++) {
    await sleep(t ? 60000 : 10000);
    r = await get(`https://web.archive.org/web/2025id_/${url}`);
    if (r.status !== 429 && r.status !== 0) break;
  }
  return r;
}

async function sampleDois(prefix, exclude) {
  const f = `prefix:${prefix},type:journal-article,from-pub-date:2015,has-issn:true`;
  const r = await fetch(`https://api.crossref.org/works?filter=${f}&sample=15&select=DOI&${MAILTO.slice(1)}`, { headers: { 'User-Agent': 'kedzie-accuracy/0.1' } });
  await sleep(1000);
  if (!r.ok) return [];
  return (await r.json()).message.items.map((i) => i.DOI).filter((d) => !exclude.has(d.toLowerCase()));
}

async function ccFetch(crawls, cr, urls) {
  const cands = [...new Set([...urls, cr.primaryUrl, cr.url].filter(Boolean).flatMap(variants))];
  const rec = await findRecord(crawls, cands);
  if (!rec) return null;
  const html = await fetchRecord(rec);
  if (!usable(html)) return null;
  return { html, rec, url: 'https://' + new URL(rec.url).host + new URL(rec.url).pathname + new URL(rec.url).search };
}

async function runCommonCrawl() {
  const crawls = await listCrawls(4);
  if (!crawls.length) { console.log('no crawls listed'); return; }
  for (const p of PLATFORMS) {
    if (only.size && !only.has(p.id)) continue;
    const used = new Set(manifest.entries.filter((e) => e.doi).map((e) => e.doi));
    for (let n = 1; n <= 2; n++) {
      const file = `${p.id}-${n}.html`;
      const entry = manifest.entries.find((e) => e.file === file);
      if (!entry || entry.status === 'ok') continue;
      const tried = [];
      let cr = entry.doi ? await crossref(entry.doi) : null;
      await sleep(1000);
      let hit = cr ? await ccFetch(crawls, cr, [entry.url, await resolveUrl(entry.doi)].filter(Boolean)) : null;
      let swapped = false;
      if (!hit && !noSwap) {
        const prefix = (entry.doi || p.dois[n - 1]).split('/')[0];
        for (const d of (await sampleDois(prefix, used)).slice(0, 6)) {
          const c = await crossref(d);
          await sleep(1000);
          if (!c || !c.title || !c.issns.length) continue;
          tried.push(d);
          hit = await ccFetch(crawls, c, []);
          if (hit) { cr = c; swapped = true; break; }
        }
      }
      if (!hit) {
        const why = stats.indexErrors ? `CDX index errors (${stats.indexErrors}, e.g. HTTP 504), result inconclusive` : `no usable capture in ${crawls.join(', ')}${tried.length ? ` (also tried ${tried.length} swap DOIs)` : ''}`;
        entry.reason = `commoncrawl: ${why}; ${(entry.reason || '').replace(/^commoncrawl: [^;]*; /, '')}`.slice(0, 400);
        stats.indexErrors = 0;
        console.log('MISSING', file, entry.reason);
        continue;
      }
      const clean = sanitize(hit.html, hit.url, MAX);
      await writeFile(dir + file, clean);
      Object.assign(entry, { doi: cr.doi, url: hit.url, expectedJournal: cr.title || null, expectedIssns: cr.issns, publisher: cr.publisher, fetchedVia: 'commoncrawl', crawl: hit.rec.crawl, captureTimestamp: captureStamp(hit.rec.timestamp), fetchDate: today, status: 'ok', reason: '', bytes: Buffer.byteLength(clean) });
      if (swapped) entry.note = `DOI swapped from ${p.dois[n - 1]} (not in Common Crawl)`; else delete entry.note;
      used.add(cr.doi);
      console.log('OK commoncrawl', file, entry.bytes, hit.url, swapped ? '(swapped)' : '');
      await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
    }
  }
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
}

if (source === 'commoncrawl') { await runCommonCrawl(); process.exit(0); }

for (const p of PLATFORMS) {
  if (only.size && !only.has(p.id)) continue;
  for (let n = 1; n <= 2; n++) {
    const doi = p.dois[n - 1];
    const file = `${p.id}-${n}.html`;
    const prev = manifest.entries.find((e) => e.file === file);
    if (onlyMissing && prev?.status === 'ok') continue;
    manifest.entries = manifest.entries.filter((e) => e.file !== file);
    const entry = { file, platform: p.name, doi: null, url: null, fetchedVia: null, fetchDate: today, expectedJournal: null, expectedIssns: [], status: 'missing', reason: '' };
    manifest.entries.push(entry);
    const cr = await crossref(doi);
    await sleep(1000);
    if (!cr) { entry.reason = `Crossref has no record for ${doi}`; continue; }
    entry.doi = cr.doi; entry.expectedJournal = cr.title || null; entry.expectedIssns = cr.issns; entry.publisher = cr.publisher;
    const url = p.urls?.[n - 1] || (await resolveUrl(doi));
    entry.url = url;
    await sleep(1500);
    let res = await get(url);
    let via = 'live';
    if (res.status !== 200 || !usable(res.html)) {
      const liveNote = `live: HTTP ${res.status}${res.error ? ' ' + res.error : ''}`;
      res = noWayback ? { status: 0, html: '' } : await getWayback(url);
      via = 'wayback';
      if (res.status !== 200 || !usable(res.html)) {
        entry.reason = `${liveNote}; wayback: HTTP ${res.status}, no usable article metadata`;
        console.log('MISSING', file, entry.reason);
        await sleep(2000);
        continue;
      }
    }
    const canon = (res.html.match(/<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)/i) || res.html.match(/<link[^>]+href=["']([^"']+)["'][^>]*rel=["']canonical/i) || [])[1];
    let pageUrl = url;
    try { if (canon && new URL(canon).host.split('.').slice(-2).join('.') === new URL(url).host.split('.').slice(-2).join('.')) pageUrl = new URL(canon, url).href; } catch {}
    entry.url = pageUrl;
    const clean = sanitize(res.html, pageUrl, MAX);
    await writeFile(dir + file, clean);
    entry.status = 'ok'; entry.fetchedVia = via; entry.reason = ''; entry.bytes = Buffer.byteLength(clean);
    console.log('OK', via, file, entry.bytes, url);
    await sleep(2500);
  }
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
}
await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
