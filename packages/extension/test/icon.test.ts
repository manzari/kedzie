import { describe, expect, it } from 'vitest';
import type { Verdict } from '@kedzie/core';
import { BADGE_TEXT, drawIcon, visualFor, type Ctx2D } from '../src/background/icon.ts';

const verdict = (icon: Verdict['icon'], colour: Verdict['colour'], label: string): Verdict => ({
  state: 'unknown', reason: 'none', colour, icon, label, summary: '', publisherLevel: false, matchedByText: false, evidence: [], notes: [],
});

function record(v: ReturnType<typeof visualFor>): string {
  const ops: string[] = [];
  const c = new Proxy({}, {
    get: (_t, k) => (typeof k === 'string' && !['fillStyle', 'strokeStyle', 'lineWidth'].includes(k) ? (...a: unknown[]) => ops.push(`${k}(${a.map((x) => (typeof x === 'number' ? x.toFixed(1) : x)).join(',')})`) : undefined),
    set: () => true,
  }) as Ctx2D;
  drawIcon(c, 32, v);
  return ops.join(';');
}

describe('state to icon and badge', () => {
  it('maps each icon to badge text and colour', () => {
    expect(BADGE_TEXT).toEqual({ cross: '✕', warning: '!', check: '✓', question: '?' });
    const cases: [Verdict['icon'], Verdict['colour']][] = [['cross', 'red'], ['warning', 'amber'], ['check', 'green'], ['question', 'grey']];
    const fills = new Set<string>();
    for (const [icon, colour] of cases) {
      const v = visualFor(verdict(icon, colour, 'L'));
      expect(v.badgeText).toBe(BADGE_TEXT[icon]);
      expect(v.title).toContain('L');
      fills.add(v.fill);
    }
    expect(fills.size).toBe(4);
  });

  it('has no badge without a verdict', () => {
    const v = visualFor(undefined);
    expect(v.icon).toBe('none');
    expect(v.badgeText).toBe('');
  });

  it('draws a distinct shape per state', () => {
    const shapes = (['cross', 'warning', 'check', 'question'] as const).map((i) => record(visualFor(verdict(i, 'grey', 'x'))));
    expect(new Set(shapes).size).toBe(4);
  });
});
