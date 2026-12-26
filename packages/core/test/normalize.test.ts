import { describe, expect, it } from 'vitest';
import {
  expandAbbreviations, extractDois, extractPmidsFromUrl, normalizePmid, extractIssns, normalizeDoi, normalizeIssn, normalizePublisher,
  normalizeTitle, titleKeys, urlKey, urlKeyCandidates,
} from '../src/index.ts';

describe('ISSN', () => {
  it.each(['1932-6203', '0028-0836', '1476-4687', '2050-084X'])('accepts %s', (i) => {
    expect(normalizeIssn(i)).toBe(i);
  });
  it('accepts loose forms', () => {
    expect(normalizeIssn('19326203')).toBe('1932-6203');
    expect(normalizeIssn('2050 084x')).toBe('2050-084X');
    expect(normalizeIssn('ISSN 2050-084X')).toBe('2050-084X');
    expect(normalizeIssn(' ISSN: 0028-0836 ')).toBe('0028-0836');
  });
  it('rejects bad check digits and shapes', () => {
    expect(normalizeIssn('1932-6204')).toBeNull();
    expect(normalizeIssn('2050-0840')).toBeNull();
    expect(normalizeIssn('1234-56')).toBeNull();
    expect(normalizeIssn('abcd-efgh')).toBeNull();
    expect(normalizeIssn('')).toBeNull();
  });
  it('extracts unique valid ISSNs from text in order', () => {
    const t = 'ISSN 1476-4687 (online), 0028-0836 (print); again 1476-4687; bogus 1234-5678; 2050-084X.';
    expect(extractIssns(t)).toEqual(['1476-4687', '0028-0836', '2050-084X']);
  });
  it('does not pick ISSNs out of longer digit runs', () => {
    expect(extractIssns('12345-67890')).toEqual([]);
  });
});

describe('DOI', () => {
  const want = '10.1371/journal.pone.0123456';
  it.each([
    'https://doi.org/10.1371/journal.pone.0123456',
    'http://dx.doi.org/10.1371/JOURNAL.PONE.0123456',
    'doi:10.1371/journal.pone.0123456',
    'DOI 10.1371/journal.pone.0123456',
    'doi: 10.1371/journal.pone.0123456',
    '10.1371%2Fjournal.pone.0123456',
    'https://doi.org/10.1371%2Fjournal.pone.0123456',
    '10.1371/journal.pone.0123456.',
    '10.1371/journal.pone.0123456),',
    '10.1371/journal.pone.0123456/',
    '"10.1371/journal.pone.0123456"',
  ])('normalises %s', (s) => {
    expect(normalizeDoi(s)).toBe(want);
  });
  it('keeps balanced parentheses', () => {
    expect(normalizeDoi('10.1002/(sici)1097-4571(199806)49:8<693::aid-asi4>3.0.co;2-o')).toContain('(199806)49');
    expect(normalizeDoi('10.1016/s0140-6736(20)30183-5)')).toBe('10.1016/s0140-6736(20)30183-5');
  });
  it('rejects non-DOIs', () => {
    expect(normalizeDoi('10.12/abc')).toBeNull();
    expect(normalizeDoi('11.1234/abc')).toBeNull();
    expect(normalizeDoi('https://example.test/x')).toBeNull();
    expect(normalizeDoi('10.1234/')).toBeNull();
  });
  it('extracts from URL paths and queries', () => {
    expect(extractDois('https://onlinelibrary.example.test/doi/10.1002/abc.123')).toEqual(['10.1002/abc.123']);
    expect(extractDois('https://x.example.test/doi/full/10.1002/x.1')).toEqual(['10.1002/x.1']);
    expect(extractDois('https://x.example.test/doi/abs/10.1002%2Fx.1?role=tab')).toEqual(['10.1002/x.1']);
    expect(extractDois('https://x.example.test/go?doi=10.1002/x.1&y=2')).toEqual(['10.1002/x.1']);
  });
  it('extracts unique DOIs from prose', () => {
    const t = 'See https://doi.org/10.1000/abc.1, and doi:10.1000/ABC.1; also (10.2000/xyz-2).';
    expect(extractDois(t)).toEqual(['10.1000/abc.1', '10.2000/xyz-2']);
  });
});

describe('urlKey', () => {
  it('normalises', () => {
    expect(urlKey('https://www.MDPI.com/journal/nutrients/?x')).toBe('mdpi.com/journal/nutrients');
    expect(urlKey('http://example.test:8080/a/b/#h')).toBe('example.test/a/b');
    expect(urlKey('example.test')).toBe('example.test');
    expect(urlKey('www.example.test/x/')).toBe('example.test/x');
    expect(urlKey('https://user:pw@example.test/')).toBe('example.test');
  });
  it('rejects non-http', () => {
    expect(urlKey('ftp://example.test')).toBeNull();
    expect(urlKey('mailto:a@example.test')).toBeNull();
    expect(urlKey('javascript:void(0)')).toBeNull();
    expect(urlKey('')).toBeNull();
  });
});

describe('urlKeyCandidates', () => {
  it('walks path, host, parents', () => {
    expect(urlKeyCandidates('https://journals.pub.example.test/a/b/c?q=1')).toEqual([
      'journals.pub.example.test/a/b/c',
      'journals.pub.example.test/a/b',
      'journals.pub.example.test/a',
      'journals.pub.example.test',
      'pub.example.test',
      'example.test',
    ]);
  });
  it('handles co.uk and never returns a bare suffix', () => {
    expect(urlKeyCandidates('https://www.journals.example.co.uk/x')).toEqual([
      'journals.example.co.uk/x',
      'journals.example.co.uk',
      'example.co.uk',
    ]);
    expect(urlKeyCandidates('https://sub.uni.ac.in')).toEqual(['sub.uni.ac.in', 'uni.ac.in']);
    for (const u of ['https://a.b.example.com.au/p', 'https://a.example.test']) {
      const c = urlKeyCandidates(u);
      expect(c).not.toContain('co.uk');
      expect(c).not.toContain('com.au');
      expect(c).not.toContain('test');
    }
    expect(urlKeyCandidates('https://co.uk')).toEqual([]);
    expect(urlKeyCandidates('https://localhost/x')).toEqual([]);
  });
  it('returns nothing for non-http and no parents for IPs', () => {
    expect(urlKeyCandidates('ftp://example.test')).toEqual([]);
    expect(urlKeyCandidates('http://10.0.0.1/a')).toEqual(['10.0.0.1/a', '10.0.0.1']);
  });
});

describe('titles', () => {
  it('normalises titles', () => {
    expect(normalizeTitle('The Journal of X & Y.')).toBe('journal of x and y');
    expect(normalizeTitle('Zeitschrift für Ökologie')).toBe('zeitschrift fur okologie');
    expect(normalizeTitle("Beall's  Journal-of   Things")).toBe('bealls journal of things');
    expect(normalizeTitle('')).toBe('');
  });
  it('expands abbreviations', () => {
    expect(expandAbbreviations('J. Clin. Invest.')).toBe('journal clinical investigation');
    expect(expandAbbreviations('Int J Res Soc Sci')).toBe('international journal research society science');
    expect(expandAbbreviations('Journal of Clinical Investigation')).toBe('journal of clinical investigation');
  });
  it('titleKeys are unique and non-empty', () => {
    expect(titleKeys('J. Clin. Invest.')).toEqual(['j clin invest', 'journal clinical investigation']);
    expect(titleKeys('Journal of Tests')).toEqual(['journal of tests']);
    expect(titleKeys('...')).toEqual([]);
  });
  it('normalises publishers', () => {
    expect(normalizePublisher('Test Publishing Group Ltd.')).toBe('test publishing group');
    expect(normalizePublisher('Science Publishing Group')).not.toBe(normalizePublisher('Science Press'));
    expect(normalizePublisher('Invented Publications Private Limited')).toBe('invented publications');
    expect(normalizePublisher('Example Verlag GmbH')).toBe('example verlag');
    expect(normalizePublisher('Example B.V.')).toBe('example');
    expect(normalizePublisher('Press')).toBe('press');
    expect(normalizePublisher('Group Inc')).toBe('group');
    expect(normalizePublisher('Pretend & Sons, Inc.')).toBe('pretend and sons');
  });
});

describe('extractDoisFromUrl', () => {
  it('strips view suffixes and preprint versions', async () => {
    const { extractDoisFromUrl } = await import('../src/normalize.ts');
    expect(extractDoisFromUrl('https://link.springer.com/content/pdf/10.1007/s10479-020-03612-x.pdf')).toEqual(['10.1007/s10479-020-03612-x']);
    expect(extractDoisFromUrl('https://onlinelibrary.wiley.com/doi/10.1002/anie.201912345/full')).toEqual(['10.1002/anie.201912345']);
    expect(extractDoisFromUrl('https://www.biorxiv.org/content/10.1101/2020.03.01.123456v2.full.pdf')).toEqual(['10.1101/2020.03.01.123456']);
    expect(extractDoisFromUrl('https://doi.org/10.1371/journal.pone.0000001?x=1')).toEqual(['10.1371/journal.pone.0000001']);
    expect(extractDoisFromUrl('https://files.example/doi/10.5555/test.pdf.1/paper.pdf')).toEqual(['10.5555/test.pdf.1']);
    expect(extractDoisFromUrl('https://genome.cshlp.org/content/10.1101/gr.123456.111')).toEqual(['10.1101/gr.123456.111']);
  });
});

describe('PMID', () => {
  it('normalises', () => {
    expect(normalizePmid(' 31631676 ')).toBe('31631676');
    expect(normalizePmid('0031631676'.slice(1))).toBe('31631676');
    expect(normalizePmid('PMID: 42')).toBe('42');
    expect(normalizePmid('007')).toBe('7');
    for (const bad of ['', '0', 'abc', '1234567890', '12a']) expect(normalizePmid(bad)).toBeNull();
  });
  it('extracts from URLs', () => {
    expect(extractPmidsFromUrl('https://pubmed.ncbi.nlm.nih.gov/31631676/')).toEqual(['31631676']);
    expect(extractPmidsFromUrl('https://pubmed.ncbi.nlm.nih.gov/31631676/?from_term=x')).toEqual(['31631676']);
    expect(extractPmidsFromUrl('https://www.ncbi.nlm.nih.gov/pubmed/31631676')).toEqual(['31631676']);
    expect(extractPmidsFromUrl('https://europepmc.org/article/MED/31631676')).toEqual(['31631676']);
    expect(extractPmidsFromUrl('https://pubmed.ncbi.nlm.nih.gov/?term=cancer')).toEqual([]);
    expect(extractPmidsFromUrl('https://example.test/pubmed/31631676')).toEqual([]);
  });
});
