import { describe, expect, it } from 'vitest';
import { RateGate } from '../../src/background/lookup/gate.ts';

describe('RateGate', () => {
  it('caps concurrency and spaces starts', async () => {
    const gate = new RateGate(2, 50);
    let active = 0;
    let peak = 0;
    const starts: number[] = [];
    const t0 = Date.now();
    await Promise.all(
      Array.from({ length: 6 }, () =>
        gate.run(async () => {
          starts.push(Date.now() - t0);
          active++;
          peak = Math.max(peak, active);
          await new Promise((r) => setTimeout(r, 30));
          active--;
        }),
      ),
    );
    expect(peak).toBe(2);
    expect(starts[5]!).toBeGreaterThanOrEqual(90);
  });
});

describe('RateGate queue cap', () => {
  it('rejects when the queue is full', async () => {
    const { RateGate, GateFull } = await import('../../src/background/lookup/gate.ts');
    const gate = new RateGate(1, 1000, 1);
    let release!: () => void;
    const first = gate.run(() => new Promise<void>((r) => (release = r)));
    const second = gate.run(async () => 'queued');
    await expect(gate.run(async () => 'third')).rejects.toBeInstanceOf(GateFull);
    release();
    await first;
    expect(await second).toBe('queued');
  });
});
