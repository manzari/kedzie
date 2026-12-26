import { describe, expect, it } from 'vitest';
import { toggleSource } from '../src/options/logic.ts';
import { defaultSettings, loadSettings, mergeSettings, saveSettings } from '../src/shared/settings.ts';
import { installFakeChrome } from './fake-chrome.ts';

describe('settings', () => {
  it('has the contract defaults', () => {
    expect(defaultSettings()).toEqual({
      enabledSources: [],
      disabledSources: [],
      offline: false,
      scanMode: 'on-demand',
      freeText: false,
    });
  });

  it('merges partial and invalid stored values', () => {
    const m = mergeSettings({ offline: true, scanMode: 'bogus', enabledSources: ['a', 3, 'a'], freeText: 'yes' });
    expect(m.offline).toBe(true);
    expect(m.scanMode).toBe('on-demand');
    expect(m.enabledSources).toEqual(['a']);
    expect(m.freeText).toBe(false);
    expect(mergeSettings(null)).toEqual(defaultSettings());
  });

  it('round-trips through chrome.storage.sync', async () => {
    installFakeChrome();
    expect(await loadSettings()).toEqual(defaultSettings());
    await saveSettings({ ...defaultSettings(), scanMode: 'auto' });
    expect((await loadSettings()).scanMode).toBe('auto');
  });

  it('toggles sources', () => {
    const on = toggleSource(defaultSettings(), 'bealls', true);
    expect(on.enabledSources).toEqual(['bealls']);
    const off = toggleSource(on, 'bealls', false);
    expect(off.enabledSources).toEqual([]);
    expect(off.disabledSources).toEqual(['bealls']);
  });
});
