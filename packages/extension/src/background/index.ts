import { createLookupClient } from './lookup.ts';
import { createIndexStore } from './index-store.ts';
import { syncContentScripts, hasAllSites } from './registration.ts';
import { createRouter } from './router.ts';
import { applyVisual, visualFor } from './icon.ts';
import { clearTabState } from './tabstate.ts';
import { isPdfUrl, identifyFromUrl } from '../content/identify.ts';
import { loadSettings, SETTINGS_KEY } from '../shared/settings.ts';
import type { Request } from '../shared/messages.ts';

const ALARM = 'index-refresh';
const WEEK_MINUTES = 7 * 24 * 60;

const index = createIndexStore();
const lookup = createLookupClient(loadSettings);
const router = createRouter({ index, lookup });

async function ensureAlarm(): Promise<void> {
  if (!(await chrome.alarms.get(ALARM))) await chrome.alarms.create(ALARM, { periodInMinutes: WEEK_MINUTES, delayInMinutes: 1 });
}

function setup(): void {
  ensureAlarm().catch(() => undefined);
  syncContentScripts().catch(() => undefined);
}

chrome.runtime.onInstalled.addListener(setup);
chrome.runtime.onStartup.addListener(setup);
setup();

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== ALARM) return;
  index.refresh().catch(() => undefined);
  lookup.sweep().catch(() => undefined);
});

chrome.runtime.onMessage.addListener((message: Request, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false;
  router
    .handle(message, sender)
    .then(sendResponse)
    .catch((e: unknown) => sendResponse({ error: e instanceof Error ? e.message : String(e) }));
  return true;
});

chrome.permissions.onAdded.addListener(() => void syncContentScripts().catch(() => undefined));
chrome.permissions.onRemoved.addListener(() => void syncContentScripts().catch(() => undefined));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && SETTINGS_KEY in changes) void syncContentScripts().catch(() => undefined);
});

chrome.tabs.onRemoved.addListener((tabId) => void clearTabState(tabId));

async function reidentify(tabId: number): Promise<void> {
  if (!(await hasAllSites())) return;
  await chrome.scripting.executeScript({ target: { tabId }, files: ['identify.js'] }).catch(() => undefined);
}
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (change.status === 'loading') {
    void clearTabState(tabId);
    void applyVisual(tabId, visualFor(undefined));
  } else if (change.url && !change.status) {
    void clearTabState(tabId);
    void applyVisual(tabId, visualFor(undefined));
    setTimeout(() => void reidentify(tabId), 1000);
  } else if (change.status === 'complete' && tab.url && isPdfUrl(tab.url)) {
    hasAllSites().then((ok) => (ok ? router.handleIdentified(tabId, identifyFromUrl(tab.url as string)) : undefined)).catch(() => undefined);
  }
});
