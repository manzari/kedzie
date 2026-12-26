import type { Settings } from '../shared/messages.ts';

export function toggleSource(settings: Settings, id: string, on: boolean): Settings {
  const without = (list: string[]): string[] => list.filter((x) => x !== id);
  return on
    ? { ...settings, enabledSources: [...without(settings.enabledSources), id], disabledSources: without(settings.disabledSources) }
    : { ...settings, disabledSources: [...without(settings.disabledSources), id], enabledSources: without(settings.enabledSources) };
}

export const PRIVACY_POINTS = [
  'The check of the page you are on runs inside your browser, against a list stored on your device. The page address is never sent anywhere.',
  'Only DOIs and PubMed IDs leave your browser: the DOI of a checked page that names no ISSN, and the DOIs and PubMed IDs of references when you scan citations. DOIs go to Crossref and PubMed IDs to PubMed (NCBI) to look up the journal. With free-text matching switched on, the text of citations without a DOI is sent to Crossref too during a scan.',
  'These requests go straight from your browser to Crossref and PubMed. There is no Kedzie server in between, so those two services see your IP address, as any website you visit does.',
  'No user ID, cookie or account is used. Lookup results are kept on your device for up to 30 days so the same reference is not asked for twice.',
  'Offline mode sends nothing at all.',
];
