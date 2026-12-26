process.env['PIPELINE_PACE_MS'] = '0';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkShrink } from '../src/guard.ts';
import { configFingerprint, runPipeline } from '../src/index.ts';
import { mockFetch, tmp } from './helpers.ts';

const DOAJ = 'Journal title,Journal URL,Alternative title,Journal ISSN (print version),Journal EISSN (online version),Publisher\nJ1,https://a.example,,0028-0836,,P\nJ2,https://b.example,,1476-4687,,P\n';
const MED = '----------\nJrId: 1\nJournalTitle: Med one\nMedAbbr: M1\nISSN (Print): 0028-0836\nISSN (Online): \nIsoAbbr: M1\nNlmId: 5\n';
const CAT = '<NLMCatalogRecordSet><NLMCatalogRecord Owner="NLM"><NlmUniqueID>5</NlmUniqueID><TitleMain><Title>Med one.</Title></TitleMain><IndexingSourceName IndexingStatus="Currently-indexed">MEDLINE</IndexingSourceName></NLMCatalogRecord></NLMCatalogRecordSet>';
const RW = 'Record ID,RetractionDate,OriginalPaperDOI,RetractionNature\n1,1/1/2020 0:00,10.1000/a,Retraction\n';

const routes = (doaj = DOAJ) => ({
  'https://doaj.org/csv': doaj,
  'https://ftp.ncbi.nlm.nih.gov/pubmed/J_Medline.txt': MED,
  'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=nlmcatalog&term=currentlyindexed%5BAll%5D&retmax=10000&retmode=json': JSON.stringify({ esearchresult: { count: '1', idlist: ['9'] } }),
  'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=nlmcatalog&id=9&retmode=xml': CAT,
  'https://gitlab.com/crossref/retraction-watch-data/-/raw/main/retraction_watch.csv': RW,
});

async function cfgFile(dir: string): Promise<string> {
  const p = join(dir, 'cfg.json');
  await writeFile(p, JSON.stringify({ sources: {}, local: [] }));
  return p;
}

describe('runPipeline', () => {
  it('writes index and meta atomically with matching sha256', async () => {
    const dir = await tmp();
    const r = await runPipeline({ outDir: join(dir, 'out'), configPath: await cfgFile(dir), cacheDir: join(dir, 'c'), fetchImpl: mockFetch(routes()) });
    const bytes = await readFile(r.indexPath);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(r.meta.sha256);
    expect(r.meta.bytes).toBe(bytes.length);
    expect(r.meta.sourceCounts).toEqual({ doaj: 2, medline: 1, 'retraction-watch': 1 });
    const idx = JSON.parse(bytes.toString());
    expect(idx.format).toBe(1);
    expect(idx.journals).toHaveLength(2);
    expect(bytes.toString()).not.toContain('\n');
    expect(JSON.parse(await readFile(r.metaPath, 'utf8')).sha256).toBe(r.meta.sha256);
    expect(r.meta.configSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(r.meta.configSha256).toBe(await configFingerprint(await cfgFile(dir)));
  });

  it('shrink guard blocks a >10% drop unless allowed, and writes nothing on failure', async () => {
    const dir = await tmp();
    const opts = { outDir: join(dir, 'out'), configPath: await cfgFile(dir), cacheDir: join(dir, 'c') };
    const big = DOAJ + Array.from({ length: 20 }, (_, i) => `X${i},,,,,P`).join('\n') + '\n';
    const first = await runPipeline({ ...opts, fetchImpl: mockFetch(routes(big)) });
    await expect(runPipeline({ ...opts, fetchImpl: mockFetch(routes()) })).rejects.toThrow(/shrink/i);
    expect((await readFile(first.metaPath, 'utf8'))).toContain(first.meta.sha256);
    const ok = await runPipeline({ ...opts, allowShrink: true, fetchImpl: mockFetch(routes()) });
    expect(ok.meta.sourceCounts.doaj).toBe(2);
  });

  it('throws when an enabled source returns zero entries', async () => {
    const dir = await tmp();
    await expect(
      runPipeline({ outDir: join(dir, 'out'), configPath: await cfgFile(dir), cacheDir: join(dir, 'c'), fetchImpl: mockFetch(routes('Journal title\n')) }),
    ).rejects.toThrow(/0 entries/);
  });

  it('compiles a configured local list and leaves default-off sources out', async () => {
    const dir = await tmp();
    await writeFile(join(dir, 'l.csv'), 'Title,ISSN\nJournal of Test Flagging,0028-0836\n');
    const cfg = join(dir, 'cfg.json');
    await writeFile(cfg, JSON.stringify({ sources: {}, local: [{ name: 'lic', path: 'l.csv', kind: 'blacklist', level: 'journal', date: '2026-01-01', licence: 'x', columns: { title: 'Title', issn: 'ISSN' } }] }));
    const r = await runPipeline({ outDir: join(dir, 'out'), configPath: cfg, cacheDir: join(dir, 'c'), fetchImpl: mockFetch(routes()) });
    expect(Object.keys(r.meta.sourceCounts)).toEqual(['doaj', 'medline', 'retraction-watch', 'local-lic']);
    const idx = JSON.parse(await readFile(r.indexPath, 'utf8'));
    expect(idx.journals.find((j: { title: string }) => j.title === 'J1').sources).toEqual(['doaj', 'medline', 'local-lic']);
  });
});

describe('checkShrink', () => {
  it('allows small changes and growth', () => {
    expect(() => checkShrink({ a: 95, b: 200 }, { a: 100, b: 100 }, false)).not.toThrow();
    expect(() => checkShrink({ a: 89 }, { a: 100 }, false)).toThrow();
    expect(() => checkShrink({ a: 0 }, undefined, false)).toThrow();
    expect(() => checkShrink({ a: 0 }, { a: 5 }, true)).not.toThrow();
  });
});
