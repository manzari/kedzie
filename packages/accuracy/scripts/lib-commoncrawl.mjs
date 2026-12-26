import { gunzipSync } from 'node:zlib';

const UA = 'kedzie-accuracy/0.1 (research test fixtures)';
const last = new Map();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const failures = new Map();
export const stats = { indexErrors: 0 };

async function polite(url, init = {}) {
  const host = new URL(url).host;
  if (failures.get(host) >= 6) return null;
  for (let t = 0; t < 3; t++) {
    const wait = 1100 - (Date.now() - (last.get(host) || 0));
    if (wait > 0) await sleep(wait);
    last.set(host, Date.now());
    let r;
    try { r = await fetch(url, { ...init, headers: { 'User-Agent': UA, ...init.headers }, signal: AbortSignal.timeout(90000) }); } catch { r = null; }
    if (r && r.status !== 503 && r.status !== 429 && r.status !== 504 && r.status !== 502) { failures.set(host, 0); return r; }
    failures.set(host, (failures.get(host) || 0) + 1);
    await sleep(2000 * 2 ** t);
  }
  return null;
}

export async function listCrawls(n = 4) {
  const r = await polite('https://index.commoncrawl.org/collinfo.json');
  return r?.ok ? (await r.json()).slice(0, n).map((c) => c.id) : [];
}

export function variants(url) {
  let u;
  try { u = new URL(url); } catch { return []; }
  return [`${u.host.replace(/^www\./, '')}${u.pathname}${u.search}`];
}

export async function findRecord(crawls, urls) {
  for (const crawl of crawls) {
    for (const u of urls) {
      const r = await polite(`https://index.commoncrawl.org/${crawl}-index?url=${encodeURIComponent(u)}&output=json&filter=status:200`);
      if (!r || (!r.ok && r.status !== 404)) stats.indexErrors++;
      if (!r || !r.ok) continue;
      const recs = (await r.text()).split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
      const hit = recs.filter((x) => x.status === '200' && /html/i.test(x.mime || x['mime-detected'] || '')).pop();
      if (hit) return { ...hit, crawl };
    }
  }
  return null;
}

export async function fetchRecord(rec) {
  const off = Number(rec.offset), len = Number(rec.length);
  const r = await polite(`https://data.commoncrawl.org/${rec.filename}`, { headers: { Range: `bytes=${off}-${off + len - 1}` } });
  if (!r || !(r.status === 206 || r.status === 200)) return null;
  const raw = gunzipSync(Buffer.from(await r.arrayBuffer()));
  const hdrEnd = raw.indexOf('\r\n\r\n');
  const httpPart = raw.subarray(hdrEnd + 4);
  const hEnd = httpPart.indexOf('\r\n\r\n');
  const head = httpPart.subarray(0, hEnd).toString('latin1');
  let body = httpPart.subarray(hEnd + 4);
  if (/transfer-encoding:\s*chunked/i.test(head)) body = dechunk(body);
  const cs = (head.match(/charset=["']?([\w-]+)/i) || body.subarray(0, 4096).toString('latin1').match(/<meta[^>]+charset=["']?([\w-]+)/i) || [])[1] || 'utf-8';
  let text;
  try { text = new TextDecoder(cs).decode(body); } catch { text = new TextDecoder('utf-8').decode(body); }
  return text;
}

function dechunk(b) {
  const parts = [];
  let i = 0;
  while (i < b.length) {
    const nl = b.indexOf('\r\n', i);
    if (nl < 0) break;
    const size = parseInt(b.subarray(i, nl).toString('latin1'), 16);
    if (!size) break;
    parts.push(b.subarray(nl + 2, nl + 2 + size));
    i = nl + 2 + size + 2;
  }
  return Buffer.concat(parts);
}

export const captureStamp = (ts) => `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}T${ts.slice(8, 10)}:${ts.slice(10, 12)}:${ts.slice(12, 14)}Z`;
