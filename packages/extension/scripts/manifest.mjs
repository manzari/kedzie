const ICONS = { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png', 48: 'icons/icon-48.png', 128: 'icons/icon-128.png' };

export function hostPattern(url) {
  const u = new URL(url);
  return `${u.protocol}//${u.hostname}/*`;
}

export const LOOKUP_HOSTS = ['https://api.crossref.org', 'https://eutils.ncbi.nlm.nih.gov'];

export function buildManifest(browser, { version, hostUrls = LOOKUP_HOSTS, e2e = false, updateUrl = '' }) {
  const hosts = hostUrls.map(hostPattern);
  if (e2e) hosts.push('<all_urls>');
  const m = {
    manifest_version: 3,
    name: 'Kedzie',
    version,
    description: 'Shows which lists a journal appears on, with sources and dates. Pages are checked locally; only DOIs and citation text are sent.',
    icons: ICONS,
    action: { default_title: 'Kedzie', default_popup: 'popup/popup.html', default_icon: ICONS },
    options_ui: { page: 'options/options.html', open_in_tab: true },
    permissions: ['activeTab', 'scripting', 'storage', 'alarms', 'unlimitedStorage'],
    host_permissions: [...new Set(hosts)],
    optional_host_permissions: ['<all_urls>'],
  };
  if (browser === 'firefox') {
    m.background = { scripts: ['background.js'] };
    m.browser_specific_settings = {
      gecko: {
        id: 'kedzie@manzari.dev',
        strict_min_version: '142.0',
        data_collection_permissions: { required: ['websiteContent'] },
      },
    };
    // Self-hosted builds only: where Firefox looks for newer versions.
    if (updateUrl) m.browser_specific_settings.gecko.update_url = updateUrl;
  } else {
    m.background = { service_worker: 'background.js' };
    m.minimum_chrome_version = '120';
  }
  return m;
}
