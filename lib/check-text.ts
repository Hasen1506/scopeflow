import type {ShieldReport, JurisdictionId, ScenarioId} from './legal-shield';
import {JURISDICTIONS} from './legal-shield';

// What the check page (app/look/check-page.tsx) needs around the rules in lib/legal-shield.ts. Pure, on the device.

/** The kind of deal the words are about; the reader can change it. */
export function guessScenario(text: string): ScenarioId {
  const is: [ScenarioId, RegExp][] = [
    ['catering', /\b(?:cater\w*|menu|plates?|buffet|veg|meals?)\b/gi],
    ['renovation', /\b(?:kitchen|plywood|tiles?|plumb\w*|electrical|contractor|renovat\w*|false ceiling|wardrobes?|civil work|painter)\b/gi],
    ['event-vendor', /\b(?:venue|hall|decor\w*|photograph\w*|video\w*|dj|wedding|event|makeup)\b/gi],
    ['rental', /\b(?:rent|rental|tenant|landlord|lease|flat|apartment|vacat\w*|lock-?in|keys?|deposit)\b/gi],
    ['freelance', /\b(?:website|app|logo|design|seo|revisions?|launch|software)\b/gi],
  ];
  let best: ScenarioId = 'freelance', most = 0;
  for (const [id, words] of is) { const n = text.match(words)?.length ?? 0; if (n > most) { best = id; most = n; } }
  return best;
}
/** The rules only know English words: anything mostly written in another script was not really read. */
export function mostlyOtherScript(text: string) {
  const letters = text.match(/\p{L}/gu)?.length ?? 0, latin = text.match(/\p{Script=Latin}/gu)?.length ?? 0;
  return letters > 0 && latin / letters < 0.6;
}
export type Trap = {id: string; excerpt: string | null};
/** What was found, in the order it stands in the text, then what is not said at all. */
export function trapsOf(report: ShieldReport, text: string): Trap[] {
  const at = (f: {excerpt: string}) => { const i = text.indexOf(f.excerpt); return i < 0 ? Infinity : i; };
  return [...[...report.findings].sort((a, b) => at(a) - at(b)).map(f => ({id: f.id, excerpt: f.excerpt})), ...report.missingProtections.map(m => ({id: m.id, excerpt: null}))];
}
/** The text cut where something was found; `n` holds the numbers of what was found there. Together the pieces are the text, unchanged. */
export function marked(text: string, traps: Trap[]): {text: string; n: number[]}[] {
  // A rule may match part of a word ("paint" in "painting"): the mark goes on to the end of it.
  const wordEnd = (at: number) => at + (text.slice(at).match(/^[\p{L}\p{M}\p{N}]*/u)?.[0].length ?? 0);
  const spans = traps.flatMap((t, i) => { const from = t.excerpt ? text.indexOf(t.excerpt) : -1; return from < 0 ? [] : [{from, to: wordEnd(from + t.excerpt!.length), n: [i + 1]}]; }).sort((a, b) => a.from - b.from);
  const joined: typeof spans = [];
  for (const s of spans) { const last = joined.at(-1); if (last && s.from < last.to) { last.to = Math.max(last.to, s.to); last.n.push(...s.n); } else joined.push({...s}); }
  const out: {text: string; n: number[]}[] = [];
  let i = 0;
  for (const s of joined) { if (s.from > i) out.push({text: text.slice(i, s.from), n: []}); out.push({text: text.slice(s.from, s.to), n: s.n}); i = s.to; }
  if (i < text.length) out.push({text: text.slice(i), n: []});
  return out;
}
/** The rules to start from where the reader is; they can pick a state or another country. */
export const placeRules = (country: string): JurisdictionId => country === 'IN' ? 'IN-GEN' : country === 'US' ? 'US-GEN' : JURISDICTIONS.find(j => j.country === 'XX')!.id;
export const numbered = (lines: string[]) => lines.map((l, i) => `${i + 1}. ${l}`).join('\n');

/** What is being given, in their own words: "Catering for 300 guests, Rs. 2,40,000." gives the first part. Empty when it starts with money or terms. */
export function firstWork(text: string): string {
  const first = text.trim().split(/[\n;।]|[.!?](?:\s|$)|,\s|\s[–—-]\s|\s(?:for|at|@)\s+(?=(?:rs\.?|inr|usd|₹|\$|€|£)\s?\d)/i)[0].trim().replace(/^(?:hi|hello|dear|hey|congratulations|congrats|namaste)\b[\s\p{L}]*$/iu, '');
  const letters = first.match(/\p{L}/gu)?.length ?? 0;
  if (letters < 5 || first.length > 120 || /[₹$€£%]|\b(?:rs\.?|inr|deposit|advance|refund\w*|pay\w*|rent|price|cash|fees?|lakhs?|you\s+are|selected)\b/i.test(first)) return '';
  return first.charAt(0).toUpperCase() + first.slice(1);
}
