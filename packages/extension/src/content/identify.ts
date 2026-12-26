import { extractDois, extractDoisFromUrl, extractIssns, normalizeDoi, normalizeIssn } from '@kedzie/core';
import type { IdentificationSignal, PageIdentification } from '@kedzie/core';

interface Found {
  doi?: string;
  issns: string[];
  journalTitle?: string;
  publisher?: string;
}

type Obj = Record<string, unknown>;

const empty = (): Found => ({ issns: [] });
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const toArray = (v: unknown): unknown[] => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);
const clean = (s: string | undefined): string | undefined => {
  const t = s?.replace(/\s+/g, ' ').trim();
  return t ? t : undefined;
};

function issnsFrom(v: string): string[] {
  const n = normalizeIssn(v);
  return n ? [n] : extractIssns(v);
}

function firstDoi(values: string[]): string | undefined {
  for (const v of values) {
    const d = normalizeDoi(v) ?? extractDois(v)[0];
    if (d) return d;
  }
  return undefined;
}

function metaMap(doc: Document): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const el of Array.from(doc.querySelectorAll('meta'))) {
    const key = (el.getAttribute('name') ?? el.getAttribute('property') ?? '').trim().toLowerCase().replace(':', '.');
    const content = clean(el.getAttribute('content') ?? undefined);
    if (!key || !content) continue;
    const list = map.get(key);
    if (list) list.push(content);
    else map.set(key, [content]);
  }
  return map;
}

const get = (m: Map<string, string[]>, ...names: string[]): string[] => names.flatMap((n) => m.get(n) ?? []);

function fromHighwire(m: Map<string, string[]>): Found {
  return {
    doi: firstDoi(get(m, 'citation_doi')),
    issns: get(m, 'citation_issn', 'citation_eissn').flatMap(issnsFrom),
    journalTitle: clean(get(m, 'citation_journal_title')[0]),
    publisher: clean(get(m, 'citation_publisher')[0]),
  };
}

function fromPrism(m: Map<string, string[]>): Found {
  return {
    doi: firstDoi(get(m, 'prism.doi')),
    issns: get(m, 'prism.issn', 'prism.eissn').flatMap(issnsFrom),
    journalTitle: clean(get(m, 'prism.publicationname')[0]),
  };
}

function fromDublinCore(m: Map<string, string[]>): Found {
  const source = get(m, 'dc.source', 'dcterms.source', 'dc.relation.ispartof', 'dcterms.ispartof');
  return {
    doi: firstDoi(get(m, 'dc.identifier', 'dcterms.identifier', 'dc.identifier.doi')),
    issns: source.filter((s) => /issn/i.test(s)).flatMap(issnsFrom),
    journalTitle: clean(source[0]?.replace(/\bissn\b.*$/i, '').replace(/[,;(\s]+$/, '')),
    publisher: clean(get(m, 'dc.publisher', 'dcterms.publisher')[0]),
  };
}

function typesOf(n: Obj): string[] {
  return toArray(n['@type']).filter((t): t is string => typeof t === 'string').map((t) => t.replace(/^.*[/#:]/, ''));
}

function textOf(v: unknown): string | undefined {
  for (const x of toArray(v)) {
    if (typeof x === 'string') return clean(x);
    if (isObj(x) && typeof x.name === 'string') return clean(x.name);
  }
  return undefined;
}

function doisOf(n: Obj): string[] {
  const out: string[] = [];
  const visit = (v: unknown): void => {
    for (const x of toArray(v)) {
      if (typeof x === 'string') out.push(x);
      else if (isObj(x)) visit(x.value ?? x['@id'] ?? x.url);
    }
  };
  visit(n.identifier);
  visit(n.doi);
  visit(n.sameAs);
  const url = n.url ?? n['@id'];
  if (typeof url === 'string' && /doi\.org|\/doi\//i.test(url)) out.push(url);
  return out;
}

function flatten(v: unknown, out: Obj[], depth = 0): void {
  if (depth > 8) return;
  if (Array.isArray(v)) v.forEach((x) => flatten(x, out, depth + 1));
  else if (isObj(v)) {
    out.push(v);
    if (v['@graph']) flatten(v['@graph'], out, depth + 1);
  }
}

function fromJsonLd(doc: Document): Found {
  const nodes: Obj[] = [];
  for (const el of Array.from(doc.querySelectorAll('script[type="application/ld+json"]'))) {
    try {
      flatten(JSON.parse(el.textContent ?? ''), nodes);
    } catch {
      continue;
    }
  }
  const byId = new Map<string, Obj>();
  for (const n of nodes) if (typeof n['@id'] === 'string' && Object.keys(n).length > 1) byId.set(n['@id'], n);
  const resolve = (v: unknown): Obj | undefined => {
    const x = toArray(v)[0];
    if (!isObj(x)) return undefined;
    const id = x['@id'];
    return Object.keys(x).length <= 1 && typeof id === 'string' ? byId.get(id) : x;
  };
  const found = empty();
  const add = (f: Found): void => {
    found.doi ??= f.doi;
    found.journalTitle ??= f.journalTitle;
    found.publisher ??= f.publisher;
    for (const i of f.issns) if (!found.issns.includes(i)) found.issns.push(i);
  };
  const walk = (start: Obj): Found => {
    const f = empty();
    f.doi = firstDoi(doisOf(start));
    let node: Obj | undefined = start;
    for (let depth = 0; node && depth < 6; depth++) {
      for (const k of ['issn', 'eissn', 'issn_print']) f.issns.push(...toArray(node[k]).filter((x): x is string => typeof x === 'string').flatMap(issnsFrom));
      if (typesOf(node).includes('Periodical')) f.journalTitle ??= textOf(node.name);
      f.publisher ??= textOf(node.publisher);
      node = resolve(node.isPartOf);
    }
    return f;
  };
  const isArticle = (n: Obj): boolean => typesOf(n).some((t) => /Article$/.test(t));
  const articles = nodes.filter(isArticle);
  for (const a of articles) {
    add(walk(a));
    if (found.doi || found.issns.length || found.journalTitle) break;
  }
  if (!articles.length) for (const n of nodes) if (typesOf(n).includes('Periodical')) { add(walk(n)); break; }
  return found;
}

function parsePath(url: string): URL | undefined {
  try {
    return new URL(url);
  } catch {
    return undefined;
  }
}

export function isPdfUrl(url: string): boolean {
  return /\.pdf$/i.test(parsePath(url)?.pathname ?? '');
}

export function identifyFromUrl(pageUrl: string): PageIdentification {
  const u = parsePath(pageUrl);
  const web = !!u && /^https?:$/.test(u.protocol);
  const isPdf = isPdfUrl(pageUrl);
  const doi = extractDoisFromUrl(pageUrl)[0];
  const via: IdentificationSignal[] = [];
  if (doi) via.push('url-doi');
  if (web) via.push('domain');
  const out: PageIdentification = { pageUrl, via, isPdf };
  if (doi) out.doi = doi;
  if (web) out.url = pageUrl;
  return out;
}

const REF_ANCESTOR = /(^|[\s_-])(ref|refs|references?|citations?|cited|biblio\w*|related|recommended|footnotes?)([\s_-]|$)/i;
const REF_HEADING = /^\s*(references?|bibliography|literature( cited)?|works cited|literatur|sources|notes)\s*$/i;

function inReferences(el: Element): boolean {
  for (let n: Element | null = el; n; n = n.parentElement) {
    const role = n.getAttribute('role') ?? '';
    if (/doc-(bibliography|biblioentry|endnotes)/.test(role)) return true;
    if (REF_ANCESTOR.test(n.getAttribute('class') ?? '') || REF_ANCESTOR.test(n.id)) return true;
  }
  return false;
}

function beforeReferences(doc: Document, el: Element): boolean {
  for (const h of doc.querySelectorAll('h1, h2, h3, h4, [role="heading"]')) {
    if (!REF_HEADING.test(h.textContent ?? '')) continue;
    return !!(h.compareDocumentPosition(el) & 2);
  }
  return true;
}

export function pageDoi(doc: Document): string | undefined {
  for (const sel of ['link[rel="canonical"]', 'meta[property="og:url"]']) {
    const el = doc.querySelector(sel);
    const d = extractDoisFromUrl(el?.getAttribute('href') ?? el?.getAttribute('content') ?? '')[0];
    if (d) return d;
  }
  const ok = (el: Element) => !inReferences(el) && beforeReferences(doc, el);
  for (const el of doc.querySelectorAll('[class*="doi" i], [id*="doi" i]')) {
    if (!ok(el)) continue;
    const d = extractDoisFromUrl(el.getAttribute('href') ?? '')[0] ?? extractDois(el.textContent ?? '')[0];
    if (d) return d;
  }
  for (const a of doc.querySelectorAll('a[href*="doi.org/10."]')) {
    if (!ok(a)) continue;
    const d = extractDoisFromUrl(a.getAttribute('href') ?? '')[0];
    if (d) return d;
  }
  return undefined;
}

export function identify(doc: Document, pageUrl: string): PageIdentification {
  const m = metaMap(doc);
  const urlDoi = extractDoisFromUrl(pageUrl)[0];
  const stages: [IdentificationSignal, Found][] = [
    ['citation-meta', fromHighwire(m)],
    ['prism', fromPrism(m)],
    ['dublin-core', fromDublinCore(m)],
    ['json-ld', fromJsonLd(doc)],
    ['url-doi', { ...empty(), doi: urlDoi }],
  ];
  const result = empty();
  const via: IdentificationSignal[] = [];
  for (const [signal, f] of stages) {
    if (!f.doi && !f.issns.length && !f.journalTitle && !f.publisher) continue;
    via.push(signal);
    result.doi ??= f.doi;
    result.journalTitle ??= f.journalTitle;
    result.publisher ??= f.publisher;
    for (const i of f.issns) if (!result.issns.includes(i)) result.issns.push(i);
  }
  if (!result.doi) {
    const d = pageDoi(doc);
    if (d) {
      result.doi = d;
      via.push('page-doi');
    }
  }
  const u = parsePath(pageUrl);
  const web = !!u && /^https?:$/.test(u.protocol);
  if (web) via.push('domain');
  const out: PageIdentification = {
    pageUrl,
    via,
    isPdf: doc.contentType === 'application/pdf' || isPdfUrl(pageUrl),
  };
  if (result.doi) out.doi = result.doi;
  if (result.issns.length) out.issns = result.issns;
  if (result.journalTitle) out.journalTitle = result.journalTitle;
  if (result.publisher) out.publisher = result.publisher;
  if (web) out.url = pageUrl;
  return out;
}
