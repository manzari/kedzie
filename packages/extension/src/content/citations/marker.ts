import type { Verdict, VerdictState } from '@kedzie/core';

const DEFAULT_REPORT_URL = 'https://github.com/manzari/kedzie/issues/new';
const REPORT_URL: string = typeof __REPORT_URL__ === 'string' && __REPORT_URL__ ? __REPORT_URL__ : DEFAULT_REPORT_URL;
const UNKNOWN_SUMMARY = 'Not on any enabled list. Free whitelists miss many good subscription journals.';

export const MARKER_ATTR = 'data-jc-marker';

const STATE_TEXT: Record<VerdictState | 'pending', { icon: string; text: string }> = {
  flagged: { icon: '✕', text: 'Flagged' },
  disputed: { icon: '!', text: 'Disputed' },
  listed: { icon: '✓', text: 'Listed' },
  unknown: { icon: '?', text: 'Unknown' },
  pending: { icon: '…', text: 'Checking' },
};

const STYLE = `
:host{all:initial;display:inline-block;margin:0 0 0 .4em;vertical-align:baseline;font:600 11px/1.4 system-ui,sans-serif}
.wrap{position:relative;display:inline-block}
.chip{display:inline-flex;gap:.3em;align-items:center;padding:0 .5em;border:1px solid var(--bd);border-radius:999px;background:var(--bg);color:var(--fg);cursor:default;white-space:nowrap}
.chip:focus-visible{outline:2px solid var(--fg);outline-offset:1px}
.bytext .chip{border-style:dashed}
.tm{font-weight:400;opacity:.85}
.card{display:none;position:absolute;z-index:2147483647;left:0;top:calc(100% + 4px);width:max-content;max-width:min(320px,80vw);box-sizing:border-box;padding:8px 10px;border:1px solid var(--bd);border-radius:6px;background:var(--cbg);color:var(--cfg);font:400 12px/1.45 system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.25);white-space:normal;text-align:left}
.wrap:hover .card,.wrap:focus-within .card{display:block}
.card strong{display:block;margin-bottom:4px;font-size:12px}
.card ul{margin:0 0 4px;padding:0 0 0 16px}
.card li{margin:0 0 2px}
.card p{margin:0 0 4px}
.card a{color:var(--link);text-decoration:underline}
.flagged{--bg:#fde8e8;--fg:#8a1c1c;--bd:#c53030}
.disputed{--bg:#fff3d6;--fg:#7a4a00;--bd:#c27803}
.listed{--bg:#e3f6e8;--fg:#17623a;--bd:#2f855a}
.unknown,.pending{--bg:#eceef1;--fg:#4a5058;--bd:#9aa1ab}
.wrap{--cbg:#fff;--cfg:#1d2026;--link:#1a56b8}
@media (prefers-color-scheme:dark){
.flagged{--bg:#3b1515;--fg:#fca5a5;--bd:#e05252}
.disputed{--bg:#3a2a08;--fg:#fcd58a;--bd:#d99a2b}
.listed{--bg:#11301f;--fg:#8be0ae;--bd:#3fa56f}
.unknown,.pending{--bg:#2b2f35;--fg:#c3c8d0;--bd:#6b7380}
.wrap{--cbg:#1f2227;--cfg:#e6e8eb;--link:#8ab4f8}
}
`;

export interface MarkerInit {
  byText: boolean;
  subject: string;
}

export interface Marker {
  host: HTMLElement;
  setPending(): void;
  setVerdict(verdict: Verdict | null): void;
  remove(): void;
}

export function reportUrlFor(subject: string, verdict: Verdict | null): string {
  const title = `Verdict error: ${subject}${verdict ? ` (${verdict.label})` : ''}`;
  return `${REPORT_URL}${REPORT_URL.includes('?') ? '&' : '?'}title=${encodeURIComponent(title)}`;
}

function el<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = doc.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function createMarker(doc: Document, init: MarkerInit): Marker {
  const host = doc.createElement('span');
  host.setAttribute(MARKER_ATTR, '');
  const root = host.attachShadow({ mode: 'open' });
  const style = doc.createElement('style');
  style.textContent = STYLE;
  const wrap = el(doc, 'span', 'wrap');
  const chip = el(doc, 'span', 'chip');
  chip.tabIndex = 0;
  chip.setAttribute('aria-describedby', 'card');
  const icon = el(doc, 'span');
  icon.setAttribute('aria-hidden', 'true');
  const txt = el(doc, 'span');
  chip.append(icon, txt);
  if (init.byText) chip.append(el(doc, 'span', 'tm', 'matched by text'));
  const card = el(doc, 'div', 'card');
  card.id = 'card';
  card.setAttribute('role', 'tooltip');
  wrap.append(chip, card);
  root.append(style, wrap);
  chip.addEventListener('keydown', (e) => {
    if ((e as KeyboardEvent).key === 'Escape') chip.blur();
  });

  function paint(state: VerdictState | 'pending'): void {
    const s = STATE_TEXT[state];
    wrap.className = `wrap ${state}${init.byText ? ' bytext' : ''}`;
    host.dataset.state = state;
    icon.textContent = s.icon;
    txt.textContent = s.text;
  }

  return {
    host,
    setPending() {
      paint('pending');
      card.replaceChildren(el(doc, 'strong', undefined, 'Checking this reference'));
    },
    setVerdict(verdict) {
      paint(verdict?.state ?? 'unknown');
      const parts: Node[] = [el(doc, 'strong', undefined, verdict?.label ?? 'Unknown')];
      if (!verdict || verdict.evidence.length === 0) parts.push(el(doc, 'p', undefined, verdict?.summary ?? UNKNOWN_SUMMARY));
      if (verdict && verdict.evidence.length) {
        const ul = el(doc, 'ul');
        for (const ev of verdict.evidence) ul.append(el(doc, 'li', undefined, ev.text));
        parts.push(ul);
      }
      if (verdict?.notes.length) {
        const ul = el(doc, 'ul', 'notes');
        for (const n of verdict.notes) ul.append(el(doc, 'li', undefined, n));
        parts.push(ul);
      }
      const a = el(doc, 'a', 'report', 'Report an error');
      a.href = reportUrlFor(init.subject, verdict);
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      parts.push(a);
      card.replaceChildren(...parts);
    },
    remove() {
      host.remove();
    },
  };
}

const INLINE_AFTER = new Set(['A', 'CITE', 'SPAN', 'EM', 'I', 'B', 'STRONG', 'SUP', 'SMALL', 'ABBR', 'U', 'MARK']);

export function placeMarker(container: Element, host: HTMLElement): void {
  if (container.tagName === 'TR') (container.lastElementChild ?? container).append(host);
  else if (INLINE_AFTER.has(container.tagName)) container.after(host);
  else container.append(host);
}
