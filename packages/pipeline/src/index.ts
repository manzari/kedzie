import type { IndexMeta } from '@kedzie/core';
import { run } from './run.ts';

export { configFingerprint } from './run.ts';
import type { OverrideReport } from './overrides.ts';

export type { Override, OverrideFile, OverrideReport } from './overrides.ts';

export interface PipelineOptions {
  outDir: string;
  configPath?: string;
  allowShrink?: boolean;
  cacheDir?: string;
  fetchImpl?: typeof fetch;
}

export interface PipelineResult {
  meta: IndexMeta;
  indexPath: string;
  metaPath: string;
  overrides?: OverrideReport;
}

export async function runPipeline(options: PipelineOptions): Promise<PipelineResult> {
  return run(options);
}
