// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { Registry, ScanJob } from '../../src/content/citations/finder.ts';
import { createMarker, placeMarker } from '../../src/content/citations/marker.ts';

function page(n: number): string {
  const lis = Array.from(
    { length: n },
    (_, i) =>
      `<li id="r${i}"><span class="n">${i + 1}.</span> Author${i}, A.; Other, B. (20${10 + (i % 15)}). Title of paper number ${i} about things. <i>Journal of Test Examples</i>, ${i}(2), 10-20. <a href="https://doi.org/10.1234/perf.${i}">doi:10.1234/perf.${i}</a> <a href="https://publisher${i}.example/a/${i}">Publisher</a></li>`,
  ).join('');
  const filler = Array.from({ length: 200 }, (_, i) => `<p>Filler paragraph ${i} with some text and a <a href="/local/${i}">local link</a>.</p>`).join('');
  return `<article>${filler}<h2>References</h2><ol>${lis}</ol></article>`;
}

describe('performance', () => {
  it('scans a 100-reference page without gross slowdowns (jsdom regression guard)', () => {
    document.body.innerHTML = page(100);
    const t0 = performance.now();
    const reg = new Registry(document);
    const job = new ScanJob(document, reg, { freeText: true, maxText: 300 });
    let longest = 0;
    let slices = 0;
    for (;;) {
      const s = performance.now();
      const done = job.step(12);
      longest = Math.max(longest, performance.now() - s);
      slices++;
      if (done) break;
    }
    const entries = reg.entries.filter((e) => e.kind === 'doi');
    for (const e of entries) {
      const m = createMarker(document, { byText: false, subject: e.doi ?? '' });
      m.setPending();
      placeMarker(e.container, m.host);
    }
    const total = performance.now() - t0;
    console.log(`PERF scan+markers for 100 refs: ${total.toFixed(1)} ms total, longest slice ${longest.toFixed(1)} ms, ${slices} slices`);
    expect(entries).toHaveLength(100);
    // jsdom runs several times slower than a browser; the 200 ms budget itself is checked in Chromium by e2e:real
    expect(total).toBeLessThan(1000);
    expect(longest).toBeLessThan(200);
  });
});
