import { ABBREVIATIONS } from './abbreviations.ts';

const ABBR = new Map(Object.entries(ABBREVIATIONS));

function issnCheckOk(d: string): boolean {
  let sum = 0;
  for (let i = 0; i < 7; i++) sum += (d.charCodeAt(i) - 48) * (8 - i);
  const c = d[7] === 'X' ? 10 : d.charCodeAt(7) - 48;
  return (sum + c) % 11 === 0;
}

export function normalizeIssn(input: string): string | null {
  const m = /^(\d{4})[-‐-―\s]?(\d{3})([\dXx])$/.exec(input.trim().replace(/^issn[:\s]*/i, ''));
  if (!m) return null;
  const digits = (m[1]! + m[2]! + m[3]!).toUpperCase();
  return issnCheckOk(digits) ? `${digits.slice(0, 4)}-${digits.slice(4)}` : null;
}

export function extractIssns(text: string): string[] {
  const out: string[] = [];
  const re = /(?<![\dA-Za-z-])\d{4}[-‐-―]?\d{3}[\dXx](?![\dA-Za-z])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const n = normalizeIssn(m[0]);
    if (n && !out.includes(n)) out.push(n);
  }
  return out;
}

function safeDecode(s: string): string {
  let cur = s;
  for (let i = 0; i < 2; i++) {
    try {
      const next = decodeURIComponent(cur);
      if (next === cur) break;
      cur = next;
    } catch {
      return cur.replace(/%2f/gi, '/');
    }
  }
  return cur;
}

const CLOSERS: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

function trimDoiTail(s: string): string {
  let cur = s;
  for (;;) {
    const last = cur[cur.length - 1];
    if (last === undefined) return cur;
    if (last === '/' || '.,;:"\'>'.includes(last)) cur = cur.slice(0, -1);
    else if (last in CLOSERS) {
      const open = CLOSERS[last]!;
      if (cur.split(open).length >= cur.split(last).length) return cur;
      cur = cur.slice(0, -1);
    } else return cur;
  }
}

export function normalizeDoi(input: string): string | null {
  let s = safeDecode(input.trim()).replace(/^["'<(\[]+/, '');
  s = s.replace(/^(?:https?:\/\/)?(?:dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '').replace(/^doi\s+/i, '');
  s = trimDoiTail(s.trim().toLowerCase());
  return /^10\.\d{4,9}\/\S+$/.test(s) ? s : null;
}

export function extractDois(text: string): string[] {
  const out: string[] = [];
  const re = /(?<![\d.])10\.\d{4,9}\/[^\s"'<>?#&]+/gi;
  let m: RegExpExecArray | null;
  const src = safeDecode(text);
  while ((m = re.exec(src))) {
    const d = normalizeDoi(m[0]);
    if (d && !out.includes(d)) out.push(d);
  }
  return out;
}

export function normalizePmid(input: string): string | null {
  const s = input.trim().replace(/^pmid\s*:?\s*/i, '').trim();
  if (!/^\d{1,9}$/.test(s)) return null;
  const n = s.replace(/^0+/, '');
  return n || null;
}

export function extractPmidsFromUrl(url: string): string[] {
  const p = splitUrl(url);
  if (!p) return [];
  let m: RegExpExecArray | null = null;
  if (p.host === 'pubmed.ncbi.nlm.nih.gov') m = /^\/(?:\w+\/)?(\d{1,9})(?:\/|$)/.exec(p.path);
  else if (p.host === 'ncbi.nlm.nih.gov') m = /^\/pubmed\/(\d{1,9})(?:\/|$)/.exec(p.path);
  else if (p.host === 'europepmc.org') m = /^\/article\/med\/(\d{1,9})(?:\/|$)/.exec(p.path);
  const n = m ? normalizePmid(m[1]!) : null;
  return n ? [n] : [];
}

const URL_DOI_TAIL =
  /(?:\/(?:full|abstract|abs|pdf|epdf|pdfdirect|fulltext|full-text|html|xml|references|figures|tables|suppl|supplemental|meta|summary|download))+$|(?:\.full)?\.(?:pdf|html?|xml|abstract)$|\.full$/;

export function extractDoisFromUrl(url: string): string[] {
  const out: string[] = [];
  for (const d of extractDois(url)) {
    let s = /\.pdf$/.test(d) && d.split('/').length > 2 ? d.replace(/\/[^/]+$/, '') : d;
    for (let prev = ''; prev !== s; ) {
      prev = s;
      s = s.replace(URL_DOI_TAIL, '');
    }
    if (s.startsWith('10.1101/')) s = s.replace(/v\d+$/, '');
    const n = normalizeDoi(s);
    if (n && !out.includes(n)) out.push(n);
  }
  return out;
}

const PUBLIC_SUFFIXES = new Set(
  'co.uk ac.uk org.uk com.au edu.au co.jp ac.jp com.br co.in ac.in co.za ac.za com.cn edu.cn ac.ir ac.id co.id com.ng edu.ng com.pk edu.pk com.tr edu.tr com.my edu.my com.mx ac.kr co.kr'.split(' '),
);

function splitUrl(url: string): { host: string; path: string } | null {
  let s = url.trim();
  if (!s) return null;
  const sch = /^([a-z][a-z0-9+.-]*):\/\//i.exec(s);
  if (sch) {
    if (!/^https?$/i.test(sch[1]!)) return null;
    s = s.slice(sch[0].length);
  } else if (/^(?:mailto|javascript|data|tel|file|about|blob|chrome|moz-extension|chrome-extension):/i.test(s)) {
    return null;
  }
  const end = s.search(/[/?#]/);
  let host = end < 0 ? s : s.slice(0, end);
  const rest = end < 0 ? '' : s.slice(end);
  host = host.slice(host.lastIndexOf('@') + 1).replace(/:\d*$/, '').toLowerCase().replace(/\.+$/, '');
  if (host.startsWith('www.')) host = host.slice(4);
  if (!host || !/^[a-z0-9\u00a1-\uffff.-]+$/.test(host) || host.startsWith('.') || host.includes('..')) return null;
  const q = rest.search(/[?#]/);
  const path = (q < 0 ? rest : rest.slice(0, q)).toLowerCase().replace(/\/+/g, '/').replace(/\/$/, '');
  return { host, path };
}

export function urlKey(url: string): string | null {
  const p = splitUrl(url);
  return p ? p.host + p.path : null;
}

export function urlKeyCandidates(url: string): string[] {
  const p = splitUrl(url);
  if (!p) return [];
  const labels = p.host.split('.');
  const isIp = /^\d+(\.\d+){3}$/.test(p.host);
  const suffixLen = !isIp && labels.length >= 3 && PUBLIC_SUFFIXES.has(labels.slice(-2).join('.')) ? 2 : 1;
  if (!isIp && (labels.length <= suffixLen || PUBLIC_SUFFIXES.has(p.host))) return [];
  const out: string[] = [];
  const segs = p.path.split('/').filter(Boolean);
  for (let i = segs.length; i >= 1; i--) out.push(`${p.host}/${segs.slice(0, i).join('/')}`);
  out.push(p.host);
  if (!isIp) for (let k = 1; labels.length - k >= suffixLen + 1; k++) out.push(labels.slice(k).join('.'));
  return out;
}

const ASCII = /^[\x00-\x7f]*$/;

export function normalizeTitle(title: string): string {
  let s: string;
  if (ASCII.test(title)) {
    s = title.toLowerCase();
    if (s.includes('&')) s = s.replace(/&/g, ' and ');
    if (s.includes("'") || s.includes('`')) s = s.replace(/['`]/g, '');
    s = s.replace(/[^a-z0-9]+/g, ' ').trim();
  } else {
    s = title.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/&/g, ' and ').replace(/['’`]/g, '');
    s = s.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }
  return s.startsWith('the ') ? s.slice(4) : s;
}

function expandNormalized(norm: string): string {
  if (!norm) return norm;
  const out = norm.split(' ');
  for (let i = 0; i < out.length; i++) {
    const full = ABBR.get(out[i]!);
    if (full) out[i] = full;
  }
  return out.join(' ');
}

export function expandAbbreviations(title: string): string {
  return expandNormalized(normalizeTitle(title));
}

const STOP_WORDS = new Set(['of', 'and', 'the', 'for', 'in', 'on', 'de', 'der', 'und']);

export function stripStopWords(norm: string): string {
  return norm.split(' ').filter((w) => !STOP_WORDS.has(w)).join(' ');
}

export function titleKeys(title: string): string[] {
  const a = normalizeTitle(title);
  if (!a) return [];
  const b = expandNormalized(a);
  return a === b ? [a] : [a, b];
}

const CORP = new Set(
  'ltd limited inc incorporated llc gmbh ag co corp corporation plc pvt private pty sa srl bv sdn bhd'.split(' '),
);

export function normalizePublisher(name: string): string {
  const base = normalizeTitle(name)
    .replace(/\bb v$/, 'bv')
    .replace(/\bl l c$/, 'llc')
    .replace(/\bp v t$/, 'pvt')
    .replace(/\bs a$/, 'sa')
    .replace(/\bs r l$/, 'srl')
    .replace(/\bg m b h$/, 'gmbh');
  const words = base.split(' ');
  while (words.length > 1 && CORP.has(words[words.length - 1]!)) words.pop();
  const res = words.join(' ');
  return res || base;
}
