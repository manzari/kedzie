// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { Verdict } from '@kedzie/core';
import { citationLine, renderPopup, CAVEAT, NO_PUBLICATION } from '../src/popup/view.ts';
import { defaultSettings } from '../src/shared/settings.ts';
import type { PopupState } from '../src/shared/messages.ts';

const verdict = (over: Partial<Verdict>): Verdict => ({
  state: 'listed', reason: 'whitelisted', colour: 'green', icon: 'check', label: 'Listed in DOAJ',
  summary: 'Listed in DOAJ, data from 1 Nov 2026', publisherLevel: false, matchedByText: false,
  evidence: [{ sourceId: 'doaj', sourceName: 'DOAJ', kind: 'whitelist', level: 'journal', matchedBy: 'issn', date: '2026-11-01', dateLabel: '1 Nov 2026', text: 'Listed in DOAJ, data from 1 Nov 2026' }],
  notes: ['Matched by publisher only'], journal: { title: 'PLOS ONE', issns: ['1932-6203'] }, ...over,
});
const ARTICLE = { pageUrl: 'https://j.example/a', via: ['citation-meta', 'domain'], isPdf: false } as PopupState['page'];
const state = (v?: Verdict, page = ARTICLE): PopupState => ({
  tabId: 1, settings: defaultSettings(), hasAllSitesPermission: false,
  index: { builtAt: '2026-11-01', origin: 'bundled', sources: [] }, ...(v ? { verdict: v } : {}), ...(page ? { page } : {}),
});
const actions = { scan: vi.fn(), openSettings: vi.fn() };

describe('popup view', () => {
  it('shows label, journal, evidence, notes and the caveat when listed', () => {
    const root = document.createElement('div');
    renderPopup(root, state(verdict({})), actions);
    expect(root.querySelector('h1')?.textContent).toBe('Listed in DOAJ');
    expect(root.textContent).toContain('PLOS ONE');
    expect(root.textContent).toContain('data from 1 Nov 2026');
    expect(root.textContent).toContain(CAVEAT);
    expect(root.querySelector('.glyph')?.getAttribute('aria-hidden')).toBe('true');
    expect(root.querySelector('#report')?.getAttribute('href')).toContain('title=');
  });

  it('shows no caveat for unknown and the neutral sentence', () => {
    const root = document.createElement('div');
    const u = verdict({ state: 'unknown', reason: 'none', colour: 'grey', icon: 'question', label: 'Unknown', evidence: [], notes: [], summary: 'Not on any enabled list. Free whitelists miss many good subscription journals.' });
    renderPopup(root, state(u), actions);
    expect(root.textContent).not.toContain(CAVEAT);
    expect(root.textContent).toContain('Free whitelists miss many good subscription journals.');
  });

  it('says no publication was detected when only the domain was seen', () => {
    const root = document.createElement('div');
    const u = verdict({ state: 'unknown', reason: 'none', colour: 'grey', icon: 'question', label: 'Unknown', evidence: [], notes: [] });
    renderPopup(root, state(u, { pageUrl: 'https://news.example/x', via: ['domain'], isPdf: false }), actions);
    expect(root.querySelector('#no-publication')?.textContent).toBe(NO_PUBLICATION);
    expect(root.querySelector('h1')).toBeNull();
    expect((root.querySelector('#scan') as HTMLButtonElement).disabled).toBe(false);
  });

  it('formats citation counts and wires the scan button', () => {
    expect(citationLine({ total: 42, listed: 36, flagged: 2, unknown: 4, disputed: 0, pending: 0 })).toBe('42 references: 36 listed, 2 flagged, 4 unknown');
    const root = document.createElement('div');
    const s = state(verdict({}));
    s.citations = { total: 1, listed: 1, flagged: 0, unknown: 0, disputed: 0, pending: 0 };
    renderPopup(root, s, actions);
    (root.querySelector('#scan') as HTMLButtonElement).click();
    expect(actions.scan).toHaveBeenCalled();
    expect(root.querySelector('#citations')?.textContent).toBe('1 reference: 1 listed, 0 flagged, 0 unknown');
  });
});
