// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { matchCitationTexts, resolveCitationLinks } from '../../src/background/citations.ts';
import { Scanner } from '../../src/content/citations/scanner.ts';
import type { Send } from '../../src/content/citations/scanner.ts';
import type { CitationCounts, Request } from '../../src/shared/messages.ts';
import { DEFAULT_SETTINGS, fakeCtx, loadFixture } from './helpers.ts';

function harness(over = {}) {
  const ctx = fakeCtx(over);
  const sent: Request[] = [];
  const send: Send = async (req) => {
    sent.push(req);
    if (req.type === 'citations/resolve') return { results: await resolveCitationLinks(ctx, req.items) } as never;
    if (req.type === 'citations/match-text') return { results: await matchCitationTexts(ctx, req.items) } as never;
    return { ok: true } as never;
  };
  const scanner = new Scanner({ send });
  const summaries = () => sent.filter((r): r is Extract<Request, { type: 'citations/summary' }> => r.type === 'citations/summary').map((r) => r.counts);
  return { scanner, sent, summaries, ctx };
}
const hosts = () => Array.from(document.querySelectorAll<HTMLElement>('[data-jc-marker]'));
const chipText = (h: HTMLElement) => h.shadowRoot!.querySelector('.chip')!.textContent;

type IOCb = (c: Partial<IntersectionObserverEntry>[]) => void;
let ioInstances: { cb: IOCb; targets: Set<Element>; options: IntersectionObserverInit }[] = [];

describe('scanner (no IntersectionObserver: everything resolves)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });
  afterEach(() => vi.restoreAllMocks());

  it('wikipedia: markers for DOIs, none for random links, summary counts', async () => {
    loadFixture('wikipedia.html');
    const h = harness();
    await h.scanner.scan({ ...DEFAULT_SETTINGS, freeText: false });
    await h.scanner.whenSettled();
    expect(hosts().map(chipText)).toEqual(['✓Listed', '✓Listed', '?Unknown']);
    const last = h.summaries().at(-1)!;
    expect(last).toEqual<CitationCounts>({ total: 3, flagged: 0, disputed: 0, listed: 2, unknown: 1, pending: 0 });
  });

  it('pubmed: flagged marker for a blacklisted journal', async () => {
    loadFixture('pubmed.html');
    const h = harness();
    await h.scanner.scan({ ...DEFAULT_SETTINGS, freeText: false });
    await h.scanner.whenSettled();
    expect(hosts().map((x) => x.dataset.state)).toEqual(['flagged', 'unknown']);
    expect(h.summaries().at(-1)!.flagged).toBe(1);
  });

  it('pmid link: flagged marker through the resolved PubMed record', async () => {
    document.body.innerHTML = '<ol><li><a href="https://pubmed.ncbi.nlm.nih.gov/7001/">x</a></li></ol>';
    const h = harness();
    await h.scanner.scan({ ...DEFAULT_SETTINGS, freeText: false });
    await h.scanner.whenSettled();
    expect(hosts().map((x) => x.dataset.state)).toEqual(['flagged']);
    expect(h.ctx.calls.pmids).toEqual([['7001']]);
  });

  it('news: url-only hit gets a marker, random links none', async () => {
    loadFixture('news.html');
    const h = harness();
    await h.scanner.scan({ ...DEFAULT_SETTINGS, freeText: false });
    await h.scanner.whenSettled();
    expect(hosts().map((x) => x.dataset.state)).toEqual(['unknown', 'flagged']);
  });

  it('phase 3: text-matched markers are dashed and only shown when a journal is found', async () => {
    loadFixture('references.html');
    const h = harness();
    await h.scanner.scan(DEFAULT_SETTINGS);
    await h.scanner.whenSettled();
    const byText = hosts().filter((x) => x.shadowRoot!.querySelector('.bytext'));
    expect(byText.map((x) => x.dataset.state)).toEqual(['flagged', 'listed', 'flagged']);
    expect(byText.every((x) => x.shadowRoot!.querySelector('.tm')!.textContent === 'matched by text')).toBe(true);
    expect(hosts()).toHaveLength(4);
    const matchReq = h.sent.find((r) => r.type === 'citations/match-text') as Extract<Request, { type: 'citations/match-text' }>;
    expect(matchReq.items[0]!.emphasized).toEqual(['Journal of Test Flagging']);
  });

  it('phase 3 shows nothing when nothing matches', async () => {
    document.body.innerHTML = '<h2>References</h2><ol><li>Epsilon, E. (2018). A title. <i>Unlisted Letters</i>, 4, 10-20.</li></ol>';
    const h = harness();
    await h.scanner.scan(DEFAULT_SETTINGS);
    await h.scanner.whenSettled();
    expect(hosts()).toHaveLength(0);
  });

  it('batches at most 100 items per resolve message', async () => {
    const lis = Array.from({ length: 250 }, (_, i) => `<li><a href="https://doi.org/10.5000/n.${i}">r</a></li>`).join('');
    document.body.innerHTML = `<ol>${lis}</ol>`;
    const h = harness();
    await h.scanner.scan({ ...DEFAULT_SETTINGS, freeText: false });
    await h.scanner.whenSettled();
    const sizes = h.sent.filter((r) => r.type === 'citations/resolve').map((r) => (r as Extract<Request, { type: 'citations/resolve' }>).items.length);
    expect(sizes.reduce((a, b) => a + b, 0)).toBe(250);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(100);
    expect(h.summaries().at(-1)!.total).toBe(250);
  });

  it('offline: unresolved DOIs have no marker and count as pending', async () => {
    loadFixture('wikipedia.html');
    const h = harness({ offline: true });
    await h.scanner.scan({ ...DEFAULT_SETTINGS, offline: true, freeText: false });
    await h.scanner.whenSettled();
    expect(hosts()).toHaveLength(0);
    expect(h.summaries().at(-1)).toMatchObject({ total: 3, pending: 3, unknown: 0 });
  });

  it('clear removes markers and stops observing new content', async () => {
    loadFixture('wikipedia.html');
    const h = harness();
    await h.scanner.scan({ ...DEFAULT_SETTINGS, freeText: false });
    await h.scanner.whenSettled();
    expect(hosts().length).toBeGreaterThan(0);
    h.scanner.clear();
    expect(hosts()).toHaveLength(0);
    document.body.insertAdjacentHTML('beforeend', '<ol><li><a href="https://doi.org/10.1234/jte.2019.001">late</a></li></ol>');
    await new Promise((r) => setTimeout(r, 600));
    expect(hosts()).toHaveLength(0);
  });

  it('picks up content added later and ignores its own markers', async () => {
    loadFixture('scholar.html');
    const h = harness();
    await h.scanner.scan({ ...DEFAULT_SETTINGS, freeText: false });
    await h.scanner.whenSettled();
    const before = hosts().length;
    document.body.insertAdjacentHTML('beforeend', '<ol><li><a href="https://doi.org/10.1234/jte.2019.001">late</a></li></ol>');
    await new Promise((r) => setTimeout(r, 500));
    await h.scanner.whenSettled();
    expect(hosts().length).toBe(before + 1);
    expect(h.sent.filter((r) => r.type === 'citations/resolve').length).toBeLessThan(4);
  });
});

describe('scanner (IntersectionObserver)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    ioInstances = [];
    (globalThis as Record<string, unknown>).IntersectionObserver = class {
      targets = new Set<Element>();
      constructor(public cb: IOCb, public options: IntersectionObserverInit) {
        ioInstances.push(this);
      }
      observe(e: Element) { this.targets.add(e); }
      unobserve(e: Element) { this.targets.delete(e); }
      disconnect() { this.targets.clear(); }
    };
  });
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).IntersectionObserver;
  });

  it('resolves only citations that come near the viewport, with a two-viewport margin', async () => {
    document.body.innerHTML = '<ol><li id="a"><a href="https://doi.org/10.1234/jte.2019.001">1</a></li><li id="b"><a href="https://doi.org/10.5555/fr.2020.77">2</a></li></ol>';
    const h = harness();
    await h.scanner.scan({ ...DEFAULT_SETTINGS, freeText: false });
    await h.scanner.whenSettled();
    const io = ioInstances[0]!;
    expect(io.options.rootMargin).toMatch(/px/);
    expect(io.targets.size).toBe(2);
    expect(hosts()).toHaveLength(0);
    expect(h.summaries().at(-1)).toMatchObject({ total: 2, pending: 2 });
    io.cb([{ target: document.getElementById('a')!, isIntersecting: true }]);
    await h.scanner.whenSettled();
    expect(hosts()).toHaveLength(1);
    expect(h.summaries().at(-1)).toMatchObject({ total: 2, pending: 1, listed: 1 });
    expect(io.targets.size).toBe(1);
  });
});
