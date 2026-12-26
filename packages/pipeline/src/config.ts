import { readFile } from 'node:fs/promises';
import type { PipelineConfig } from './types.ts';

export const DEFAULT_ENABLED: Record<string, boolean> = {
  doaj: true,
  medline: true,
  'retraction-watch': true,
  hijacked: false,
  bealls: false,
  kscien: false,
  spj: false,
};

export async function loadConfig(path: string): Promise<PipelineConfig> {
  const raw = JSON.parse(await readFile(path, 'utf8')) as Partial<PipelineConfig>;
  return { sources: raw.sources ?? {}, local: raw.local ?? [], ...(raw.overridesPath ? { overridesPath: raw.overridesPath } : {}) };
}

export function isEnabled(cfg: PipelineConfig, id: string): boolean {
  return cfg.sources[id]?.enabled ?? DEFAULT_ENABLED[id] ?? false;
}
