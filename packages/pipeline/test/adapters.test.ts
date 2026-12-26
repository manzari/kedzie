import { describe, expect, it } from 'vitest';
import { bealls, parseBeallList, BEALLS_JOURNALS, BEALLS_PUBLISHERS } from '../src/adapters/bealls.ts';
import { doaj, DOAJ_URL } from '../src/adapters/doaj.ts';
import { hijacked, parseHijackedRow } from '../src/adapters/hijacked.ts';
import { localCsv } from '../src/adapters/local.ts';
import { EUTILS, medline, MEDLINE_URL, parseCatalog, parseMedline } from '../src/adapters/medline.ts';
import { retractionWatch, rwDate, RW_URL } from '../src/adapters/retraction-watch.ts';
import { spj, SPJ_BASE } from '../src/adapters/spj.ts';
import { download } from '../src/util.ts';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ctx, tmp } from './helpers.ts';

describe('doaj', () => {
  it('parses columns and takes date from the redirect target', async () => {
    const csv =
      'Journal title,Journal URL,Alternative title,Journal ISSN (print version),Journal EISSN (online version),Publisher\n' +
      '"Test Journal, The",https://www.example.org/tj/,TJ,0028-0836,1476-4687,Example Press Ltd\n' +
      'No Issn Journal,https://ex.example/,,,,Other\n';
    const c = await ctx({ [DOAJ_URL]: { body: csv, url: 'https://s3.example/doaj_journalcsv_20261010_2320_utf8.csv?sig=1' } });
    const d = await doaj(c, {});
    expect(d.meta.date).toBe('2026-10-10');
    expect(d.meta.dateLabel).toBe('10 Oct 2026');
    expect(d.journals[0]).toMatchObject({ title: 'Test Journal, The', altTitles: ['TJ'], issns: ['0028-0836', '1476-4687'], publisher: 'Example Press Ltd' });
    expect(d.journals[1]!.issns).toEqual([]);
  });
});

describe('medline', () => {
  const txt = `--------------------------------------------------------
JrId: 1
JournalTitle: Test medicine journal
MedAbbr: Test Med J
ISSN (Print): 0028-0836
ISSN (Online): 
IsoAbbr: Test Med J
NlmId: 111
--------------------------------------------------------
JrId: 2
JournalTitle: [Foo bar] The Foo review
MedAbbr: Foo Rev
ISSN (Print): 
ISSN (Online): 1476-4687
IsoAbbr: Foo Rev.
NlmId: 222
--------------------------------------------------------
JrId: 3
JournalTitle: Dropped journal
MedAbbr: Drop J
ISSN (Print): 
ISSN (Online): 
IsoAbbr: Drop J
NlmId: 333
`;
  const rec = (id: string, title: string, issn: string, status: string) => `<NLMCatalogRecord Owner="NLM" Status="Completed">
    <NlmUniqueID>${id}</NlmUniqueID>
    <TitleMain><Title Sort="0">${title}.</Title></TitleMain>
    <MedlineTA>TA ${id}</MedlineTA>
    <TitleRelated><ISSN IssnType="Undetermined">9999-9999</ISSN></TitleRelated>
    <IndexingSourceList><IndexingSource><IndexingSourceName IndexingStatus="${status}">MEDLINE</IndexingSourceName></IndexingSource></IndexingSourceList>
    <ISSN ValidYN="Y" IssnType="Electronic">${issn}</ISSN>
  </NLMCatalogRecord>`;
  const xml = `<NLMCatalogRecordSet>${rec('111', 'Test medicine journal', '1476-4687', 'Currently-indexed')}${rec('222', 'Foo &amp; bar', '', 'Currently-indexed')}${rec('333', 'Dropped journal', '', 'Previously-indexed')}</NLMCatalogRecordSet>`;
  const routes = (headers?: Record<string, string>) => ({
    [MEDLINE_URL]: { body: txt, headers },
    [`${EUTILS}/esearch.fcgi?db=nlmcatalog&term=currentlyindexed%5BAll%5D&retmax=10000&retmode=json`]: JSON.stringify({ esearchresult: { count: '3', idlist: ['1', '2', '3'] } }),
    [`${EUTILS}/efetch.fcgi?db=nlmcatalog&id=1,2,3&retmode=xml`]: xml,
  });
  it('parses blocks, abbreviations and bracketed titles', () => {
    const j = parseMedline(txt);
    expect(j).toHaveLength(3);
    expect(j[0]).toMatchObject({ title: 'Test medicine journal', altTitles: ['Test Med J'], issns: ['0028-0836'], nlmId: '111' });
    expect(j[1]).toMatchObject({ title: 'The Foo review', altTitles: ['Foo bar', 'Foo Rev', 'Foo Rev.'], issns: ['1476-4687'] });
  });
  it('keeps only currently indexed journals and joins abbreviations by NLM id', async () => {
    const d = await medline(await ctx(routes({ 'last-modified': 'Tue, 03 Nov 2026 11:00:39 GMT' })), {});
    expect(d.meta.date).toBe('2026-11-03');
    expect(d.journals.map((j) => j.title)).toEqual(['Test medicine journal', 'The Foo review']);
    expect(d.journals[0]).toMatchObject({ altTitles: ['Test Med J', 'TA 111'], issns: ['0028-0836', '1476-4687'] });
  });
  it('parses catalog records and ignores related-title ISSNs', () => {
    const r = parseCatalog(xml);
    expect(r).toHaveLength(2);
    expect(r[1]).toMatchObject({ title: 'Foo & bar', issns: [] });
    expect(r[0]!.issns).toEqual(['1476-4687']);
  });
});

describe('retraction watch', () => {
  it('maps nature, DOI and date', async () => {
    const csv =
      'Record ID,Title,RetractionDate,OriginalPaperDOI,RetractionNature\n' +
      '1,A,11/30/2025 0:00,10.1007/S10876-024-02712-Y,Retraction\n' +
      '1,A,11/30/2025 0:00,10.1007/S10876-024-02712-Y,Retraction\n' +
      '2,B,1/2/2024 0:00,https://doi.org/10.1000/abc.1,Expression of concern\n' +
      '3,C,3/4/2021 0:00,10.1000/abc.2,Correction\n' +
      '4,D,3/4/2021 0:00,10.1000/abc.3,Reinstatement\n' +
      '5,E,3/4/2021 0:00,unavailable,Retraction\n' +
      '6,F,bad,10.1000/abc.4,Retraction\n';
    const d = await retractionWatch(await ctx({ [RW_URL]: csv }), {});
    expect(d.notices).toEqual([
      ['10.1007/s10876-024-02712-y', 'retraction', '2025-11-30'],
      ['10.1000/abc.1', 'expression-of-concern', '2024-01-02'],
      ['10.1000/abc.2', 'correction', '2021-03-04'],
      ['10.1000/abc.3', 'reinstatement', '2021-03-04'],
    ]);
    expect(rwDate('12/31/2020 0:00')).toBe('2020-12-31');
  });
});

describe('hijacked', () => {
  it('maps clone domain to the original journal', () => {
    const r = {
      'Journal title': 'Journal of Test Flagging (clone)',
      URL: 'http://www.clone-test.example/journal/',
      'ISSN': '0028-0836',
      'Original journal title': 'Journal of Test Originals',
      'Original ISSN': '1476-4687',
    };
    expect(parseHijackedRow(r)).toEqual([
      { url: 'clone-test.example/journal', title: 'Journal of Test Originals', issns: ['1476-4687', '0028-0836'], source: 'hijacked' },
    ]);
  });
  it('reads a local CSV', async () => {
    const dir = await tmp();
    const p = join(dir, 'h.csv');
    await writeFile(p, 'Journal,URL,Original journal\nX,https://a.test/,Journal of Test Originals\nY,,Z\n');
    const d = await hijacked(await ctx({}), { csvPath: p });
    expect(d.hijacked).toHaveLength(1);
    expect(d.meta.redistributable).toBe(false);
  });
});

describe('bealls', () => {
  const html = `<html><body><div class="entry-content"><ul>
    <li><a href="http://web.archive.org/web/20170118114907/http://pub-test.example/">Test Publisher One</a></li>
    <li>Test Publisher Two</li>
    <li><a href="https://scholarlyoa.com/x">Self link</a></li></ul></div></body></html>`;
  it('extracts names and cleans wayback links', () => {
    expect(parseBeallList(html)).toEqual([
      { name: 'Test Publisher One', url: 'http://pub-test.example/' },
      { name: 'Test Publisher Two' },
      { name: 'Self link' },
    ]);
  });
  it('builds a mixed source with a fixed label', async () => {
    const c = await ctx({ [BEALLS_PUBLISHERS]: html, [BEALLS_JOURNALS]: '<div class="entry-content"><li>Journal of Test Flagging</li></div>' });
    const d = await bealls(c, {});
    expect(d.meta.dateLabel).toBe('2017 snapshot');
    expect(d.publishers).toHaveLength(3);
    expect(d.journals[0]!.title).toBe('Journal of Test Flagging');
  });
});

describe('local csv', () => {
  it('maps configured columns, level mixed splits publishers', async () => {
    const dir = await tmp();
    const p = join(dir, 'l.csv');
    await writeFile(p, 'Name,ISSN,Kind\nJournal of Test Flagging,0028-0836,Journal\nTest Publisher,,Publisher\n');
    const d = await localCsv({ name: 'cab', path: p, kind: 'blacklist', level: 'mixed', date: '2026-01-05', licence: 'x', columns: { title: 'Name', issn: 'ISSN', type: 'Kind' } });
    expect(d.meta.id).toBe('local-cab');
    expect(d.meta.dateLabel).toBe('5 Jan 2026');
    expect(d.journals).toHaveLength(1);
    expect(d.publishers).toEqual([{ name: 'Test Publisher', urls: [] }]);
  });
});

describe('download', () => {
  it('retries on 429 then succeeds, and reuses cache', async () => {
    let n = 0;
    const c = await ctx({});
    c.fetchImpl = (async () => (++n < 3 ? new Response('', { status: 429 }) : new Response('ok'))) as typeof fetch;
    await download(c, 'https://x.test/a', 'a.txt', { reuse: true });
    expect(n).toBe(3);
    await download(c, 'https://x.test/a', 'a.txt', { reuse: true });
    expect(n).toBe(3);
  });
  it('fails on 404 without retrying', async () => {
    await expect(download(await ctx({}), 'https://x.test/none', 'n.txt')).rejects.toThrow(/404/);
  });
});

describe('spj', () => {
  it('reads journals, publishers and clone domains with URLs and no ISSNs', async () => {
    const c = await ctx({
      [`${SPJ_BASE}journals.csv`]: { body: 'url,name,abbr\nhttp://www.journal-of-test-flagging.example/home,Journal of Test Flagging,JTF\n,Nameless,\n' },
      [`${SPJ_BASE}publishers.csv`]: { body: 'url,name,abbr,\nhttp://invented-press.example/,Invented Press,,\n' },
      [`${SPJ_BASE}hijacked.csv`]: { body: 'hijacked,hijackedabbr,hijackedurl,althijackedurl,authentic,authenticabbr,authenticurl\nJournal of Real Things,,http://clone.example/,www.clone2.example,Journal of Real Things,,http://real.example/\n' },
    });
    const d = await spj(c, {});
    expect(d.meta).toMatchObject({ id: 'spj', kind: 'blacklist', redistributable: true, defaultEnabled: false, dateLabel: '2017 snapshot' });
    expect(d.journals).toEqual([{ title: 'Journal of Test Flagging', issns: [], urls: ['journal-of-test-flagging.example/home'] }, { title: 'Nameless', issns: [] }]);
    expect(d.publishers).toEqual([{ name: 'Invented Press', urls: ['invented-press.example'] }]);
    expect(d.hijacked.map((h) => h.url)).toEqual(['clone.example', 'clone2.example']);
  });
});
