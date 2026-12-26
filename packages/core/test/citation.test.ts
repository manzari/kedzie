import { describe, expect, it } from 'vitest';
import { journalNameCandidates, looksLikeCitation, parseCitation, validateCandidate } from '../src/index.ts';

const APA = 'Smith, J. A., & Jones, B. (2020). Effects of invented sleep patterns on memory. Journal of Test Studies, 12(3), 45-52. https://doi.org/10.1000/abc.1';
const VAN = 'Smith JA, Jones B, Lee C. Effects of invented sleep patterns on memory. J Test Stud. 2020;12(3):45-52.';
const IEEE = 'J. Smith and B. Jones, "Effects of invented sleep patterns on memory," IEEE Trans. Test Syst., vol. 12, no. 3, pp. 45-52, 2020.';
const HARVARD = "Smith, J. and Jones, B. (2020) 'Effects of invented sleep patterns on memory', Journal of Test Studies, 12(3), pp. 45-52.";

describe('looksLikeCitation', () => {
  it.each([APA, VAN, IEEE, HARVARD])('accepts %s', (s) => expect(looksLikeCitation(s)).toBe(true));
  it('rejects non-citations', () => {
    for (const s of [
      'Hello world',
      '',
      'In 2020, Smith, who was born in Ulm, moved to Berlin and opened a small bakery on the corner.',
      'The weather was sunny on 12 May 2021 and everybody went to the park for a picnic with friends.',
      'x'.repeat(2000),
      'Smith J. (2020). Short.',
    ]) expect(looksLikeCitation(s)).toBe(false);
  });
});

describe('parseCitation', () => {
  it('parses APA', () => {
    const p = parseCitation(APA);
    expect(p).toMatchObject({ year: 2020, doi: '10.1000/abc.1', title: 'Effects of invented sleep patterns on memory', journal: 'Journal of Test Studies' });
    expect(p.authorsFamily).toEqual(['Smith', 'Jones']);
  });
  it('parses Vancouver', () => {
    const p = parseCitation(VAN);
    expect(p).toMatchObject({ year: 2020, title: 'Effects of invented sleep patterns on memory', journal: 'J Test Stud' });
    expect(p.authorsFamily).toEqual(['Smith', 'Jones', 'Lee']);
  });
  it('parses IEEE', () => {
    const p = parseCitation(IEEE);
    expect(p).toMatchObject({ year: 2020, title: 'Effects of invented sleep patterns on memory' });
    expect(p.authorsFamily).toEqual(['Smith', 'Jones']);
  });
  it('parses Harvard', () => {
    const p = parseCitation(HARVARD);
    expect(p).toMatchObject({ year: 2020, title: 'Effects of invented sleep patterns on memory', journal: 'Journal of Test Studies' });
    expect(p.authorsFamily).toEqual(['Smith', 'Jones']);
  });
  it('never throws', () => {
    for (const s of ['', ' ', '((((', '"', '10.', '\u0000\ud800', 'a'.repeat(5000), '. . . .', '“”', '1.', '[1]']) {
      expect(() => parseCitation(s)).not.toThrow();
      expect(parseCitation(s).text).toBe(s);
    }
  });
});

describe('validateCandidate', () => {
  const cand = { title: 'Effects of invented sleep patterns on memory', years: [2019, 2020], authorsFamily: ['Smith', 'Jones'] };
  it('accepts a matching candidate', () => {
    const r = validateCandidate(VAN, cand);
    expect(r).toMatchObject({ ok: true, yearOk: true, authorOk: true, titleScore: 1 });
    expect(r.score).toBeGreaterThan(0.99);
  });
  it('strips diacritics and case', () => {
    expect(validateCandidate('MÜLLER K. Sleep patterns and memory. J Test. 2020', { title: 'Sleep patterns and memory', years: [2020], authorsFamily: ['Müller'] }).ok).toBe(true);
  });
  it('rejects wrong title, year or author', () => {
    expect(validateCandidate(VAN, { ...cand, title: 'Completely different subject of rocket engines' }).ok).toBe(false);
    expect(validateCandidate(VAN, { ...cand, years: [2015] })).toMatchObject({ ok: false, yearOk: false });
    expect(validateCandidate(VAN, { ...cand, authorsFamily: ['Nguyen'] })).toMatchObject({ ok: false, authorOk: false });
    expect(validateCandidate(VAN, { ...cand, authorsFamily: [] }).ok).toBe(false);
    expect(validateCandidate(VAN, { years: [2020], authorsFamily: ['Smith'] }).ok).toBe(false);
  });
  it('year must be a whole number', () => {
    expect(validateCandidate('Smith J. Sleep patterns. 12020', { title: 'Sleep patterns', years: [2020], authorsFamily: ['Smith'] }).yearOk).toBe(false);
  });
});

describe('journalNameCandidates', () => {
  it('lists emphasised first, then segments', () => {
    const c = journalNameCandidates(APA, ['Journal of Test Studies']);
    expect(c[0]).toBe('Journal of Test Studies');
    expect(c.filter((x) => x === 'Journal of Test Studies')).toHaveLength(1);
  });
  it('finds abbreviated names with dots', () => {
    expect(journalNameCandidates('Smith JA. Sleep patterns and memory. J. Clin. Invest. 2020;12:45-52.')).toContain('J Clin Invest');
    expect(journalNameCandidates(VAN)).toContain('J Test Stud');
  });
  it('respects word limits and never throws', () => {
    for (const c of journalNameCandidates(APA)) expect(c.split(' ').length).toBeLessThanOrEqual(12);
    expect(journalNameCandidates('')).toEqual([]);
  });
});
