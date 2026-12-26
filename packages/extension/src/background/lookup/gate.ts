const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class GateFull extends Error {
  constructor() {
    super('upstream queue full');
    this.name = 'GateFull';
  }
}

export class RateGate {
  private active = 0;
  private queue: (() => void)[] = [];
  private nextStart = 0;
  private concurrency: number;
  private perSecond: number;
  private maxQueue: number;

  constructor(concurrency: number, perSecond: number, maxQueue = 500) {
    this.concurrency = concurrency;
    this.perSecond = perSecond;
    this.maxQueue = maxQueue;
  }

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active < this.concurrency) this.active++;
    else if (this.queue.length >= this.maxQueue) throw new GateFull();
    else await new Promise<void>((r) => this.queue.push(r));
    try {
      const now = Date.now();
      const start = Math.max(now, this.nextStart);
      this.nextStart = start + 1000 / this.perSecond;
      if (start > now) await sleep(start - now);
      return await fn();
    } finally {
      const next = this.queue.shift();
      if (next) next();
      else this.active--;
    }
  }
}

export interface CrossrefLimits {
  single: { concurrency: number; perSecond: number };
  list: { concurrency: number; perSecond: number };
}

export const crossrefLimits = (polite: boolean): CrossrefLimits =>
  polite
    ? { single: { concurrency: 3, perSecond: 10 }, list: { concurrency: 3, perSecond: 3 } }
    : { single: { concurrency: 1, perSecond: 5 }, list: { concurrency: 1, perSecond: 1 } };
