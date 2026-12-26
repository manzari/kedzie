import { describe, expect, it } from 'vitest';
import { evaluate, makeSourceFilter } from '../src/index.ts';
import type { ArticleNotice, EvaluateOptions, IndexJournal, JournalIndex, PublicationQuery } from '../src/index.ts';
import { SOURCES, all, build } from './helpers.ts';

const BANNED = /fake|predatory|scam|trustworthy|reputable/i;
const opts = (o: Partial<EvaluateOptions> = {}): EvaluateOptions => ({ isSourceEnabled: all, ...o });

function journal(over: Partial<IndexJournal> = {}): IndexJournal {
  return { title: 'Journal of Test Listing', issns: ['1932-6203'], urls: ['https://jtl.example/'], sources: ['doaj'], ...over };
}
function run(parts: Partial<JournalIndex>, q: PublicationQuery, o: Partial<EvaluateOptions> = {}) {
  const v = evaluate(build(parts), q, opts(o));
  expect(JSON.stringify(v)).not.toMatch(BANNED);
  return v;
}
const retraction: JournalIndex['notices'] = [{ source: 'retraction-watch', rows: [['10.1000/x.1', 'retraction', '2021-03-04']] }];

describe('verdict order', () => {
  it('1 hijacked site', () => {
    const v = run(
      { journals: [journal({ sources: ['doaj'] })], hijacked: [{ url: 'https://clone.example/', title: 'Journal of Test Listing', source: 'hijacked' }], notices: retraction },
      { url: 'https://www.clone.example/article/1', issns: ['1932-6203'], doi: '10.1000/x.1' },
    );
    expect(v).toMatchObject({ state: 'flagged', reason: 'hijacked', colour: 'red', icon: 'cross', label: 'Flagged: possible clone site', publisherLevel: false });
    expect(v.evidence[0]).toMatchObject({ level: 'site', kind: 'hijacked' });
    expect(v.evidence[0]!.text).toBe('Domain listed on Hijacked Journal Checker as a possible clone of Journal of Test Listing, 3 Nov 2026');
  });
  it('hijacked via parent domain', () => {
    const v = run(
      { hijacked: [{ url: 'https://clone.example/', title: 'Journal of Test Listing', source: 'hijacked' }] },
      { url: 'https://sub.deep.clone.example/x/y' },
    );
    expect(v.reason).toBe('hijacked');
  });
  it('2 retracted beats everything but site', () => {
    const v = run({ journals: [journal()], notices: retraction }, { doi: 'https://doi.org/10.1000/X.1', issns: ['1932-6203'] });
    expect(v).toMatchObject({ state: 'flagged', reason: 'retracted', colour: 'red', icon: 'cross', label: 'Flagged: retracted' });
    expect(v.evidence[0]!.text).toBe('Retracted on 2021-03-04 (Retraction Watch)');
    expect(v.evidence[0]).toMatchObject({ level: 'article', matchedBy: 'doi' });
    expect(v.evidence.some((e) => e.level === 'journal')).toBe(true);
  });
  it('3 disputed', () => {
    const v = run({ journals: [journal({ sources: ['doaj', 'bealls'] })] }, { issns: ['1932-6203'] });
    expect(v).toMatchObject({ state: 'disputed', reason: 'disputed', colour: 'amber', icon: 'warning', label: 'Disputed', publisherLevel: false });
  });
  it('4 blacklisted at journal level', () => {
    const v = run({ journals: [journal({ title: 'Journal of Test Flagging', sources: ['bealls'] })] }, { issns: ['1932-6203'] });
    expect(v).toMatchObject({ state: 'flagged', reason: 'blacklisted', colour: 'red', icon: 'cross', label: 'Flagged', publisherLevel: false });
    expect(v.evidence[0]!.text).toBe("Listed on Beall's archive, 2017 snapshot");
    expect(v.summary).toBe("Listed on Beall's archive, 2017 snapshot.");
    expect(v.notes).toEqual([]);
  });
  it('5 whitelisted', () => {
    const v = run({ journals: [journal({ sources: ['doaj', 'medline'] })] }, { issns: ['1932-6203'] });
    expect(v).toMatchObject({ state: 'listed', reason: 'whitelisted', colour: 'green', icon: 'check', label: 'Listed in DOAJ and MEDLINE' });
    expect(v.evidence[0]!.text).toBe('Listed in DOAJ, data from 3 Nov 2026');
    expect(v.journal).toEqual({ title: 'Journal of Test Listing', issns: ['1932-6203'] });
  });
  it('6 unknown', () => {
    const v = run({ journals: [journal()] }, { issns: ['0028-0836'] });
    expect(v).toMatchObject({ state: 'unknown', reason: 'none', colour: 'grey', icon: 'question', label: 'Unknown', publisherLevel: false, evidence: [], notes: [] });
    expect(v.summary).toBe('Not on any enabled list. Free whitelists miss many good subscription journals.');
    expect(v.journal).toBeUndefined();
  });
});

describe('source toggles', () => {
  const parts = {
    journals: [journal({ sources: ['doaj', 'bealls'] })],
    hijacked: [{ url: 'https://clone.example/', title: 'T', source: 'hijacked' }],
    notices: retraction,
  };
  it('only enabled sources count', () => {
    const q = { issns: ['1932-6203'], doi: '10.1000/x.1', url: 'https://clone.example' };
    const idx = build(parts);
    const f = (enabled: string[], disabled: string[]) => makeSourceFilter(SOURCES, { enabled, disabled });
    expect(evaluate(idx, q, { isSourceEnabled: f([], []) }).reason).toBe('retracted');
    expect(evaluate(idx, q, { isSourceEnabled: f([], ['retraction-watch']) }).reason).toBe('whitelisted');
    expect(evaluate(idx, q, { isSourceEnabled: f(['bealls'], ['retraction-watch']) }).reason).toBe('disputed');
    expect(evaluate(idx, q, { isSourceEnabled: f(['hijacked', 'bealls'], []) }).reason).toBe('hijacked');
    expect(evaluate(idx, q, { isSourceEnabled: f([], ['retraction-watch', 'doaj']) }).state).toBe('unknown');
  });
});

describe('publisher level', () => {
  const publishers = [{ name: 'Invented Press Ltd', urls: ['https://invented.example'], sources: ['bealls'] }];
  it('labels and notes publisher-level flags', () => {
    const v = run({ publishers, journals: [journal({ publisher: 0, sources: [] })] }, { issns: ['1932-6203'] });
    expect(v).toMatchObject({ state: 'flagged', reason: 'blacklisted', label: 'Flagged (publisher-level)', publisherLevel: true });
    expect(v.evidence[0]).toMatchObject({ level: 'publisher', matchedBy: 'publisher' });
    expect(v.evidence[0]!.text).toBe("Publisher Invented Press Ltd listed on Beall's archive, 2017 snapshot");
    expect(v.notes).toContain('Matched by publisher only');
    expect(v.journal?.publisher).toBe('Invented Press Ltd');
  });
  it('matches publisher by name and by url', () => {
    expect(run({ publishers }, { publisher: 'INVENTED PRESS, Inc.' }).publisherLevel).toBe(true);
    expect(run({ publishers }, { url: 'https://journals.invented.example/x' }).reason).toBe('blacklisted');
  });
  it('journal-level black keeps plain label even with publisher black', () => {
    const v = run({ publishers, journals: [journal({ publisher: 0, sources: ['bealls'] })] }, { issns: ['1932-6203'] });
    expect(v).toMatchObject({ label: 'Flagged', publisherLevel: false });
    expect(v.evidence.map((e) => e.level)).toEqual(['journal', 'publisher']);
  });
  it('disputed across journal and publisher level', () => {
    const v = run({ publishers, journals: [journal({ publisher: 0, sources: ['doaj'] })] }, { issns: ['1932-6203'] });
    expect(v).toMatchObject({ state: 'disputed', label: 'Disputed', publisherLevel: false });
    const v2 = run({ publishers: [{ ...publishers[0]!, sources: ['bealls', 'doaj'] }] }, { publisher: 'Invented Press' });
    expect(v2).toMatchObject({ state: 'disputed', publisherLevel: true });
  });
  it('publisher whitelist', () => {
    const v = run({ publishers: [{ name: 'Good Press', urls: [], sources: ['doaj'] }] }, { publisher: 'Good Press Ltd' });
    expect(v).toMatchObject({ state: 'listed', publisherLevel: true });
    expect(v.evidence[0]!.text).toBe('Publisher Good Press listed in DOAJ, data from 3 Nov 2026');
  });
});

describe('evidence ordering', () => {
  it('journal before publisher, then black, white', () => {
    const v = run(
      {
        publishers: [{ name: 'Invented Press', urls: [], sources: ['doaj', 'bealls'] }],
        journals: [journal({ publisher: 0, sources: ['doaj', 'bealls'] })],
      },
      { issns: ['1932-6203'] },
    );
    expect(v.evidence.map((e) => `${e.level}:${e.kind}`)).toEqual([
      'journal:blacklist', 'journal:whitelist', 'publisher:blacklist', 'publisher:whitelist',
    ]);
  });
});

describe('retraction vs reinstatement and notes', () => {
  const rows = (r: [string, 'retraction' | 'reinstatement' | 'expression-of-concern' | 'correction', string][]): JournalIndex['notices'] => [
    { source: 'retraction-watch', rows: r },
  ];
  it('later reinstatement cancels the retraction', () => {
    const v = run({ notices: rows([['10.1000/x.1', 'retraction', '2021-03-04'], ['10.1000/x.1', 'reinstatement', '2022-01-01']]) }, { doi: '10.1000/x.1' });
    expect(v.reason).toBe('none');
  });
  it('earlier reinstatement does not', () => {
    const v = run({ notices: rows([['10.1000/x.1', 'retraction', '2021-03-04'], ['10.1000/x.1', 'reinstatement', '2020-01-01']]) }, { doi: '10.1000/x.1' });
    expect(v.reason).toBe('retracted');
  });
  it('expression of concern and correction are notes only', () => {
    const v = run(
      { journals: [journal()], notices: rows([['10.1000/x.1', 'expression-of-concern', '2021-03-04'], ['10.1000/x.1', 'correction', '2021-05-06']]) },
      { doi: '10.1000/x.1', issns: ['1932-6203'] },
    );
    expect(v.reason).toBe('whitelisted');
    expect(v.notes).toEqual(['Expression of concern, 2021-03-04 (Retraction Watch)', 'Correction, 2021-05-06 (Retraction Watch)']);
  });
  it('merges articleNotices, dedupes by kind and source, respects toggles', () => {
    const n = (sourceId: string, kind: ArticleNotice['kind']): ArticleNotice => ({ kind, date: '2023-02-02', sourceId, sourceName: sourceId === 'crossref' ? 'Crossref' : 'Retraction Watch' });
    const v = run({ notices: retraction }, { doi: '10.1000/x.1' }, { articleNotices: [n('retraction-watch', 'retraction'), n('crossref', 'retraction')] });
    expect(v.evidence.filter((e) => e.level === 'article').map((e) => e.sourceId)).toEqual(['retraction-watch', 'crossref']);
    const off = evaluate(build({}), { doi: '10.1000/x.1' }, { isSourceEnabled: (id) => id !== 'crossref', articleNotices: [n('crossref', 'retraction')] });
    expect(off.reason).toBe('none');
  });
  it('matched by text note', () => {
    const v = run({ journals: [journal()] }, { issns: ['1932-6203'] }, { matchedByText: true });
    expect(v.matchedByText).toBe(true);
    expect(v.notes).toEqual(['Matched by text']);
  });
});

describe('journal matching', () => {
  it('uses title only when ISSN found nothing', () => {
    const journals = [journal({ title: 'Journal of Test Listing', issns: ['1932-6203'], sources: ['doaj'] }), journal({ title: 'Other Title', issns: ['0028-0836'], sources: ['bealls'], urls: [] })];
    const hit = run({ journals }, { journalTitle: 'Other Title', issns: ['1932-6203'] });
    expect(hit.journal?.title).toBe('Journal of Test Listing');
    expect(hit.reason).toBe('whitelisted');
    const byTitle = run({ journals }, { journalTitle: 'Other Title' });
    expect(byTitle.reason).toBe('blacklisted');
    expect(byTitle.evidence[0]!.matchedBy).toBe('title');
  });
  it('rejects title match when ISSNs conflict', () => {
    const journals = [journal({ title: 'Journal of Test Flagging', issns: ['0028-0836'], sources: ['bealls'] })];
    expect(run({ journals }, { journalTitle: 'Journal of Test Flagging', issns: ['2050-084X'] }).reason).toBe('none');
    expect(run({ journals }, { journalTitle: 'Journal of Test Flagging', issns: ['0028-0836'] }).evidence[0]!.matchedBy).toBe('issn');
    const sameTitle = run({ journals: [journal({ title: 'Journal of Test Flagging', issns: [], sources: ['bealls'], urls: [] })] }, { journalTitle: 'Journal of Test Flagging', issns: ['2050-084X'] });
    expect(sameTitle.reason).toBe('none');
    expect(sameTitle.notes[0]).toMatch(/^A journal with the same title is listed on .+\. The ISSN on this page does not appear there\.$/);
    expect(run({ journals: [journal({ title: 'Journal of Test Flagging', issns: [], sources: ['bealls'], urls: [] })] }, { journalTitle: 'Journal of Test Flagging' }).reason).toBe('blacklisted');
  });
  it('follows the latest retraction or reinstatement event', () => {
    const ev = (kind: ArticleNotice['kind'], date?: string): ArticleNotice => ({ kind, ...(date ? { date } : {}), sourceId: 'crossref', sourceName: 'Crossref' });
    const v = (ns: ArticleNotice[]) => run({}, { doi: '10.5555/none' }, { articleNotices: ns }).reason;
    expect(v([ev('retraction', '2018-01-01'), ev('reinstatement', '2019-01-01'), ev('retraction', '2021-01-01')])).toBe('retracted');
    expect(v([ev('retraction', '2018-01-01'), ev('reinstatement', '2019-01-01')])).toBe('none');
    expect(v([ev('retraction'), ev('reinstatement', '2019-01-01')])).toBe('none');
    expect(v([ev('retraction'), ev('reinstatement')])).toBe('retracted');
    const r = run({}, { doi: '10.5555/none' }, { articleNotices: [ev('retraction', '2018-01-01'), ev('reinstatement', '2019-01-01'), ev('retraction', '2021-01-01')] });
    expect(r.evidence.filter((e) => e.level === 'article').map((e) => e.date)).toEqual(['2021-01-01']);
  });
  it('ignores URL matches when the ISSN matched and never maps parent domains to a journal', () => {
    const journals = [
      journal({ title: 'Listed', issns: ['1932-6203'], urls: [], sources: ['doaj'] }),
      journal({ title: 'Standalone', issns: [], urls: ['https://standalone.example'], sources: ['bealls'] }),
    ];
    expect(run({ journals }, { issns: ['1932-6203'], url: 'https://standalone.example/a' }).reason).toBe('whitelisted');
    expect(run({ journals }, { url: 'https://standalone.example/a' }).reason).toBe('blacklisted');
    expect(run({ journals }, { url: 'https://sub.standalone.example/a' }).reason).toBe('none');
  });
  it('matches abbreviated titles', () => {
    const journals = [journal({ title: 'Journal of Clinical Investigation', issns: [], urls: [], sources: ['doaj'] })];
    expect(run({ journals }, { journalTitle: 'J. Clin. Invest.' }).reason).toBe('whitelisted');
  });
  it('url: first key mapping to exactly one journal wins, shared keys skipped', () => {
    const journals = [
      journal({ title: 'A', issns: [], urls: ['https://pubs.example/journals/a'], sources: ['doaj'] }),
      journal({ title: 'B', issns: [], urls: ['https://pubs.example/journals/b'], sources: ['bealls'] }),
      journal({ title: 'C', issns: [], urls: ['https://pubs.example/journals'], sources: ['bealls'] }),
      journal({ title: 'D', issns: [], urls: ['https://pubs.example/journals'], sources: ['bealls'] }),
    ];
    const a = run({ journals }, { url: 'https://pubs.example/journals/a/issue/3' });
    expect(a.journal?.title).toBe('A');
    expect(a.evidence[0]!.matchedBy).toBe('url');
    const shared = run({ journals }, { url: 'https://pubs.example/journals/zzz' });
    expect(shared.reason).toBe('none');
    const host = run({ journals }, { url: 'https://pubs.example/journals/zzz/x' });
    expect(host.journal).toBeUndefined();
  });
  it('picks best journal: issn before url before title', () => {
    const journals = [
      journal({ title: 'T', issns: [], urls: ['https://one.example'], sources: ['doaj'] }),
      journal({ title: 'I', issns: ['1932-6203'], urls: [], sources: ['doaj'] }),
    ];
    expect(run({ journals }, { issns: ['1932-6203'], url: 'https://one.example' }).journal?.title).toBe('I');
  });
  it('ignores invalid ISSNs in the query', () => {
    expect(run({ journals: [journal()] }, { issns: ['1932-6204'] }).reason).toBe('none');
  });
  it('never emits banned words even for odd names', () => {
    const v = run({ journals: [journal({ sources: ['doaj', 'bealls', 'kscien'] })] }, { issns: ['1932-6203'] });
    expect(v.state).toBe('disputed');
  });
});
