import type { PageIdentification, Verdict } from '@kedzie/core';
import { h } from '../shared/dom.ts';
import type { CitationCounts, PopupState } from '../shared/messages.ts';
import { noPublication } from '../shared/page.ts';
import { reportUrl } from '../shared/report.ts';

export const CAVEAT = 'A listed journal can still publish a weak paper.';
export const NOT_A_PAGE = 'Open a publication page and click the toolbar button to check it.';
export const NO_PUBLICATION = 'No journal or article detected on this page. You can still scan its citations.';

const GLYPH = { cross: '✕', warning: '!', check: '✓', question: '?' } as const;

export function citationLine(c: CitationCounts): string {
  const parts = [`${c.listed} listed`, `${c.flagged} flagged`];
  if (c.disputed) parts.push(`${c.disputed} disputed`);
  parts.push(`${c.unknown} unknown`);
  if (c.pending) parts.push(`${c.pending} pending`);
  return `${c.total} ${c.total === 1 ? 'reference' : 'references'}: ${parts.join(', ')}`;
}

export interface ViewActions {
  scan(): void;
  openSettings(): void;
}

export interface ViewStatus {
  loading?: boolean;
  scanMessage?: string;
  scanning?: boolean;
  error?: string;
}

function verdictCard(v: Verdict, page: PageIdentification | undefined): HTMLElement {
  const name = v.journal?.title ?? page?.journalTitle;
  return h(
    'section',
    { class: 'verdict', 'data-state': v.state, 'data-colour': v.colour, 'aria-labelledby': 'verdict-label' },
    h('span', { class: 'glyph', 'aria-hidden': 'true' }, GLYPH[v.icon]),
    h('h1', { id: 'verdict-label' }, v.label),
    name ? h('p', { class: 'journal' }, name) : null,
    h('p', { class: 'summary' }, v.summary),
  );
}

function listSection(title: string, items: string[], cls: string): HTMLElement | null {
  if (!items.length) return null;
  return h('section', { class: cls }, h('h2', {}, title), h('ul', {}, ...items.map((t) => h('li', {}, t))));
}

export function renderPopup(root: HTMLElement, state: PopupState | undefined, actions: ViewActions, status: ViewStatus = {}): void {
  root.replaceChildren();
  root.setAttribute('aria-busy', status.loading ? 'true' : 'false');
  const v = state?.verdict;

  if (status.error) root.append(h('p', { class: 'muted', role: 'alert' }, status.error));
  if (v && noPublication(state?.page, v)) {
    root.append(h('p', { class: 'muted', id: 'no-publication' }, NO_PUBLICATION));
  } else if (v) {
    root.append(verdictCard(v, state?.page));
    const ev = listSection('Evidence', v.evidence.map((e) => e.text), 'evidence');
    if (ev) root.append(ev);
    const notes = listSection('Notes', v.notes, 'notes');
    if (notes) root.append(notes);
    if (v.state === 'listed') root.append(h('p', { class: 'caveat' }, CAVEAT));
  } else if (status.loading) {
    root.append(h('p', { class: 'muted' }, 'Checking this page…'));
  } else if (!status.error) {
    root.append(h('p', { class: 'muted' }, NOT_A_PAGE));
  }

  if (state?.settings.offline) root.append(h('p', { class: 'muted' }, 'Offline mode is on: no network requests are made.'));

  if (state) {
    const scanOff = state.settings.scanMode === 'off';
    const button = h('button', { type: 'button', id: 'scan', disabled: scanOff || !!status.scanning || !v }, 'Scan citations');
    button.addEventListener('click', () => actions.scan());
    const line = state.citations ? h('p', { id: 'citations' }, citationLine(state.citations)) : null;
    const msg = scanOff ? 'Citation scanning is switched off in the settings.' : status.scanMessage;
    root.append(h('section', { class: 'row' }, button, msg ? h('span', { class: 'muted', role: 'status' }, msg) : null));
    if (line) root.append(line);
  }

  const settings = h('button', { type: 'button', class: 'linkbtn', id: 'settings' }, 'Settings');
  settings.addEventListener('click', () => actions.openSettings());
  const report = h(
    'a',
    { id: 'report', href: reportUrl(state?.page, v), target: '_blank', rel: 'noopener noreferrer' },
    'Report an error',
  );
  root.append(h('div', { class: 'footer' }, report, settings));
}
