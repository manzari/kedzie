import type { Settings, ScanMode } from './messages.ts';

export const SETTINGS_KEY = 'settings';

export function defaultSettings(): Settings {
  return {
    enabledSources: [],
    disabledSources: [],
    offline: false,
    scanMode: 'on-demand',
    freeText: false,
  };
}

const SCAN_MODES: ScanMode[] = ['off', 'on-demand', 'auto'];

function strings(v: unknown): string[] | undefined {
  return Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string'))] : undefined;
}

export function mergeSettings(stored: unknown): Settings {
  const d = defaultSettings();
  if (!stored || typeof stored !== 'object') return d;
  const s = stored as Record<string, unknown>;
  return {
    enabledSources: strings(s.enabledSources) ?? d.enabledSources,
    disabledSources: strings(s.disabledSources) ?? d.disabledSources,
    offline: typeof s.offline === 'boolean' ? s.offline : d.offline,
    scanMode: SCAN_MODES.includes(s.scanMode as ScanMode) ? (s.scanMode as ScanMode) : d.scanMode,
    freeText: typeof s.freeText === 'boolean' ? s.freeText : d.freeText,
  };
}

export async function loadSettings(): Promise<Settings> {
  const got = await chrome.storage.sync.get(SETTINGS_KEY);
  return mergeSettings(got[SETTINGS_KEY]);
}

export async function saveSettings(settings: Settings): Promise<Settings> {
  const merged = mergeSettings(settings);
  await chrome.storage.sync.set({ [SETTINGS_KEY]: merged });
  return merged;
}
