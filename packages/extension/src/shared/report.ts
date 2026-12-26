import type { PageIdentification, Verdict } from '@kedzie/core';
import { REPORT_URL } from './config.ts';

export function buildReportUrl(base: string, page: PageIdentification | undefined, verdict: Verdict | undefined): string {
  const subject = verdict?.journal?.title ?? page?.journalTitle ?? page?.doi ?? 'unknown journal';
  const title = `Verdict error: ${subject}${verdict ? ` (${verdict.label})` : ''}`;
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}title=${encodeURIComponent(title)}`;
}

export const reportUrl = (page?: PageIdentification, verdict?: Verdict): string => buildReportUrl(REPORT_URL, page, verdict);
