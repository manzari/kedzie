import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyOverrides, loadOverrides, validateOverrides } from '../src/overrides.ts';
import type { Override } from '../src/overrides.ts';
import type { SourceData } from '../src/types.ts';

const source = (): SourceData => ({
  meta: { id: 'local-test', name: 'Test list', kind: 'blacklist', level: 'mixed', date: '2026-01-01', dateLabel: '2026', url: '', licence: 'test', redistributable: false, defaultEnabled: false },
  journals: [
    { title: 'Journal of Test Flagging', issns: ['9000-0013'], urls: ['https://flagging.example/'] },
    { title: 'Journal of Test Flagging', issns: [], urls: ['https://other-flagging.example/'] },
    { title: 'Annals of Invented Results', issns: [] },
  ],
  publishers: [{ name: 'Invented Press Ltd', urls: ['https://invented-press.example'] }],
  hijacked: [{ url: 'clone.example', title: 'Journal of Real Things', source: 'local-test' }],
  notices: [['10.5555/test.1', 'retraction', '2020-01-01']],
});

const ov = (over: Partial<Override>): Override => ({
  id: 'OVR-0001', date: '2026-11-10', source: 'local-test', target: 'journal', action: 'remove', match: {}, reason: 'Listing based on a defunct domain.', ...over,
});

describe('overrides', () => {
  it('removes only records matching every given field', () => {
    const d = source();
    const r = applyOverrides([d], { format: 1, overrides: [ov({ match: { title: 'Journal of Test Flagging', url: 'flagging.example' } })] });
    expect(d.journals.map((j) => j.urls?.[0])).toEqual(['https://other-flagging.example/', undefined]);
    expect(r).toEqual({ applied: [{ id: 'OVR-0001', removed: 1 }], unmatched: [] });
  });

  it('handles every target and reports unmatched ids', () => {
    const d = source();
    const r = applyOverrides([d], {
      format: 1,
      overrides: [
        ov({ id: 'a', match: { issn: '90000013' } }),
        ov({ id: 'b', target: 'publisher', match: { name: 'Invented Press' } }),
        ov({ id: 'c', target: 'hijacked', match: { url: 'https://www.clone.example/x' } }),
        ov({ id: 'd', target: 'notice', match: { doi: 'https://doi.org/10.5555/TEST.1' } }),
        ov({ id: 'e', match: { title: 'Nothing Like This' } }),
        ov({ id: 'f', source: 'other-source', match: { title: 'Annals of Invented Results' } }),
      ],
    });
    expect(r.applied.map((a) => a.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(r.unmatched).toEqual(['e', 'f']);
    expect(d.journals).toHaveLength(2);
    expect(d.publishers).toHaveLength(0);
    expect(d.hijacked).toHaveLength(0);
    expect(d.notices).toHaveLength(0);
  });

  it('rejects malformed files', () => {
    expect(() => validateOverrides({ format: 2, overrides: [] })).toThrow();
    expect(() => validateOverrides({ format: 1, overrides: [ov({ reason: '' })] })).toThrow(/reason/);
    expect(() => validateOverrides({ format: 1, overrides: [ov({ match: {} })] })).toThrow(/match/);
    expect(() => validateOverrides({ format: 1, overrides: [ov({ target: 'hijacked', match: { title: 'x' } })] })).toThrow(/invalid match/);
    expect(() => validateOverrides({ format: 1, overrides: [ov({ match: { issn: '9000-0013' } }), ov({ match: { issn: '9000-0013' } })] })).toThrow(/duplicate/);
    expect(() => validateOverrides({ format: 1, overrides: [ov({ date: '10.11.2026', match: { issn: '9000-0013' } })] })).toThrow(/date/);
  });

  it('treats a missing default file as empty but a missing explicit file as an error', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ovr-'));
    try {
      await expect(loadOverrides(join(dir, 'none.json'), false)).resolves.toEqual({ format: 1, overrides: [] });
      await expect(loadOverrides(join(dir, 'none.json'), true)).rejects.toThrow(/not readable/);
      writeFileSync(join(dir, 'o.json'), JSON.stringify({ format: 1, overrides: [ov({ match: { issn: '9000-0013' } })] }));
      expect((await loadOverrides(join(dir, 'o.json'), true)).overrides).toHaveLength(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('ships a valid repository file', async () => {
    const f = await loadOverrides(join(import.meta.dirname, '..', 'overrides.json'), true);
    expect(f.format).toBe(1);
  });
});
