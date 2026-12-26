import { makeSourceFilter } from '@kedzie/core';
import type { SourceMeta } from '@kedzie/core';
import { h } from '../shared/dom.ts';
import type { IndexInfo, ScanMode, Settings } from '../shared/messages.ts';
import { send } from '../shared/send.ts';
import { PRIVACY_POINTS, toggleSource } from './logic.ts';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
let settings: Settings;
let info: IndexInfo;

function say(text: string): void {
  $('status').textContent = text;
}

async function save(next: Settings): Promise<void> {
  settings = await send({ type: 'settings/set', settings: next });
  say('Saved.');
}

function sourceItem(s: SourceMeta, on: boolean): HTMLElement {
  const input = h('input', { type: 'checkbox', role: 'switch', id: `src-${s.id}`, 'aria-label': `Use ${s.name}` });
  input.checked = on;
  input.addEventListener('change', () => {
    save(toggleSource(settings, s.id, input.checked)).catch((e: Error) => say(e.message));
  });
  return h(
    'li',
    { class: 'source' },
    h('span', { class: 'name' }, s.name),
    h('span', { class: 'switch' }, input),
    h('p', { class: 'meta' }, `${s.kind}, ${s.dateLabel}, licence: ${s.licence}, ${s.entryCount.toLocaleString()} entries`),
  );
}

function renderSources(): void {
  const enabled = makeSourceFilter(info.sources, { enabled: settings.enabledSources, disabled: settings.disabledSources });
  $('sources').replaceChildren(...info.sources.map((s) => sourceItem(s, enabled(s.id))));
}

function renderIndex(): void {
  const when = new Date(info.builtAt).toLocaleDateString();
  const last = info.lastCheck ? `, last checked ${new Date(info.lastCheck).toLocaleString()}` : ', never checked for updates';
  $('index-info').textContent = `${info.origin === 'bundled' ? 'Bundled' : 'Downloaded'} list built ${when}${last}.`;
}

function render(): void {
  $<HTMLInputElement>('offline').checked = settings.offline;
  $<HTMLInputElement>('freetext').checked = settings.freeText;
  for (const r of document.querySelectorAll<HTMLInputElement>('input[name="scan"]')) r.checked = r.value === settings.scanMode;
  renderSources();
  renderIndex();
}

async function setScanMode(mode: ScanMode): Promise<void> {
  const note = $('scan-note');
  note.textContent = '';
  if (mode === 'auto') {
    // permissions.request must run directly inside the click handler's task
    const granted = await chrome.permissions.request({ origins: ['<all_urls>'] });
    if (!granted) {
      note.textContent = 'Access to all sites was not granted, so scanning stays on demand.';
      mode = 'on-demand';
      for (const r of document.querySelectorAll<HTMLInputElement>('input[name="scan"]')) r.checked = r.value === mode;
    }
  } else if (settings.scanMode === 'auto') {
    await chrome.permissions.remove({ origins: ['<all_urls>'] }).catch(() => false);
  }
  await save({ ...settings, scanMode: mode });
}

async function init(): Promise<void> {
  $('privacy').replaceChildren(...PRIVACY_POINTS.map((p) => h('li', {}, p)));
  [settings, info] = await Promise.all([send({ type: 'settings/get' }), send({ type: 'index/info' })]);
  render();

  $('offline').addEventListener('change', (e) => void save({ ...settings, offline: (e.target as HTMLInputElement).checked }));
  $('freetext').addEventListener('change', (e) => void save({ ...settings, freeText: (e.target as HTMLInputElement).checked }));
  for (const r of document.querySelectorAll<HTMLInputElement>('input[name="scan"]')) {
    r.addEventListener('click', () => void setScanMode(r.value as ScanMode).catch((e: Error) => say(e.message)));
  }
  $('refresh').addEventListener('click', async () => {
    say('Checking for updates…');
    try {
      info = await send({ type: 'index/refresh' });
      render();
      say(settings.offline ? 'Offline mode is on, so no check was made.' : 'Done.');
    } catch (e) {
      say(e instanceof Error ? e.message : 'Update check failed.');
    }
  });
}

init().catch((e: Error) => say(e.message));
