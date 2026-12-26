import { extractDois, normalizeTitle } from './normalize.ts';
import type { CandidateCheck, CandidateWork, ParsedCitation } from './types.ts';

const YEAR = /\b(?:18|19|20)\d{2}[a-z]?\b/;
const NAME_TOKEN = /\p{Lu}[\p{Ll}'’-]+(?:,|\s+\p{Lu}{1,3}(?=[\s.,;)]|$)|\s+\p{Lu}\.)/u;
const JOURNAL_WORD =
  /\b(?:journal|j\.|proc\.?|proceedings|transactions|trans\.|annals|ann\.|review|reviews|rev\.|letters|lett\.|nature|science|lancet|bmj|plos|ieee|acm|bulletin|quarterly|archives|arch\.)\b/i;
const VOL_PAGE = [
  /\b\d{1,4}\s*\(\d{1,3}\)\s*[:,]\s*\d+/,
  /\b(?:18|19|20)\d{2}\s*;\s*\d+/,
  /\bvol\.?\s*\d+/i,
  /\bpp?\.\s*\d+/i,
  /[:,]\s*\d{1,6}\s*[–-]\s*\d{1,6}\b/,
];

export function looksLikeCitation(text: string): boolean {
  try {
    const t = text.trim();
    if (t.length < 30 || t.length > 1000) return false;
    if (!YEAR.test(t) || !NAME_TOKEN.test(t)) return false;
    return JOURNAL_WORD.test(t) || VOL_PAGE.some((r) => r.test(t));
  } catch {
    return false;
  }
}

const NAME_INV = /(\p{Lu}[\p{L}'’-]+(?:\s(?:van|von|de|der|den|la|le|da|di|del|bin)?\s?\p{Lu}[\p{L}'’-]+)*),\s*(?:\p{Lu}\.?[\s-]*)+/gu;

function familiesFromInverted(s: string): string[] {
  const out: string[] = [];
  let m: RegExpExecArray | null;
  NAME_INV.lastIndex = 0;
  while ((m = NAME_INV.exec(s))) out.push(m[1]!);
  return out;
}

function familiesFromList(s: string): string[] {
  const out: string[] = [];
  for (const part of s.split(/,|;|\band\b|&/)) {
    const p = part.replace(/\bet al\.?/i, '').trim();
    if (!p) continue;
    const words = p.split(/\s+/);
    const fam = words.filter((w) => !/^\p{Lu}{1,3}$/u.test(w) && !/^\p{Lu}\.$/u.test(w) && !/^(?:\p{Lu}\.)+$/u.test(w));
    const pick = /^\p{Lu}{1,3}$/u.test(words[words.length - 1] ?? '') ? fam[0] : fam[fam.length - 1];
    if (pick && /^\p{Lu}/u.test(pick)) out.push(pick);
  }
  return out;
}

function sentences(s: string): string[] {
  return s.split(/\.\s+/).map((x) => x.trim().replace(/\.$/, '')).filter(Boolean);
}

export function parseCitation(text: string): ParsedCitation {
  const out: ParsedCitation = { text, authorsFamily: [] };
  try {
    const t = text.trim().replace(/^\s*(?:\[\d+\]|\(\d+\)|\d+[.)])\s*/, '');
    const doi = extractDois(t)[0];
    if (doi) out.doi = doi;
    const body = t.replace(/\b(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)?10\.\d{4,9}\/\S+/gi, '').trim();
    const paren = /\(((?:18|19|20)\d{2})[a-z]?(?:,[^)]*)?\)/.exec(body);
    const anyYear = YEAR.exec(body);
    if (paren) out.year = Number(paren[1]);
    else if (anyYear) out.year = Number(anyYear[0].slice(0, 4));

    const quoted = /[“"‘']([^”"’']{8,}?)[,.]?[”"’'](?=[,.\s]|$)/.exec(body);
    if (quoted && quoted.index > 0) {
      out.title = quoted[1]!.trim();
      const head = body.slice(0, quoted.index);
      out.authorsFamily = paren ? familiesFromInverted(head) : familiesFromList(head.replace(/[,\s]+$/, ''));
      if (!out.authorsFamily.length) out.authorsFamily = familiesFromInverted(head);
      const tail = body.slice(quoted.index + quoted[0].length).replace(/^[,.\s]+/, '').replace(/^in\s+/i, '');
      const j = tail.split(/,\s*(?:vol|no|pp|\d)/i)[0]?.split(/[.,(]/)[0]?.trim();
      if (j && /\p{L}{2}/u.test(j)) out.journal = j;
      return out;
    }
    if (paren) {
      const head = body.slice(0, paren.index);
      out.authorsFamily = familiesFromInverted(head);
      if (!out.authorsFamily.length) out.authorsFamily = familiesFromList(head);
      const rest = sentences(body.slice(paren.index + paren[0].length).replace(/^[.\s]+/, ''));
      if (rest[0]) out.title = rest[0];
      const j = rest[1]?.split(/,\s*\d/)[0]?.trim();
      if (j) out.journal = j.replace(/,\s*$/, '');
      return out;
    }
    const parts = sentences(body);
    const first = parts[0] ?? '';
    const vancouver = /^\p{Lu}[\p{L}'’-]+\s\p{Lu}{1,3}(?:,|$)/u.test(first);
    out.authorsFamily = vancouver ? familiesFromList(first) : familiesFromInverted(first + ',') .length ? familiesFromInverted(first) : familiesFromList(first);
    if (parts[1]) out.title = parts[1];
    if (parts[2]) {
      const j = parts[2].split(/\s*[\d(;]/)[0]?.trim();
      if (j && /\p{L}{2}/u.test(j)) out.journal = j;
    }
    return out;
  } catch {
    return out;
  }
}

const STOP = new Set(
  'the and for with from that this are was were its into over under about their than then also have has had not but can may use used using via per between among within without after before study analysis'.split(' '),
);

export function validateCandidate(citationText: string, candidate: CandidateWork): CandidateCheck {
  const norm = normalizeTitle(citationText);
  const words = new Set(norm.split(' '));
  const tokens = [...new Set((candidate.title ? normalizeTitle(candidate.title) : '').split(' '))].filter(
    (w) => w.length >= 3 && !STOP.has(w),
  );
  const titleScore = tokens.length ? tokens.filter((w) => words.has(w)).length / tokens.length : 0;
  const yearOk = candidate.years.some((y) => new RegExp(`(?<!\\d)${y}(?!\\d)`).test(citationText));
  const fam = candidate.authorsFamily[0] ? normalizeTitle(candidate.authorsFamily[0]) : '';
  const authorOk = fam !== '' && ` ${norm} `.includes(` ${fam} `);
  const score = 0.6 * titleScore + 0.2 * (yearOk ? 1 : 0) + 0.2 * (authorOk ? 1 : 0);
  return { ok: titleScore >= 0.85 && yearOk && authorOk, score, titleScore, yearOk, authorOk };
}

function wordCount(s: string): number {
  return s.split(/\s+/).filter(Boolean).length;
}

function clean(s: string): string {
  return s.replace(/[“”"‘’]/g, '').replace(/\s+\d.*$/, '').replace(/^[\s([]+|[\s)\].,;:]+$/g, '').replace(/\s+/g, ' ').trim();
}

function segmentsOf(s: string): string[] {
  const out: string[] = [];
  const pieces = s.split(/\.\s+/).map((p) => p.trim()).filter(Boolean);
  for (let i = 0; i < pieces.length; i++) {
    if (wordCount(pieces[i]!) !== 1) continue;
    let end = i;
    while (end + 1 < pieces.length && wordCount(pieces[end + 1]!) === 1) end++;
    if (end + 1 < pieces.length && wordCount(pieces[end + 1]!) <= 4) end++;
    if (end > i) out.push(pieces.slice(i, end + 1).join(' '));
  }
  for (const p of pieces) for (const q of p.split(/[,;:]\s+/)) out.push(q);
  return out;
}

export function journalNameCandidates(text: string, emphasized: string[] = []): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const addCand = (raw: string, min: number) => {
    const c = clean(raw);
    const n = wordCount(c);
    const key = c.toLowerCase();
    if (n < min || n > 12 || seen.has(key) || /\d/.test(c)) return;
    seen.add(key);
    out.push(c);
  };
  for (const e of emphasized) addCand(e, 1);
  const y = YEAR.exec(text);
  const after = y ? text.slice(y.index + y[0].length) : '';
  const before = y ? text.slice(0, y.index) : text;
  for (const seg of [...segmentsOf(after), ...segmentsOf(before)]) addCand(seg, 2);
  return out;
}
