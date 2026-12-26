import type { PopupState } from '../shared/messages.ts';
import { send } from '../shared/send.ts';
import { renderPopup, type ViewStatus } from './view.ts';

const root = document.getElementById('app') as HTMLElement;
let state: PopupState | undefined;
let tabId: number | undefined;
const status: ViewStatus = { loading: true };

const actions = {
  async scan() {
    if (tabId === undefined) return;
    status.scanning = true;
    status.scanMessage = 'Scanning…';
    draw();
    try {
      const res = await send({ type: 'popup/scan', tabId });
      status.scanMessage = res.ok ? 'Scan started. Results appear next to each reference.' : res.error ?? 'Could not scan this page.';
    } catch (e) {
      status.scanMessage = e instanceof Error ? e.message : 'Could not scan this page.';
    }
    status.scanning = false;
    draw();
  },
  openSettings() {
    void chrome.runtime.openOptionsPage();
    window.close();
  },
};

function draw(): void {
  renderPopup(root, state, actions, status);
}

async function init(): Promise<void> {
  const forced = Number(new URLSearchParams(location.search).get('tab'));
  const [tab] = forced ? [{ id: forced }] : await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) {
    status.loading = false;
    draw();
    return;
  }
  tabId = tab.id;
  const id = tabId;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'session' && `tab:${id}` in changes) {
      send({ type: 'popup/state', tabId: id }).then((s) => {
        state = s;
        draw();
      }, () => undefined);
    }
  });
  try {
    state = await send({ type: 'popup/state', tabId: id });
    draw();
    state = await send({ type: 'popup/check', tabId: id });
  } catch (e) {
    status.error = e instanceof Error ? e.message : 'Something went wrong.';
  }
  status.loading = false;
  draw();
}

draw();
void init();
