declare const __REPORT_URL__: string;
declare const __INDEX_PUBLIC_KEY__: string;
declare const __INDEX_URL__: string;
declare const __CONTACT_EMAIL__: string;
declare const __CROSSREF_URL__: string;
declare const __NCBI_URL__: string;

export const REPORT_URL: string =
  typeof __REPORT_URL__ === 'string' ? __REPORT_URL__ : 'https://github.com/manzari/kedzie/issues/new';
export const INDEX_PUBLIC_KEY: string = typeof __INDEX_PUBLIC_KEY__ === 'string' ? __INDEX_PUBLIC_KEY__ : '';
export const INDEX_URL: string = typeof __INDEX_URL__ === 'string' ? __INDEX_URL__ : '';
export const CONTACT_EMAIL: string = typeof __CONTACT_EMAIL__ === 'string' ? __CONTACT_EMAIL__ : '';
export const CROSSREF_URL: string = typeof __CROSSREF_URL__ === 'string' ? __CROSSREF_URL__ : '';
export const NCBI_URL: string = typeof __NCBI_URL__ === 'string' ? __NCBI_URL__ : '';
