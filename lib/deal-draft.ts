import {normalizeDraft} from './editor';
import {GUIDED_STASH_KEY} from './protection-packs';
import {scopeSchema, type Scope} from './scope';
import type {VerticalId} from './universal-verticals';

/**
 * The deal being checked on /hub, kept in this tab so that reloading, signing in or opening the full editor and
 * coming back never loses it. It holds names and amounts, so it belongs to one account: a deal typed while signed
 * out follows that person when they sign in, and another account on the same browser never sees it.
 */
export const DEAL_DRAFT_KEY = 'scopeflow:deal-check';
/** What was typed on /check, kept while its draft is open in the full editor. */
export const CHECK_FORM_KEY = 'scopeflow:check-form';
/** The page the full editor was opened from (see BACK_LABELS), so that the editor can offer the way back. */
export const EDITOR_FROM_KEY = 'scopeflow:editor-from';
export const BACK_LABELS: Record<string, string> = {'/hub': 'Back to the deal', '/check': 'Back to the terms check', '/events': 'Back to your event'};

export type DealDraft = {
  kind: VerticalId;
  /** True once the person chose the kind; until then the quote decides it. */
  picked: boolean;
  quote: string;
  currency: 'INR' | 'USD';
  party: string;
  you: string;
  title: string;
  total: number;
  advance: number;
  date: string;
  utr: string;
  terms: string[];
};
export const emptyDeal = (kind: VerticalId, picked = false): DealDraft => ({kind, picked, quote: '', currency: 'INR', party: '', you: '', title: '', total: 0, advance: 0, date: '', utr: '', terms: []});
/** True when leaving would lose something the person typed or chose. */
export const dealStarted = (d: DealDraft) => !!(d.quote || d.party || d.you || d.title || d.total || d.advance || d.date || d.utr || d.terms.length);

export const serializeDeal = (deal: DealDraft, owner: string | null) => JSON.stringify({owner, deal});
/** The stored deal, or null when there is none, it is damaged, or it belongs to another account. */
export function parseDeal(raw: string | null, owner: string | null, kinds: readonly string[]): DealDraft | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as {owner?: unknown; deal?: Record<string, unknown>};
    if (v.owner && v.owner !== owner) return null;
    const d = v.deal;
    if (!d || typeof d !== 'object' || !kinds.includes(String(d.kind))) return null;
    const text = (k: string, max: number) => (typeof d[k] === 'string' ? (d[k] as string).slice(0, max) : '');
    const num = (k: string, max: number) => (typeof d[k] === 'number' && Number.isFinite(d[k]) ? Math.min(max, Math.max(0, d[k] as number)) : 0);
    return {
      kind: d.kind as VerticalId, picked: d.picked === true, quote: text('quote', 12000), currency: d.currency === 'USD' ? 'USD' : 'INR',
      party: text('party', 200), you: text('you', 200), title: text('title', 200), total: num('total', 1e9), advance: num('advance', 100),
      date: /^\d{4}-\d{2}-\d{2}$/.test(text('date', 10)) ? text('date', 10) : '', utr: text('utr', 120),
      terms: Array.isArray(d.terms) ? d.terms.filter((t): t is string => typeof t === 'string').slice(0, 20) : [],
    };
  } catch { return null; }
}

/** The first amount written in a quote, with its currency. */
export function quoteMoney(raw: string, fallback: 'INR' | 'USD'): {currency: 'INR' | 'USD'; amount: number | null} {
  const read = (m: RegExpMatchArray | null) => { const n = m ? Number(m[1].replace(/,/g, '')) : NaN; return Number.isFinite(n) && n > 0 ? n : null; };
  const usd = read(raw.match(/\$\s*([0-9][0-9,]{1,9})/));
  if (usd) return {currency: 'USD', amount: usd};
  const inr = read(raw.match(/(?:rs\.?|inr|₹)\s*([0-9][0-9,]{1,10})/i));
  return inr ? {currency: 'INR', amount: inr} : {currency: fallback, amount: null};
}

/** Hands an unsaved agreement to the full editor (/?guided=1) and remembers the page to go back to. False when this browser refuses storage. */
export function handToEditor(scope: unknown, from: string): boolean {
  try {
    sessionStorage.setItem(GUIDED_STASH_KEY, JSON.stringify(scope));
    if (BACK_LABELS[from]) sessionStorage.setItem(EDITOR_FROM_KEY, from); else sessionStorage.removeItem(EDITOR_FROM_KEY);
    return true;
  } catch { return false; }
}
/** What another page handed over, once. A page may not know the title or the price yet: the editor asks for them. */
export function takeHanded(): Scope | null {
  try {
    const raw = sessionStorage.getItem(GUIDED_STASH_KEY); sessionStorage.removeItem(GUIDED_STASH_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw), whole = scopeSchema.safeParse(value);
    return whole.success ? whole.data : normalizeDraft(value);
  } catch { return null; }
}
/** The page the unsaved draft in the editor came from, or null. */
export function editorCameFrom(): string | null {
  try { const from = sessionStorage.getItem(EDITOR_FROM_KEY); return from && BACK_LABELS[from] ? from : null; } catch { return null; }
}
/** The draft was saved as a project: there is nothing to go back to, and the deal must not be sent twice. */
export function editorDraftSaved() {
  try { if (editorCameFrom() === '/hub') sessionStorage.removeItem(DEAL_DRAFT_KEY); sessionStorage.removeItem(EDITOR_FROM_KEY); } catch { /* storage unavailable */ }
}
/** Another draft was started: the editor no longer belongs to the page it was opened from. */
export function leaveEditorFrom() {
  try { sessionStorage.removeItem(EDITOR_FROM_KEY); } catch { /* storage unavailable */ }
}
