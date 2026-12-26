import type { Verdict } from '@kedzie/core';
import type { CitationCounts, CitationLinkItem, CitationResult, CitationTextItem, Request, ResponseFor, Settings } from '../../shared/messages.ts';
import { Registry, ScanJob, isOwn } from './finder.ts';
import type { Entry } from './finder.ts';
import { MARKER_ATTR, createMarker, placeMarker } from './marker.ts';
import { sleep, yieldIdle } from './util.ts';

export type Send = <R extends Request>(req: R) => Promise<ResponseFor<R> | undefined>;

export interface ScannerDeps {
  send: Send;
  doc?: Document;
}

const BATCH = 100;
const MAX_TEXT = 300;
const SLICE_MS = 12;
const RANK: Record<string, number> = { flagged: 3, disputed: 2, listed: 1, unknown: 0 };
const isIdKind = (k: Entry['kind']): boolean => k === 'doi' || k === 'pmid';

export class Scanner {
  private doc: Document;
  private reg: Registry;
  private settings: Settings | undefined;
  private io: IntersectionObserver | undefined;
  private mo: MutationObserver | undefined;
  private watched = new Map<Element, Entry[]>();
  private queue: Entry[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | undefined;
  private summaryTimer: ReturnType<typeof setTimeout> | undefined;
  private moTimer: ReturnType<typeof setTimeout> | undefined;
  private roots = new Set<Element>();
  private jobs = 0;
  private inflight = 0;
  private epoch = 0;
  private parts = new Map<string, { left: number; best: Verdict | null }>();

  constructor(private deps: ScannerDeps) {
    this.doc = deps.doc ?? document;
    this.reg = new Registry(this.doc);
  }

  get entries(): Entry[] {
    return this.reg.entries;
  }

  async scan(settings: Settings): Promise<void> {
    this.settings = settings;
    this.ensureObservers();
    await this.runJob(this.doc);
  }

  clear(): void {
    this.epoch++;
    this.io?.disconnect();
    this.mo?.disconnect();
    this.io = this.mo = undefined;
    for (const t of [this.flushTimer, this.summaryTimer, this.moTimer]) clearTimeout(t);
    this.flushTimer = this.summaryTimer = this.moTimer = undefined;
    this.watched.clear();
    this.queue = [];
    this.roots.clear();
    this.parts.clear();
    this.doc.querySelectorAll(`[${MARKER_ATTR}]`).forEach((n) => n.remove());
    this.reg = new Registry(this.doc);
    this.jobs = 0;
  }

  get busy(): boolean {
    return this.jobs > 0 || this.inflight > 0 || !!this.flushTimer || !!this.moTimer || !!this.summaryTimer || this.queue.length > 0;
  }

  async whenSettled(): Promise<void> {
    while (this.busy) await sleep(10);
  }

  counts(): CitationCounts {
    const c: CitationCounts = { total: 0, flagged: 0, disputed: 0, listed: 0, unknown: 0, pending: 0 };
    for (const e of this.reg.entries) {
      if (isIdKind(e.kind) && (e.state !== 'done' || e.unresolved)) {
        c.total++;
        c.pending++;
      } else if (e.marker) {
        c.total++;
        c[e.verdict?.state ?? 'unknown']++;
      }
    }
    return c;
  }

  private ensureObservers(): void {
    if (!this.io && typeof IntersectionObserver !== 'undefined') {
      const vh = this.doc.defaultView?.innerHeight || 800;
      this.io = new IntersectionObserver((changes) => this.onIntersect(changes), { rootMargin: `${vh * 2}px 0px` });
    }
    if (!this.mo && typeof MutationObserver !== 'undefined' && this.doc.body) {
      this.mo = new MutationObserver((recs) => this.onMutations(recs));
      this.mo.observe(this.doc.body, { childList: true, subtree: true });
    }
  }

  private async runJob(root: ParentNode): Promise<void> {
    const epoch = this.epoch;
    this.jobs++;
    try {
      const job = new ScanJob(root, this.reg, { freeText: !!this.settings?.freeText, maxText: MAX_TEXT });
      while (!job.step(SLICE_MS)) {
        this.drain();
        await yieldIdle();
        if (epoch !== this.epoch) return;
      }
      this.drain();
      this.scheduleSummary();
    } finally {
      if (epoch === this.epoch) this.jobs--;
    }
  }

  private drain(): void {
    for (const e of this.reg.takeNew()) {
      if (!this.io) {
        this.enqueue(e);
        continue;
      }
      const list = this.watched.get(e.container);
      if (list) list.push(e);
      else {
        this.watched.set(e.container, [e]);
        this.io.observe(e.container);
      }
    }
  }

  private onIntersect(changes: IntersectionObserverEntry[]): void {
    for (const ch of changes) {
      if (!ch.isIntersecting) continue;
      this.io?.unobserve(ch.target);
      for (const e of this.watched.get(ch.target) ?? []) this.enqueue(e);
      this.watched.delete(ch.target);
    }
  }

  private enqueue(e: Entry): void {
    this.queue.push(e);
    if (!this.flushTimer) {
      const epoch = this.epoch;
      this.flushTimer = setTimeout(() => {
        this.flushTimer = undefined;
        if (epoch === this.epoch) void this.flush();
      }, 50);
    }
  }

  private async flush(): Promise<void> {
    const epoch = this.epoch;
    const entries = this.queue.filter((e) => e.state === 'new');
    this.queue = [];
    const linkItems: CitationLinkItem[] = [];
    const textItems: CitationTextItem[] = [];
    const owner = new Map<string, Entry>();
    for (const e of entries) {
      e.state = 'sent';
      if (e.kind === 'text') {
        if (e.text) {
          textItems.push({ id: e.id, text: e.text.slice(0, 1000), emphasized: e.emphasized });
          owner.set(e.id, e);
        }
        continue;
      }
      if (isIdKind(e.kind)) {
        this.show(e).setPending();
        const url = e.urls[0];
        linkItems.push({ id: e.id, ...(e.doi ? { doi: e.doi } : { pmid: e.pmid }), ...(url ? { url } : {}) });
        owner.set(e.id, e);
        continue;
      }
      if (this.reg.hasDoi(e.container)) {
        e.state = 'done';
        continue;
      }
      this.parts.set(e.id, { left: e.urls.length, best: null });
      e.urls.forEach((url, i) => {
        linkItems.push({ id: `${e.id}.${i}`, url });
        owner.set(`${e.id}.${i}`, e);
      });
    }
    this.inflight++;
    try {
      for (let i = 0; i < linkItems.length; i += BATCH) await this.send('citations/resolve', linkItems.slice(i, i + BATCH), owner, epoch);
      for (let i = 0; i < textItems.length; i += BATCH) await this.send('citations/match-text', textItems.slice(i, i + BATCH), owner, epoch);
    } finally {
      this.inflight--;
    }
    if (epoch === this.epoch) this.scheduleSummary();
  }

  private async send(
    type: 'citations/resolve' | 'citations/match-text',
    items: CitationLinkItem[] | CitationTextItem[],
    owner: Map<string, Entry>,
    epoch: number,
  ): Promise<void> {
    let results: CitationResult[] = [];
    try {
      const req = (type === 'citations/resolve' ? { type, items } : { type, items }) as Request;
      const res = (await this.deps.send(req)) as { results: CitationResult[] } | undefined;
      results = res?.results ?? [];
    } catch {
      results = [];
    }
    if (epoch !== this.epoch) return;
    const byId = new Map(results.map((r) => [r.id, r.verdict]));
    for (const it of items) {
      const e = owner.get(it.id);
      if (e) this.receive(e, byId.get(it.id) ?? null);
    }
  }

  private receive(e: Entry, verdict: Verdict | null): void {
    const p = this.parts.get(e.id);
    if (!p) return this.finish(e, verdict);
    if (verdict && (!p.best || (RANK[verdict.state] ?? 0) > (RANK[p.best.state] ?? 0))) p.best = verdict;
    if (--p.left <= 0) {
      this.parts.delete(e.id);
      this.finish(e, p.best);
    }
  }

  private show(e: Entry) {
    if (!e.marker) {
      const subject = e.doi ?? (e.pmid ? `PMID ${e.pmid}` : undefined) ?? e.urls[0] ?? (e.text ?? '').slice(0, 80);
      e.marker = createMarker(this.doc, { byText: e.kind === 'text', subject });
      placeMarker(e.container, e.marker.host);
    }
    return e.marker;
  }

  private finish(e: Entry, verdict: Verdict | null): void {
    e.state = 'done';
    e.verdict = verdict;
    if (isIdKind(e.kind)) {
      if (!verdict && this.settings?.offline) {
        e.unresolved = true;
        e.marker?.remove();
        e.marker = undefined;
        return;
      }
      this.show(e).setVerdict(verdict);
      return;
    }
    if (!verdict) return;
    if (e.kind === 'text' && this.reg.hasMarker(e.container)) return;
    this.show(e).setVerdict(verdict);
  }

  private scheduleSummary(): void {
    if (this.summaryTimer) return;
    const epoch = this.epoch;
    this.summaryTimer = setTimeout(() => {
      this.summaryTimer = undefined;
      if (epoch !== this.epoch) return;
      void this.deps.send({ type: 'citations/summary', counts: this.counts() }).catch(() => undefined);
    }, 100);
  }

  private onMutations(recs: MutationRecord[]): void {
    for (const r of recs)
      for (const n of Array.from(r.addedNodes)) {
        if (isOwn(n)) continue;
        const el = n instanceof Element ? n : n.parentElement;
        if (el) this.roots.add(el);
      }
    if (!this.roots.size || this.moTimer) return;
    const epoch = this.epoch;
    this.moTimer = setTimeout(async () => {
      this.moTimer = undefined;
      if (epoch !== this.epoch) return;
      let roots = Array.from(this.roots).filter((r) => r.isConnected);
      this.roots.clear();
      if (roots.length > 200) roots = this.doc.body ? [this.doc.body] : [];
      else roots = roots.filter((r) => !roots.some((o) => o !== r && o.contains(r)));
      for (const r of roots) await this.runJob(r);
    }, 400);
  }
}
