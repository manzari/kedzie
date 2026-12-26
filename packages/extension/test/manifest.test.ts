import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module
import { buildManifest } from '../scripts/manifest.mjs';

const opts = { version: '0.1.0' };

describe('manifest', () => {
  it('builds chrome and firefox variants', () => {
    const c = buildManifest('chrome', opts);
    const f = buildManifest('firefox', opts);
    expect(c.background).toEqual({ service_worker: 'background.js' });
    expect(f.background).toEqual({ scripts: ['background.js'] });
    expect(f.browser_specific_settings.gecko.id).toBe('kedzie@manzari.dev');
    expect(c.host_permissions).toEqual(['https://api.crossref.org/*', 'https://eutils.ncbi.nlm.nih.gov/*']);
    const withIndex = buildManifest('chrome', { ...opts, hostUrls: ['https://api.crossref.org', 'https://files.example.org/kedzie/current'] });
    expect(withIndex.host_permissions).toEqual(['https://api.crossref.org/*', 'https://files.example.org/*']);
    expect(c.optional_host_permissions).toEqual(['<all_urls>']);
    expect(c.permissions).toEqual(['activeTab', 'scripting', 'storage', 'alarms', 'unlimitedStorage']);
  });

  it('sets the update url only when given, and only for firefox', () => {
    const url = 'https://example.org/updates.json';
    expect(buildManifest('firefox', opts).browser_specific_settings.gecko.update_url).toBeUndefined();
    expect(buildManifest('firefox', { ...opts, updateUrl: url }).browser_specific_settings.gecko.update_url).toBe(url);
    expect(buildManifest('chrome', { ...opts, updateUrl: url }).browser_specific_settings).toBeUndefined();
  });

  it('adds all urls only for e2e', () => {
    expect(buildManifest('chrome', { ...opts, e2e: true }).host_permissions).toContain('<all_urls>');
  });
});
