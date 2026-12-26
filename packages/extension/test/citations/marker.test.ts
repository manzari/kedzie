// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { Verdict } from '@kedzie/core';
import { createMarker, placeMarker, reportUrlFor } from '../../src/content/citations/marker.ts';

const flagged: Verdict = {
  state: 'flagged', reason: 'blacklisted', colour: 'red', icon: 'cross', label: 'Flagged', summary: 's',
  publisherLevel: false, matchedByText: true,
  evidence: [{ sourceId: 'testlist', sourceName: 'Test blacklist', kind: 'blacklist', level: 'journal', matchedBy: 'title', date: '2017-01-01', dateLabel: '2017 snapshot', text: 'Listed on Test blacklist, 2017 snapshot' }],
  notes: ['Matched by text'],
};
const unknown: Verdict = { state: 'unknown', reason: 'none', colour: 'grey', icon: 'question', label: 'Unknown', summary: 'Not on any enabled list. Free whitelists miss many good subscription journals.', publisherLevel: false, matchedByText: false, evidence: [], notes: [] };

const shadow = (m: ReturnType<typeof createMarker>) => m.host.shadowRoot!;

describe('marker', () => {
  it('renders colour, icon and short text, with keyboard focus and a described card', () => {
    const m = createMarker(document, { byText: false, subject: '10.1/x' });
    m.setVerdict({ ...flagged, matchedByText: false });
    const chip = shadow(m).querySelector('.chip')!;
    expect(chip.textContent).toBe('✕Flagged');
    expect(chip.getAttribute('tabindex')).toBe('0');
    const card = shadow(m).querySelector('#card')!;
    expect(chip.getAttribute('aria-describedby')).toBe('card');
    expect(card.getAttribute('role')).toBe('tooltip');
    expect(shadow(m).querySelector('.wrap')!.classList.contains('flagged')).toBe(true);
  });

  it('card lists label, evidence, notes and a report link', () => {
    const m = createMarker(document, { byText: false, subject: '10.1/x' });
    m.setVerdict(flagged);
    const card = shadow(m).querySelector('#card')!;
    expect(card.querySelector('strong')!.textContent).toBe('Flagged');
    expect(card.textContent).toContain('Listed on Test blacklist, 2017 snapshot');
    expect(card.querySelector('.notes')!.textContent).toBe('Matched by text');
    const a = card.querySelector('a.report') as HTMLAnchorElement;
    expect(a.textContent).toBe('Report an error');
    expect(a.href).toContain('/issues/new?title=');
    expect(decodeURIComponent(a.href)).toContain('10.1/x (Flagged)');
    expect(a.rel).toContain('noopener');
  });

  it('text-matched markers are dashed and say matched by text', () => {
    const m = createMarker(document, { byText: true, subject: 'ref' });
    m.setVerdict(flagged);
    expect(shadow(m).querySelector('.tm')!.textContent).toBe('matched by text');
    expect(shadow(m).querySelector('.wrap')!.classList.contains('bytext')).toBe(true);
    expect(shadow(m).querySelector('style')!.textContent).toContain('.bytext .chip{border-style:dashed}');
  });

  it('unknown is neutral grey with the standard sentence; pending state first', () => {
    const m = createMarker(document, { byText: false, subject: 'x' });
    m.setPending();
    expect(m.host.dataset.state).toBe('pending');
    m.setVerdict(unknown);
    expect(shadow(m).querySelector('.chip')!.textContent).toBe('?Unknown');
    expect(shadow(m).querySelector('.wrap')!.classList.contains('unknown')).toBe(true);
    expect(shadow(m).querySelector('#card')!.textContent).toContain('Not on any enabled list');
    expect(shadow(m).querySelector('style')!.textContent).toContain('prefers-color-scheme:dark');
  });

  it('places after inline containers and inside blocks', () => {
    document.body.innerHTML = '<ul><li id="l">a</li></ul><p><cite id="c">b</cite></p><table><tr id="t"><td>1</td><td id="td">2</td></tr></table>';
    const mk = () => createMarker(document, { byText: false, subject: 's' }).host;
    placeMarker(document.getElementById('l')!, mk());
    placeMarker(document.getElementById('c')!, mk());
    placeMarker(document.getElementById('t')!, mk());
    expect(document.getElementById('l')!.lastElementChild!.hasAttribute('data-jc-marker')).toBe(true);
    expect(document.getElementById('c')!.nextElementSibling!.hasAttribute('data-jc-marker')).toBe(true);
    expect(document.getElementById('td')!.lastElementChild!.hasAttribute('data-jc-marker')).toBe(true);
  });

  it('report url falls back to the contract default', () => {
    expect(reportUrlFor('a b', null)).toBe('https://github.com/manzari/kedzie/issues/new?title=Verdict%20error%3A%20a%20b');
  });
});
