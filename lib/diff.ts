import {itemsOf, formatMoney, type Item, type Scope, type ClientInput} from './scope';
import {formatDay} from './time';
import {itemPriceText, lineTotal} from './money';

export type ItemField = 'title' | 'qty' | 'unit' | 'price' | 'acceptance';
export type ScopeChange =
  | {kind: 'item_added'; item: Item}
  | {kind: 'item_removed'; item: Item}
  | {kind: 'item_changed'; before: Item; after: Item; fields: ItemField[]; /** Only when the currency changed: the one `before` is priced in. */ currency_before?: string}
  | {kind: 'input_added'; input: ClientInput}
  | {kind: 'input_removed'; input: ClientInput}
  | {kind: 'input_changed'; before: ClientInput; after: ClientInput}
  /** AGR-09: every other term that is part of what gets signed: tax, deposit, schedule, payment terms, who pays, … */
  | {kind: 'term'; key: string; label: string; before: string; after: string}
  | {kind: 'field'; field: ScalarField; label: string; before: string; after: string};

type ScalarField = 'title' | 'client' | 'fee' | 'currency' | 'revisions' | 'due' | 'exclusions' | 'notes';
export const scalarLabels: Record<ScalarField, string> = {
  title: 'Project name', client: 'Client', fee: 'Fee', currency: 'Currency', revisions: 'Revision rounds',
  due: 'Delivery date', exclusions: 'Outside this scope', notes: 'Working terms',
};
const itemFields: ItemField[] = ['title', 'qty', 'unit', 'price', 'acceptance'];
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** Pair entries by id first, then by normalised title, so legacy line items still match. */
function pair<T extends {id: string; title: string}>(before: T[], after: T[]) {
  const unmatched = new Map(before.map(x => [x.id, x]));
  const pairs: [T, T][] = [];
  const added: T[] = [];
  const pending: T[] = [];
  for (const a of after) {
    const b = unmatched.get(a.id);
    if (b) { pairs.push([b, a]); unmatched.delete(a.id); } else pending.push(a);
  }
  for (const a of pending) {
    const b = [...unmatched.values()].find(x => norm(x.title) === norm(a.title));
    if (b) { pairs.push([b, a]); unmatched.delete(b.id); } else added.push(a);
  }
  return {pairs, added, removed: [...unmatched.values()]};
}

const pctText = (n: number) => `${Number(n.toFixed(3))}%`;
/** How each remaining term reads. A key without a reader here is still compared, and shown as its raw value: a change is never silent. */
const termText: Partial<Record<keyof Scope, [string, (s: Scope) => string]>> = {
  payer: ['Who pays', s => (s.payer === 'sender' ? 'the person who sent this pays the other side' : 'the client pays')],
  tax_pct: ['Tax', s => (s.tax_pct ? `${s.tax_label ?? 'Tax'} ${pctText(s.tax_pct)}` : '')],
  tax_label: ['Tax', s => (s.tax_pct ? `${s.tax_label ?? 'Tax'} ${pctText(s.tax_pct)}` : '')],
  deposit_pct: ['Deposit on signature', s => (s.deposit_pct ? `${pctText(s.deposit_pct)} of the total` : '')],
  payment_terms: ['Payment terms', s => s.payment_terms ?? ''],
  milestones: ['Payment schedule', s => (s.milestones ?? []).map(m => `${m.title} ${pctText(m.pct)}${m.due ? ` due ${formatDay(m.due)}` : ''}`).join('; ')],
  fx: ['Second currency', s => (s.fx ? `1 ${s.currency} = ${s.fx.rate} ${s.fx.currency} (${s.fx.source}, ${formatDay(s.fx.as_of)})` : '')],
  revision_bank: ['Revision bank', s => { const b = s.revision_bank; return !b ? '' : `${b.unit === 'hours' ? `${b.amount} hours` : formatMoney(b.amount, s.currency)}${b.overage_rate != null ? `, then ${formatMoney(b.overage_rate, s.currency)} an hour` : ''}`; }],
  engagement: ['Engagement', s => s.engagement ?? ''],
  retainer: ['Retainer', s => (s.retainer ? `${s.retainer.period}; ${s.retainer.quotas.map(q => `${itemsOf(s).find(i => i.id === q.item_id)?.title ?? q.item_id} × ${q.qty}`).join(', ') || 'no quotas'}; ${s.retainer.carry_over === 'cap' ? 'unused quota carries over up to a cap' : 'unused quota does not carry over'}${s.retainer.renewal ? `; ${s.retainer.renewal} renewal` : ''}` : '')],
  tds: ['TDS the client deducts', s => (s.tds ? `${pctText(s.tds.rate_pct)} (${s.tds.section_2025})` : '')],
  msmed: ['MSMED payment days', s => (s.msmed ? `${s.msmed.agreed_days != null ? `${s.msmed.agreed_days} days after acceptance` : 'MSMED Act terms apply'}` : '')],
  client_country: ['Client country', s => s.client_country ?? ''],
  language: ['Language', s => s.language ?? ''],
};
/** Compared above: items and inputs line by line, and the plain fields. `deliverables` is derived from the items. */
const covered = new Set<string>(['items', 'client_inputs', 'deliverables', ...Object.keys(scalarLabels)]);
const stable = (v: unknown): string => v === undefined ? '' : JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

function termChanges(prev: Scope, next: Scope): ScopeChange[] {
  const out: ScopeChange[] = [], seen = new Set<string>();
  for (const key of new Set([...Object.keys(termText), ...Object.keys(prev), ...Object.keys(next)])) {
    if (covered.has(key)) continue;
    const a = (prev as Record<string, unknown>)[key], b = (next as Record<string, unknown>)[key];
    if (stable(a) === stable(b)) continue;
    const reader = termText[key as keyof Scope], label = reader?.[0] ?? key.replaceAll('_', ' ');
    if (seen.has(label)) continue; // the tax name and rate are one line
    const before = reader ? reader[1](prev) : stable(a);
    let after = reader ? reader[1](next) : stable(b);
    if (before === after) {
      // Same words, different stored value (0% and no tax, or a detail the sentence leaves out): only the second kind is news.
      if (!before) continue;
      after += ' (details changed)';
    }
    seen.add(label);
    out.push({kind: 'term', key, label, before, after});
  }
  return out;
}

export function semanticDiff(prev: Scope, next: Scope): ScopeChange[] {
  const changes: ScopeChange[] = [];
  const items = pair(itemsOf(prev), itemsOf(next));
  for (const [before, after] of items.pairs) {
    // R4-02: "price" is the line's money as the client sees it (qty × unit_price when a unit price is set).
    const fields = itemFields.filter(f => f === 'price' ? safeLine(before, prev.currency) !== safeLine(after, next.currency) : (before[f] ?? null) !== (after[f] ?? null));
    if (fields.length) changes.push({kind: 'item_changed', before, after, fields, ...(prev.currency !== next.currency ? {currency_before: prev.currency} : {})});
  }
  for (const item of items.added) changes.push({kind: 'item_added', item});
  for (const item of items.removed) changes.push({kind: 'item_removed', item});

  const inputs = pair(prev.client_inputs ?? [], next.client_inputs ?? []);
  for (const [before, after] of inputs.pairs) if (before.title !== after.title || before.due !== after.due) changes.push({kind: 'input_changed', before, after});
  for (const input of inputs.added) changes.push({kind: 'input_added', input});
  for (const input of inputs.removed) changes.push({kind: 'input_removed', input});

  for (const field of Object.keys(scalarLabels) as ScalarField[]) {
    if (prev[field] === next[field]) continue;
    const show = (s: Scope) => field === 'fee' ? formatMoney(s.fee, s.currency) : String(s[field] ?? '');
    changes.push({kind: 'field', field, label: scalarLabels[field], before: show(prev), after: show(next)});
  }
  return [...changes, ...termChanges(prev, next)];
}

const safeLine = (i: Item, currency: string) => { try { return lineTotal(i, currency); } catch { return null; } };

/** Plain-language one-liner per change, used by the review page and MCP responses. */
export function describeChange(c: ScopeChange, currency: string): string {
  const line = (i: Item, cur = currency) => { const v = safeLine(i, cur); return v == null ? 'unpriced' : formatMoney(v, cur); };
  const amount = (i: Item) => (i.qty > 1 || i.unit ? ` ×${i.qty}${i.unit ? ' ' + i.unit : ''}` : '');
  switch (c.kind) {
    case 'item_added': return `Added: ${c.item.title}${amount(c.item)}${itemPriceText(c.item, currency)}`;
    case 'item_removed': return `Removed: ${c.item.title}${amount(c.item)}`;
    case 'item_changed': {
      const parts = c.fields.map(f => {
        if (f === 'title') return `renamed from “${c.before.title}”`;
        if (f === 'qty') return `quantity ${c.before.qty} → ${c.after.qty}`;
        if (f === 'unit') return `unit “${c.before.unit || '—'}” → “${c.after.unit || '—'}”`;
        if (f === 'price') return `price ${line(c.before, c.currency_before)} → ${line(c.after)}`;
        return 'acceptance criteria updated';
      });
      return `Changed: ${c.after.title} (${parts.join('; ')})`;
    }
    case 'input_added': return `Client now provides: ${c.input.title}${c.input.due ? ' by ' + formatDay(c.input.due) : ''}`;
    case 'input_removed': return `No longer needed from client: ${c.input.title}`;
    case 'input_changed': return `Client input updated: ${c.after.title}${c.after.due ? ' by ' + formatDay(c.after.due) : ''}`;
    case 'term':
    case 'field': return `${c.label}: ${c.before || 'not specified'} → ${c.after || 'not specified'}`;
  }
}

/** One earlier version as the diff-base rule sees it. `sent`: handed to the client (sent, shared, opened). */
export type VersionHistory = {version: number; status: string; revoked: boolean; sent: boolean};

/**
 * H2/M29: which earlier version a token holder's page compares against. Only versions the client
 * could already see qualify: sent (or opened) or decided, and never revoked; an unsent draft never
 * does, so its content cannot leak. Default: the last version this client approved, else the last
 * one sent. `compare` picks another qualifying version ("compare with v…"); anything else is ignored.
 */
export function diffBaseVersion(history: VersionHistory[], current: number, compare: number | null = null): number | null {
  const eligible = history.filter(h => h.version < current && !h.revoked && (h.sent || h.status !== 'pending'));
  if (compare !== null) return eligible.some(h => h.version === compare) ? compare : null;
  const approved = eligible.filter(h => h.status === 'approved').map(h => h.version);
  if (approved.length) return Math.max(...approved);
  return eligible.length ? Math.max(...eligible.map(h => h.version)) : null;
}
