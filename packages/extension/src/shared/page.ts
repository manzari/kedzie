import type { PageIdentification, Verdict } from '@kedzie/core';

export function noPublication(page: PageIdentification | undefined, verdict: Verdict | undefined): boolean {
  return !!verdict && verdict.state === 'unknown' && !(page?.via ?? []).some((s) => s !== 'domain');
}
