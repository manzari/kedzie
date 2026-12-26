import type { SourceMeta, SourceToggles } from './types.ts';

export function makeSourceFilter(sources: SourceMeta[], toggles: SourceToggles): (sourceId: string) => boolean {
  const defaults = new Map(sources.map((s) => [s.id, s.defaultEnabled]));
  const enabled = new Set(toggles.enabled);
  const disabled = new Set(toggles.disabled);
  return (id) => {
    if (enabled.has(id)) return true;
    if (disabled.has(id)) return false;
    return defaults.get(id) ?? true;
  };
}
