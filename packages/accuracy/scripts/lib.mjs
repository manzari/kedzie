import { readFileSync } from 'node:fs';
import { Cache, memoryStore } from '../../extension/src/background/lookup/cache.ts';
import { matchCitations } from '../../extension/src/background/lookup/match.ts';
import { resolveDois } from '../../extension/src/background/lookup/resolve.ts';
import { Upstream } from '../../extension/src/background/lookup/upstream.ts';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const rel = (p) => new URL(p, import.meta.url);
export const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sample(list, n, seed = 42) {
  const r = rng(seed);
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
}

// The extension's own lookup code, run in Node against Crossref.
const cache = new Cache(memoryStore());
const upstream = new Upstream({ contactEmail: process.env.CONTACT_EMAIL || '' });
export const resolve = (dois) => resolveDois(dois, cache, upstream);
export const match = (citations) => matchCitations(citations, cache, upstream);

export function report(name, value, target, unit, higherIsBetter = true) {
  const pass = higherIsBetter ? value >= target : value <= target;
  console.log(`\n${pass ? 'PASS' : 'FAIL'} ${name}: ${value.toFixed(1)}${unit} (target ${higherIsBetter ? '>=' : '<='} ${target}${unit})`);
  process.exitCode = pass ? 0 : 1;
}
