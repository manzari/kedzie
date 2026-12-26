// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { Registry, ScanJob } from '../../src/content/citations/finder.ts';
import { loadFixture } from './helpers.ts';

function scan(freeText = false) {
  const reg = new Registry(document);
  const job = new ScanJob(document, reg, { freeText, maxText: 300 });
  while (!job.step(1000));
  return reg;
}
const dois = (r: Registry) => r.entries.filter((e) => e.kind === 'doi').map((e) => e.doi);

describe('finder', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('wikipedia: one entry per reference and DOI, container is the cite or li', () => {
    loadFixture('wikipedia.html');
    const r = scan();
    expect(dois(r)).toEqual(['10.1234/jte.2019.001', '10.5555/fr.2020.77', '10.9999/bare.2018.4']);
    const first = r.entries[0]!;
    expect(first.container.tagName).toBe('CITE');
    expect(r.entries.find((e) => e.doi === '10.9999/bare.2018.4')!.container.tagName).toBe('LI');
    const urls = r.entries.filter((e) => e.kind === 'url');
    expect(urls.map((e) => e.urls[0])).toContain('https://news.example/story');
    expect(r.entries.filter((e) => e.doi === '10.1234/jte.2019.001')).toHaveLength(1);
  });

  it('scholar: outbound title links and DOI-in-path links, container is the result body', () => {
    loadFixture('scholar.html');
    const r = scan();
    expect(r.entries).toHaveLength(2);
    expect(r.entries[0]!.kind).toBe('url');
    expect(r.entries[0]!.urls).toEqual(['https://publisher-one.example/article/123']);
    expect(r.entries[0]!.container.className).toBe('gs_ri');
    expect(r.entries[1]!.doi).toBe('10.7777/abc.456');
    expect(r.entries[1]!.urls[0]).toContain('onlinelibrary.example');
  });

  it('pubmed: DOIs from citation text, same-site links ignored', () => {
    loadFixture('pubmed.html');
    const r = scan();
    expect(dois(r)).toEqual(['10.4444/fr.2021.12', '10.4444/sm.2020.4']);
    expect(r.entries.every((e) => e.container.classList.contains('docsum-content'))).toBe(true);
    expect(r.entries).toHaveLength(2);
  });

  it('pmid: links and PMID text become pmid entries only when the container has no DOI', () => {
    document.body.innerHTML = `<ol>
      <li id="a"><a href="https://pubmed.ncbi.nlm.nih.gov/31631676/">PubMed</a></li>
      <li id="b">Alpha A. Title. J Test. 2020. PMID: 12345678</li>
      <li id="c">Beta B. Title. 2020. PMID 555 <a href="https://www.ncbi.nlm.nih.gov/pubmed/555">link</a> doi:10.1234/x.1</li>
      <li id="d"><a href="https://europepmc.org/article/MED/42">Europe PMC</a> <a href="https://pubmed.ncbi.nlm.nih.gov/42/">PubMed</a></li>
    </ol>`;
    const r = scan();
    const pm = r.entries.filter((e) => e.kind === 'pmid');
    expect(pm.map((e) => [e.container.id, e.pmid])).toEqual([['a', '31631676'], ['d', '42'], ['b', '12345678']]);
    expect(pm[0]!.urls).toEqual(['https://pubmed.ncbi.nlm.nih.gov/31631676/']);
    expect(dois(r)).toEqual(['10.1234/x.1']);
  });

  it('news: study links, publisher link; skips code, pre, textarea, nav', () => {
    loadFixture('news.html');
    const r = scan();
    expect(dois(r)).toEqual(['10.1111/news.2022.9']);
    const urls = r.entries.filter((e) => e.kind === 'url').map((e) => e.urls[0]);
    expect(urls).toEqual(['https://journal-of-test-flagging.example/articles/55', 'https://shop.example/coffee']);
  });

  it('free text: items under References until the next same-level heading, skipping DOI containers', () => {
    loadFixture('references.html');
    const r = scan(true);
    const texts = r.entries.filter((e) => e.kind === 'text');
    expect(texts.map((e) => e.text!.slice(0, 12))).toEqual(['Alpha, A., B', 'Gamma C, Del', 'Zeta, Z. (20']);
    expect(texts[0]!.emphasized).toEqual(['Journal of Test Flagging']);
    expect(dois(r)).toEqual(['10.1234/jte.2018.4']);
  });

  it('free text off finds no text entries', () => {
    loadFixture('references.html');
    expect(scan(false).entries.filter((e) => e.kind === 'text')).toHaveLength(0);
  });

  it('caps free-text entries at maxText', () => {
    const items = Array.from({ length: 20 }, (_, i) => `<li>Alpha, A., Beta, B. (2019). Study number ${i} of things. <i>Journal of Test Examples</i>, 12(3), 45-67.</li>`).join('');
    document.body.innerHTML = `<h2>References</h2><ol>${items}</ol>`;
    const reg = new Registry(document);
    const job = new ScanJob(document, reg, { freeText: true, maxText: 5 });
    while (!job.step(1000));
    expect(reg.entries.filter((e) => e.kind === 'text')).toHaveLength(5);
  });

  it('never marks links inside editors, code or SVG', () => {
    document.body.innerHTML = `
      <div contenteditable="true"><p><a href="https://doi.org/10.1000/edit.1">draft</a></p></div>
      <pre><a href="https://doi.org/10.1000/code.1">x</a></pre>
      <svg><a href="https://doi.org/10.1000/svg.1"><text>s</text></a></svg>
      <ol><li><a href="https://doi.org/10.1000/ok.1">ok</a></li></ol>`;
    expect(dois(scan())).toEqual(['10.1000/ok.1']);
  });
});

