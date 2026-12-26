import { loadSettings } from '../shared/settings.ts';

export const IDENTIFY_ID = 'jc-identify';
export const CITATIONS_ID = 'jc-citations';
const ALL_URLS = { origins: ['<all_urls>'] };

export async function hasAllSites(): Promise<boolean> {
  try {
    return await chrome.permissions.contains(ALL_URLS);
  } catch {
    return false;
  }
}

let syncing: Promise<void> = Promise.resolve();

export function syncContentScripts(): Promise<void> {
  syncing = syncing.catch(() => undefined).then(doSync);
  return syncing;
}

async function doSync(): Promise<void> {
  const [settings, granted] = await Promise.all([loadSettings(), hasAllSites()]);
  const wanted = new Map<string, string>();
  const ids = [IDENTIFY_ID, CITATIONS_ID];
  if (granted) {
    wanted.set(IDENTIFY_ID, 'identify.js');
    if (settings.scanMode === 'auto') wanted.set(CITATIONS_ID, 'citations.js');
  }
  const existing = await chrome.scripting.getRegisteredContentScripts();
  const have = new Set(existing.map((s) => s.id).filter((id) => ids.includes(id)));
  const stale = [...have].filter((id) => !wanted.has(id));
  if (stale.length) await chrome.scripting.unregisterContentScripts({ ids: stale });
  const missing = [...wanted].filter(([id]) => !have.has(id));
  if (missing.length) {
    await chrome.scripting.registerContentScripts(
      missing.map(([id, file]) => ({ id, js: [file], matches: ['<all_urls>'], runAt: 'document_idle' as const, persistAcrossSessions: true })),
    );
  }
}
