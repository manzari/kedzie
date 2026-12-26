import { extractDois, extractDoisFromUrl, extractPmidsFromUrl, looksLikeCitation, normalizePmid } from '@kedzie/core';
import type { Verdict } from '@kedzie/core';
import { MARKER_ATTR } from './marker.ts';
import type { Marker } from './marker.ts';
import { now } from './util.ts';

export type EntryKind = 'doi' | 'pmid' | 'url' | 'text';

export interface Entry {
  id: string;
  kind: EntryKind;
  container: Element;
  doi?: string;
  pmid?: string;
  urls: string[];
  text?: string;
  emphasized?: string[];
  state: 'new' | 'sent' | 'done';
  verdict: Verdict | null;
  unresolved: boolean;
  marker?: Marker;
}

export interface JobOptions {
  freeText: boolean;
  maxText: number;
}

const CONTAINER_TAGS = new Set(['LI', 'CITE', 'P', 'TR']);
const CONTAINER_CLASSES = ['gs_ri', 'gs_r', 'docsum-content'];

function isContainer(e: Element): boolean {
  if (CONTAINER_TAGS.has(e.tagName)) return true;
  if (e.getAttribute('role') === 'doc-biblioentry') return true;
  if (e.tagName === 'ARTICLE' && e.classList.contains('full-docsum')) return true;
  return CONTAINER_CLASSES.some((c) => e.classList.contains(c));
}
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'CODE', 'PRE', 'NOSCRIPT', 'SELECT', 'OPTION']);
const SKIP_CLOSEST = 'script, style, textarea, input, code, pre, noscript, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]';
const ABS_RE = /^https?:\/\/([^/?#:@]+)/i;
const DOI_HINT = /10\.\d{4,9}/;
const PMID_TEXT = /\bPMID\s*:?\s*(\d{1,9})\b/gi;
const MAX_URLS = 3;
const MAX_INLINE_P = 400;
const HEADING_RE =
  /^(?:\d+[.)]?\s*)?(references?|reference list|bibliography|works cited|literature|literatur|literaturverzeichnis|sources?|notes?)\s*[:.]?$/i;

export function isOwn(node: Node): boolean {
  const el = node instanceof Element ? node : node.parentElement;
  return !!el && !!el.closest(`[${MARKER_ATTR}]`);
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

const isDoiHost = (h: string): boolean => h === 'doi.org' || h === 'dx.doi.org';

function inNav(e: Element): boolean {
  for (let p: Element | null = e; p; p = p.parentElement) if (p.tagName === 'NAV') return true;
  return false;
}

export function containerFor(el: Element): Element {
  let c: Element | null = el;
  while (c && !isContainer(c)) c = c.parentElement;
  if (c && c.tagName === 'P' && (c.textContent ?? '').length > MAX_INLINE_P) c = null;
  return c ?? el;
}

export class Registry {
  entries: Entry[] = [];
  private fresh: Entry[] = [];
  private byContainer = new WeakMap<Element, Map<string, Entry>>();
  private doiContainers: Element[] = [];
  private pmidCands = new Map<Element, Map<string, string[]>>();
  private seenAnchors = new WeakSet<Element>();
  private seenText = new WeakSet<Node>();
  private n = 0;
  textCount = 0;

  private ownHost: string;
  private base: string;

  constructor(readonly doc: Document) {
    this.ownHost = hostOf(doc.location?.href ?? '');
    this.base = doc.baseURI;
  }

  takeNew(): Entry[] {
    const f = this.fresh;
    this.fresh = [];
    return f;
  }

  seenAnchor(a: Element): boolean {
    if (this.seenAnchors.has(a)) return true;
    this.seenAnchors.add(a);
    return false;
  }

  seenTextNode(t: Node): boolean {
    if (this.seenText.has(t)) return true;
    this.seenText.add(t);
    return false;
  }

  hasDoi(container: Element): boolean {
    return this.doiContainers.includes(container);
  }

  doiNear(el: Element): boolean {
    return this.doiContainers.some((c) => c === el || c.contains(el) || el.contains(c));
  }

  textNear(el: Element): boolean {
    return this.entries.some((e) => e.kind === 'text' && (e.container === el || e.container.contains(el) || el.contains(e.container)));
  }

  hasMarker(container: Element): boolean {
    return this.entries.some((e) => e.container === container && !!e.marker);
  }

  private candidatePmid(container: Element, pmid: string, url?: string): void {
    let m = this.pmidCands.get(container);
    if (!m) this.pmidCands.set(container, (m = new Map()));
    const urls = m.get(pmid) ?? [];
    if (url && urls.length < MAX_URLS && !urls.includes(url)) urls.push(url);
    m.set(pmid, urls);
  }

  flushPmids(): void {
    for (const [container, m] of this.pmidCands) {
      if (!this.doiNear(container)) for (const [pmid, urls] of m) this.add('pmid', container, `pmid:${pmid}`, { pmid, urls });
    }
    this.pmidCands.clear();
  }

  add(kind: EntryKind, container: Element, key: string, init: Partial<Entry>): Entry | null {
    let m = this.byContainer.get(container);
    if (!m) this.byContainer.set(container, (m = new Map()));
    const existing = m.get(key);
    if (existing) {
      for (const u of init.urls ?? []) if (existing.urls.length < MAX_URLS && !existing.urls.includes(u)) existing.urls.push(u);
      return null;
    }
    const e: Entry = {
      id: `c${++this.n}`,
      kind,
      container,
      urls: [],
      state: 'new',
      verdict: null,
      unresolved: false,
      ...init,
    };
    m.set(key, e);
    this.entries.push(e);
    this.fresh.push(e);
    if (kind === 'doi') this.doiContainers.push(container);
    if (kind === 'text') this.textCount++;
    return e;
  }

  processAnchor(a: Element): void {
    if (this.seenAnchor(a)) return;
    if (a.namespaceURI !== 'http://www.w3.org/1999/xhtml' || a.closest(SKIP_CLOSEST)) return;
    const href = a.getAttribute('href');
    if (!href || href.startsWith('#') || /^(javascript|mailto|tel):/i.test(href)) return;
    const hint = DOI_HINT.test(href);
    let full = href.startsWith('//') ? `https:${href}` : href;
    let m = ABS_RE.exec(full);
    if (!m) {
      if (!hint) return;
      try {
        full = new URL(href, this.base).href;
      } catch {
        return;
      }
      m = ABS_RE.exec(full);
      if (!m) return;
    }
    const host = (m[1] ?? '').toLowerCase().replace(/^www\./, '');
    const container = containerFor(a);
    const pmids = extractPmidsFromUrl(full);
    if (pmids.length) {
      for (const pmid of pmids) this.candidatePmid(container, pmid, full);
      return;
    }
    const dois = hint ? extractDoisFromUrl(full) : [];
    if (dois.length) {
      for (const doi of dois) this.add('doi', container, `doi:${doi}`, { doi, urls: isDoiHost(host) ? [] : [full] });
      return;
    }
    if (host && host !== this.ownHost && !inNav(a)) this.add('url', container, 'url', { urls: [full] });
  }

  processTextNode(t: Node): void {
    if (this.seenTextNode(t)) return;
    const value = t.nodeValue ?? '';
    const hasDoiHint = DOI_HINT.test(value);
    const hasPmid = /PMID/i.test(value);
    if (!hasDoiHint && !hasPmid) return;
    const parent = t.parentElement;
    if (!parent || parent.closest(SKIP_CLOSEST)) return;
    const container = containerFor(parent.closest('a') ?? parent);
    if (hasPmid) {
      for (const m of value.matchAll(PMID_TEXT)) {
        const pmid = normalizePmid(m[1] ?? '');
        if (pmid) this.candidatePmid(container, pmid);
      }
    }
    for (const doi of extractDois(value)) this.add('doi', container, `doi:${doi}`, { doi });
  }
}

function headingLevel(h: Element): number {
  const m = /^H([1-6])$/.exec(h.tagName);
  if (m) return Number(m[1]);
  return Number(h.getAttribute('aria-level')) || 2;
}

const isHeading = (e: Element): boolean => /^H[1-6]$/.test(e.tagName) || e.getAttribute('role') === 'heading';
const LEAF_SEL = 'li, p, [role="doc-biblioentry"]';

function cleanText(el: Element): string {
  return (el.textContent ?? '').replace(/\s+/g, ' ').replace(/^[\s^↑]+/, '').trim();
}

function headingItems(h: Element): Element[] {
  const level = headingLevel(h);
  let start: Element = h;
  const p = h.parentElement;
  if (p && !isHeading(p) && p.children.length <= 3 && !p.querySelector(LEAF_SEL)) start = p;
  const out: Element[] = [];
  for (let s = start.nextElementSibling; s; s = s.nextElementSibling) {
    const hh = isHeading(s) ? s : s.children.length <= 3 ? Array.from(s.children).find(isHeading) : undefined;
    if (hh) {
      if (headingLevel(hh) <= level) break;
      continue;
    }
    if (s.matches(LEAF_SEL)) out.push(s);
    else
      for (const x of Array.from(s.querySelectorAll(LEAF_SEL))) {
        if (x.tagName === 'LI' && x.querySelector('li')) continue;
        out.push(x);
      }
    if (out.length > 2000) break;
  }
  return out;
}

export class ScanJob {
  private gen: Generator<void>;

  constructor(
    private root: ParentNode,
    private reg: Registry,
    private opts: JobOptions,
  ) {
    this.gen = this.run();
  }

  step(budgetMs: number): boolean {
    const end = now() + budgetMs;
    do {
      if (this.gen.next().done) return true;
    } while (now() < end);
    return false;
  }

  private *run(): Generator<void> {
    const root = this.root;
    const doc = this.reg.doc;
    const anchors = Array.from(root.querySelectorAll('a[href]'));
    if (root instanceof Element && root.matches('a[href]')) anchors.unshift(root);
    for (const a of anchors) {
      this.reg.processAnchor(a);
      yield;
    }

    const walker = doc.createTreeWalker(root as Node, 1 | 4, {
      acceptNode: (n) => {
        if (n.nodeType === 3) return 1;
        const e = n as Element;
        if (SKIP_TAGS.has(e.tagName) || e.hasAttribute(MARKER_ATTR)) return 2;
        const ce = e.getAttribute('contenteditable');
        return ce === '' || ce === 'true' || ce === 'plaintext-only' ? 2 : 3;
      },
    });
    let count = 0;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === 3) this.reg.processTextNode(n);
      if (++count % 100 === 0) yield;
    }
    this.reg.flushPmids();
    yield;

    if (this.opts.freeText) yield* this.freeText();
  }

  private *freeText(): Generator<void> {
    const root = this.root;
    const seen = new Set<Element>();
    const cands: Element[] = [];
    const push = (e: Element): void => {
      if (!seen.has(e)) {
        seen.add(e);
        cands.push(e);
      }
    };
    const headings = Array.from(root.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]'));
    for (const h of headings) {
      const label = (h.textContent ?? '').replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
      if (label.length < 30 && HEADING_RE.test(label)) for (const x of headingItems(h)) push(x);
      yield;
    }
    for (const x of Array.from(root.querySelectorAll('[role="doc-biblioentry"], .references li, cite'))) push(x);
    yield;

    for (const c of cands) {
      if (this.reg.textCount >= this.opts.maxText) return;
      yield;
      if (isOwn(c)) continue;
      const text = cleanText(c);
      if (text.length < 30 || text.length > 1000 || !looksLikeCitation(text)) continue;
      if (this.reg.doiNear(c) || this.reg.textNear(c)) continue;
      const emphasized = Array.from(c.querySelectorAll('i, em'))
        .map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .slice(0, 6);
      this.reg.add('text', c, 'text', { text, emphasized });
    }
  }
}
