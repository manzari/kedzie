// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { identify, identifyFromUrl } from '../src/content/identify.ts';

function page(html: string, url = 'https://pub.example/article/1'): ReturnType<typeof identify> {
  const doc = new DOMParser().parseFromString(`<!doctype html><html><head>${html}</head><body></body></html>`, 'text/html');
  return identify(doc, url);
}

describe('identify', () => {
  it('reads Highwire tags with every ISSN', () => {
    const r = page(`
      <meta name="citation_doi" content="doi:10.1371/journal.pone.0001234">
      <meta name="citation_issn" content="1932-6203">
      <meta name="citation_eissn" content="2050-084X">
      <meta name="citation_journal_title" content=" PLOS ONE ">
      <meta name="citation_publisher" content="Public Library of Science">`);
    expect(r.doi).toBe('10.1371/journal.pone.0001234');
    expect(r.issns).toEqual(['1932-6203', '2050-084X']);
    expect(r.journalTitle).toBe('PLOS ONE');
    expect(r.publisher).toBe('Public Library of Science');
    expect(r.via).toContain('citation-meta');
    expect(r.via).toContain('domain');
    expect(r.url).toBe('https://pub.example/article/1');
  });

  it('reads PRISM case-insensitively', () => {
    const r = page(`
      <meta name="PRISM.issn" content="0028-0836">
      <meta name="prism.eIssn" content="1476-4687">
      <meta name="prism.doi" content="10.1038/test">
      <meta name="prism.publicationName" content="Nature">`);
    expect(r.issns).toEqual(['0028-0836', '1476-4687']);
    expect(r.doi).toBe('10.1038/test');
    expect(r.journalTitle).toBe('Nature');
    expect(r.via).toContain('prism');
  });

  it('reads Dublin Core', () => {
    const r = page(`
      <meta name="DC.Identifier" content="https://doi.org/10.5555/test.dc.1">
      <meta name="dc.source" content="Journal of Test Things">
      <meta name="DC.Publisher" content="Sample Press">`);
    expect(r.doi).toBe('10.5555/test.dc.1');
    expect(r.journalTitle).toBe('Journal of Test Things');
    expect(r.publisher).toBe('Sample Press');
    expect(r.via).toContain('dublin-core');
  });

  it('reads a JSON-LD @graph with isPartOf chain', () => {
    const ld = {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebPage', '@id': '#page' },
        {
          '@type': 'ScholarlyArticle',
          identifier: { '@type': 'PropertyValue', propertyID: 'DOI', value: '10.5555/test.ld.1' },
          isPartOf: { '@id': '#issue' },
        },
        { '@type': 'PublicationIssue', '@id': '#issue', isPartOf: { '@id': '#vol' } },
        { '@type': 'PublicationVolume', '@id': '#vol', isPartOf: { '@id': '#journal' } },
        { '@type': 'Periodical', '@id': '#journal', name: 'Journal of Test Graphs', issn: ['1932-6203'], publisher: { '@type': 'Organization', name: 'Graph Press' } },
      ],
    };
    const r = page(`<script type="application/ld+json">${JSON.stringify(ld)}</script>`);
    expect(r.doi).toBe('10.5555/test.ld.1');
    expect(r.issns).toEqual(['1932-6203']);
    expect(r.journalTitle).toBe('Journal of Test Graphs');
    expect(r.publisher).toBe('Graph Press');
    expect(r.via).toContain('json-ld');
  });

  it('reads inline nested JSON-LD in an array', () => {
    const ld = [{ '@type': ['Article'], sameAs: 'https://doi.org/10.5555/test.ld.2', isPartOf: { '@type': 'Periodical', name: 'Nested Journal', issn: '2050-084X' } }];
    const r = page(`<script type="application/ld+json">${JSON.stringify(ld)}</script>`);
    expect(r.doi).toBe('10.5555/test.ld.2');
    expect(r.issns).toEqual(['2050-084X']);
    expect(r.journalTitle).toBe('Nested Journal');
  });

  it('tolerates malformed JSON-LD', () => {
    const r = page(`<script type="application/ld+json">{ not json</script><meta name="citation_issn" content="1932-6203">`);
    expect(r.issns).toEqual(['1932-6203']);
  });

  it('prefers Highwire over later signals but merges ISSNs', () => {
    const r = page(`
      <meta name="citation_journal_title" content="First">
      <meta name="prism.publicationName" content="Second">
      <meta name="prism.issn" content="0028-0836">`);
    expect(r.journalTitle).toBe('First');
    expect(r.issns).toEqual(['0028-0836']);
    expect(r.via).toEqual(['citation-meta', 'prism', 'domain']);
  });

  it('falls back to a DOI in the URL', () => {
    const r = page('', 'https://onlinelibrary.example/doi/full/10.5555/test.url.1');
    expect(r.doi).toBe('10.5555/test.url.1');
    expect(r.via).toEqual(['url-doi', 'domain']);
  });

  it('falls back to the domain only', () => {
    const r = page('<title>Hello</title>');
    expect(r.doi).toBeUndefined();
    expect(r.issns).toBeUndefined();
    expect(r.via).toEqual(['domain']);
    expect(r.isPdf).toBe(false);
  });

  it('identifies PDFs from the URL alone', () => {
    const r = identifyFromUrl('https://files.example/doi/10.5555/test.pdf.1/paper.pdf');
    expect(r.isPdf).toBe(true);
    expect(r.doi).toBe('10.5555/test.pdf.1');
  });

  it('gives no url for non-web pages', () => {
    const r = identifyFromUrl('chrome://extensions');
    expect(r.url).toBeUndefined();
    expect(r.via).toEqual([]);
  });

  describe('DOI from the page when meta tags have none', () => {
    const doc = (body: string, head = '') => new DOMParser().parseFromString(`<!doctype html><html><head>${head}</head><body>${body}</body></html>`, 'text/html');
    it('uses the canonical link', () => {
      const r = identify(doc('', '<link rel="canonical" href="https://pub.example/doi/10.5555/canon.1">'), 'https://pub.example/a/1');
      expect(r.doi).toBe('10.5555/canon.1');
      expect(r.via).toContain('page-doi');
    });
    it('uses a DOI element in the article header, not the reference list', () => {
      const body = `<header><span class="article-doi">https://doi.org/10.5555/own.1</span></header>
        <h2>References</h2><ol class="references"><li><a href="https://doi.org/10.5555/cited.1">x</a></li></ol>`;
      expect(identify(doc(body), 'https://pub.example/a/1').doi).toBe('10.5555/own.1');
    });
    it('takes the first doi.org link only before the references', () => {
      const body = `<p>Published version: <a href="https://doi.org/10.5555/own.2">doi</a></p>
        <h2>References</h2><ol><li><a href="https://doi.org/10.5555/cited.2">x</a></li></ol>`;
      expect(identify(doc(body), 'https://pub.example/a/2').doi).toBe('10.5555/own.2');
    });
    it('ignores DOIs that only appear in references or related lists', () => {
      const refsOnly = `<p>Story text.</p><h2>References</h2><ol><li><a href="https://doi.org/10.5555/cited.3">x</a></li></ol>`;
      expect(identify(doc(refsOnly), 'https://news.example/s').doi).toBeUndefined();
      const related = `<aside class="related-articles"><a href="https://doi.org/10.5555/other.1">other</a></aside>`;
      expect(identify(doc(related), 'https://news.example/s').doi).toBeUndefined();
    });
    it('never overrides a DOI from meta tags', () => {
      const r = identify(doc('<a href="https://doi.org/10.5555/link.1">x</a>', '<meta name="citation_doi" content="10.5555/meta.1">'), 'https://pub.example/a');
      expect(r.doi).toBe('10.5555/meta.1');
      expect(r.via).not.toContain('page-doi');
    });
  });
});

