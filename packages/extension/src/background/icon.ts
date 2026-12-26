import type { Verdict, VerdictIcon } from '@kedzie/core';

export interface Visual {
  icon: VerdictIcon | 'none';
  fill: string;
  badgeText: string;
  badgeColor: string;
  title: string;
}

export const BADGE_TEXT: Record<VerdictIcon, string> = { cross: '✕', warning: '!', check: '✓', question: '?' };
const FILL: Record<VerdictIcon, string> = { cross: '#b3261e', warning: '#9a5b00', check: '#1b7a3d', question: '#5f6368' };

export function visualFor(verdict: Verdict | undefined): Visual {
  if (!verdict) return { icon: 'none', fill: '#3b5bdb', badgeText: '', badgeColor: '#3b5bdb', title: 'Kedzie' };
  return {
    icon: verdict.icon,
    fill: FILL[verdict.icon],
    badgeText: BADGE_TEXT[verdict.icon],
    badgeColor: FILL[verdict.icon],
    title: `Kedzie: ${verdict.label}`,
  };
}

export interface Ctx2D {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, a0: number, a1: number): void;
  fill(): void;
  stroke(): void;
  clearRect(x: number, y: number, w: number, h: number): void;
}

function polygon(c: Ctx2D, pts: [number, number][]): void {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fill();
}

function line(c: Ctx2D, pts: [number, number][]): void {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.stroke();
}

function dot(c: Ctx2D, x: number, y: number, r: number): void {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

// Distinct outer shapes and white glyphs so state never depends on colour.
export function drawIcon(c: Ctx2D, s: number, v: Visual): void {
  const u = s / 16;
  c.clearRect(0, 0, s, s);
  c.fillStyle = v.fill;
  c.strokeStyle = '#ffffff';
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.lineWidth = Math.max(1.5, 2 * u);
  switch (v.icon) {
    case 'check':
      dot(c, 8 * u, 8 * u, 7.5 * u);
      line(c, [[4.5 * u, 8.5 * u], [7 * u, 11 * u], [11.5 * u, 5.5 * u]]);
      break;
    case 'cross': {
      const k = 4.8;
      polygon(c, [[k, 0.5], [16 - k, 0.5], [15.5, k], [15.5, 16 - k], [16 - k, 15.5], [k, 15.5], [0.5, 16 - k], [0.5, k]].map(([x, y]) => [x! * u, y! * u]));
      line(c, [[5.2 * u, 5.2 * u], [10.8 * u, 10.8 * u]]);
      line(c, [[10.8 * u, 5.2 * u], [5.2 * u, 10.8 * u]]);
      break;
    }
    case 'warning':
      polygon(c, [[8 * u, 0.8 * u], [15.5 * u, 14.5 * u], [0.5 * u, 14.5 * u]]);
      line(c, [[8 * u, 6 * u], [8 * u, 10 * u]]);
      c.fillStyle = '#ffffff';
      dot(c, 8 * u, 12.2 * u, 1 * u);
      break;
    case 'question':
      polygon(c, [[2 * u, 2 * u], [14 * u, 2 * u], [14 * u, 14 * u], [2 * u, 14 * u]]);
      c.beginPath();
      c.arc(8 * u, 6.6 * u, 2.4 * u, Math.PI, Math.PI * 2.55);
      c.lineTo(8 * u, 10 * u);
      c.stroke();
      c.fillStyle = '#ffffff';
      dot(c, 8 * u, 12.2 * u, 1 * u);
      break;
    default:
      dot(c, 8 * u, 8 * u, 7.5 * u);
      line(c, [[4.5 * u, 8.5 * u], [7 * u, 11 * u], [11.5 * u, 5.5 * u]]);
  }
}

const SIZES = [16, 32];

function makeCanvas(size: number): { getContext(t: '2d'): unknown } | undefined {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(size, size);
  if (typeof document !== 'undefined') {
    const el = document.createElement('canvas');
    el.width = el.height = size;
    return el;
  }
  return undefined;
}

export function renderImageData(v: Visual): Record<string, ImageData> | undefined {
  const out: Record<string, ImageData> = {};
  for (const s of SIZES) {
    const canvas = makeCanvas(s);
    const c = canvas?.getContext('2d') as (Ctx2D & { getImageData(x: number, y: number, w: number, h: number): ImageData }) | null | undefined;
    if (!c) return undefined;
    drawIcon(c, s, v);
    out[String(s)] = c.getImageData(0, 0, s, s);
  }
  return out;
}

const STATIC_ICONS = { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png', 48: 'icons/icon-48.png', 128: 'icons/icon-128.png' };

export async function applyVisual(tabId: number, v: Visual): Promise<void> {
  try {
    const imageData = v.icon === 'none' ? undefined : renderImageData(v);
    if (imageData) await chrome.action.setIcon({ tabId, imageData });
    else await chrome.action.setIcon({ tabId, path: STATIC_ICONS });
    await chrome.action.setBadgeText({ tabId, text: v.badgeText });
    if (v.badgeText) {
      await chrome.action.setBadgeBackgroundColor({ tabId, color: v.badgeColor });
      await chrome.action.setBadgeTextColor?.({ tabId, color: '#ffffff' });
    }
    await chrome.action.setTitle({ tabId, title: v.title });
  } catch {
    // tab may have closed
  }
}
