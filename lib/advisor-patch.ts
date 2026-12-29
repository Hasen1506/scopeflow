import { dateString, itemsOf, MAX_AMOUNT, newId, type ClientInput, type Item, type Milestone, type Scope } from './scope';
import { currencyList } from './currency';
import { withItems } from './with-items';

export type DraftItemPatch = {
  title: string;
  qty?: number;
  unit?: string;
  price?: number | null;
  unit_price?: number;
  acceptance?: string;
};

export type DraftClientInputPatch = {
  title: string;
  due?: string;
};

export type DraftMilestonePatch = {
  title: string;
  pct: number;
  due?: string;
};

export type EditorDraftPatch = {
  title?: string;
  client?: string;
  fee?: number;
  currency?: Scope['currency'];
  revisions?: number;
  due?: string;
  payment_terms?: string;
  exclusions?: string;
  notes?: string;
  append_exclusions?: string;
  append_notes?: string;
  tax_label?: string;
  tax_pct?: number;
  deposit_pct?: number;
  items?: DraftItemPatch[];
  client_inputs?: DraftClientInputPatch[];
  milestones?: DraftMilestonePatch[];
};

const PATCH_FENCE_RE = /```(?:contractlock-patch|json:contractlock-patch)\s*\n([\s\S]*?)```/i;
const VALID_CURRENCIES = new Set<string>(currencyList.map((c) => c.code));

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

// AGR-11: a value the agreement could not hold (scopeSchema's limits) is left out, never bent into another one.
function asStr(v: unknown, max: number, min = 1): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t.length >= min && t.length <= max ? t : undefined;
}

function asNum(v: unknown, min: number, max: number): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined;
}
const asInt = (v: unknown, min: number, max: number) => Number.isInteger(v) ? asNum(v, min, max) : undefined;
const asDate = (v: unknown) => typeof v === 'string' && dateString.safeParse(v.trim()).success ? v.trim() : '';
/** The rows of a list, or null when one of them cannot be used: half a list would be another agreement. */
function rowsOf<T>(raw: unknown, max: number, read: (row: Record<string, unknown>) => T | null): T[] | null {
  if (!Array.isArray(raw) || !raw.length || raw.length > max) return null;
  const rows = raw.map(row => (isRecord(row) ? read(row) : null));
  return rows.every(row => row !== null) ? rows as T[] : null;
}

function sanitizePatch(raw: unknown): EditorDraftPatch | null {
  if (!isRecord(raw)) return null;
  const out: EditorDraftPatch = {};

  const title = asStr(raw.title, 160, 3);
  if (title) out.title = title;
  const client = asStr(raw.client, 120, 2);
  if (client) out.client = client;
  const fee = asNum(raw.fee, 0, MAX_AMOUNT);
  if (fee !== undefined) out.fee = fee;
  if (typeof raw.currency === 'string' && VALID_CURRENCIES.has(raw.currency.toUpperCase())) {
    out.currency = raw.currency.toUpperCase() as Scope['currency'];
  }
  const revisions = asInt(raw.revisions, 0, 50);
  if (revisions !== undefined) out.revisions = revisions;
  const due = asDate(raw.due);
  if (due) out.due = due;
  const paymentTerms = asStr(raw.payment_terms, 500);
  if (paymentTerms) out.payment_terms = paymentTerms;
  const exclusions = asStr(raw.exclusions, 3000);
  if (exclusions) out.exclusions = exclusions;
  const notes = asStr(raw.notes, 3000);
  if (notes) out.notes = notes;
  const appendExclusions = asStr(raw.append_exclusions, 1500);
  if (appendExclusions) out.append_exclusions = appendExclusions;
  const appendNotes = asStr(raw.append_notes, 1500);
  if (appendNotes) out.append_notes = appendNotes;
  const taxLabel = asStr(raw.tax_label, 24);
  if (taxLabel) out.tax_label = taxLabel;
  const taxPct = asNum(raw.tax_pct, 0, 100);
  if (taxPct !== undefined) out.tax_pct = taxPct;
  const depositPct = asNum(raw.deposit_pct, 0, 100);
  if (depositPct !== undefined) out.deposit_pct = depositPct;

  const items = rowsOf(raw.items, 60, row => {
    const itemTitle = asStr(row.title, 200, 2);
    const amount = row.qty === undefined ? 1 : asNum(row.qty, 0, 10_000);
    const price = row.price == null ? null : asNum(row.price, 0, MAX_AMOUNT);
    const unitPrice = row.unit_price == null ? null : asNum(row.unit_price, 0, MAX_AMOUNT);
    if (!itemTitle || !amount || price === undefined || unitPrice === undefined) return null;
    // "2.5 days" is one line for 2.5 days; its price each cannot be multiplied by a whole quantity.
    const whole = Number.isInteger(amount), unit = typeof row.unit === 'string' ? row.unit.trim().slice(0, 40) : '';
    if (!whole && unitPrice !== null) return null;
    return {
      title: itemTitle,
      qty: whole ? amount : 1,
      unit: whole ? unit : `${amount} ${unit}`.trim().slice(0, 40),
      acceptance: typeof row.acceptance === 'string' ? row.acceptance.trim().slice(0, 1000) : '',
      ...(unitPrice !== null ? { price: null, unit_price: unitPrice } : { price }),
    };
  });
  if (items) out.items = items;

  const inputs = rowsOf(raw.client_inputs, 20, row => {
    const inputTitle = asStr(row.title, 200, 2);
    return inputTitle ? { title: inputTitle, due: asDate(row.due) } : null;
  });
  if (inputs) out.client_inputs = inputs;

  const milestones = rowsOf(raw.milestones, 12, row => {
    const mTitle = asStr(row.title, 120, 2), pct = asNum(row.pct, 0, 100);
    return mTitle && pct ? { title: mTitle, pct: Math.round(pct * 100) / 100, due: asDate(row.due) } : null;
  });
  // The same rule as scopeSchema: shares that do not add up to 100% are no schedule.
  if (milestones && Math.abs(milestones.reduce((acc, m) => acc + m.pct, 0) - 100) <= 0.01) out.milestones = milestones;

  return Object.keys(out).length > 0 ? out : null;
}

export function summarizePatch(patch: EditorDraftPatch): string[] {
  const tags: string[] = [];
  if (patch.title) tags.push('Title');
  if (patch.client) tags.push('Counterparty');
  if (patch.items?.length) tags.push(`${patch.items.length} deliverable${patch.items.length === 1 ? '' : 's'}`);
  if (patch.fee !== undefined) tags.push('Fee');
  if (patch.payment_terms || patch.milestones?.length || patch.deposit_pct !== undefined) tags.push('Payment terms');
  if (patch.exclusions || patch.append_exclusions) tags.push('Exclusions');
  if (patch.notes || patch.append_notes) tags.push('Working terms');
  if (patch.client_inputs?.length) tags.push(`${patch.client_inputs.length} client input${patch.client_inputs.length === 1 ? '' : 's'}`);
  return tags;
}

/** Extracts a fenced ```contractlock-patch JSON block from an AI Advisor reply. Pure. */
export function extractAdvisorPatch(markdown: string): {
  cleanMarkdown: string;
  patch: EditorDraftPatch | null;
  summary: string[];
} {
  const match = markdown.match(PATCH_FENCE_RE);
  if (!match) return { cleanMarkdown: markdown, patch: null, summary: [] };

  let parsed: unknown = null;
  try {
    parsed = JSON.parse(match[1].trim());
  } catch {
    return { cleanMarkdown: markdown.replace(PATCH_FENCE_RE, '').trim(), patch: null, summary: [] };
  }

  const patch = sanitizePatch(parsed);
  const cleanMarkdown = markdown.replace(PATCH_FENCE_RE, '').trim();
  return {
    cleanMarkdown,
    patch,
    summary: patch ? summarizePatch(patch) : [],
  };
}

function appendText(base: string, addition: string): string {
  const b = base.trim();
  const a = addition.trim();
  if (!a) return base;
  if (!b) return a;
  if (b.toLowerCase().includes(a.toLowerCase())) return base;
  const sep = /[.!?।]$/.test(b) ? '\n' : '.\n';
  const joined = `${b}${sep}${a}`;
  return joined.length > 3000 ? base : joined; // half a clause can say the opposite
}

/** AGR-11: a line that is still there keeps its id: deliveries, invoices and monthly quantities refer to it. */
function idKeeper(before: readonly { id: string; title: string }[], prefix: string) {
  const norm = (t: string) => t.trim().toLowerCase().replace(/\s+/g, ' '), left = [...before];
  return (title: string) => {
    const at = left.findIndex(x => norm(x.title) === norm(title));
    return at < 0 ? newId(prefix) : left.splice(at, 1)[0].id;
  };
}

/** Merges an AI Advisor patch into the active editor Scope while respecting scopeSchema invariants. Pure. */
export function mergeDraftPatch(current: Scope, patch: EditorDraftPatch): Scope {
  const next: Scope = { ...current };

  if (patch.title !== undefined) next.title = patch.title;
  if (patch.client !== undefined) next.client = patch.client;
  if (patch.fee !== undefined) next.fee = patch.fee;
  if (patch.currency !== undefined) next.currency = patch.currency;
  if (patch.revisions !== undefined) next.revisions = patch.revisions;
  if (patch.due !== undefined) next.due = patch.due;
  if (patch.payment_terms !== undefined) next.payment_terms = patch.payment_terms;
  if (patch.tax_label !== undefined) next.tax_label = patch.tax_label;
  if (patch.tax_pct !== undefined) next.tax_pct = patch.tax_pct;

  if (patch.exclusions !== undefined) {
    next.exclusions = patch.exclusions;
  } else if (patch.append_exclusions) {
    next.exclusions = appendText(next.exclusions, patch.append_exclusions);
  }

  if (patch.notes !== undefined) {
    next.notes = patch.notes;
  } else if (patch.append_notes) {
    next.notes = appendText(next.notes, patch.append_notes);
  }

  if (patch.items && patch.items.length > 0) {
    const idFor = idKeeper(itemsOf(current), 'i');
    const built: Item[] = patch.items.map(i => ({
      id: idFor(i.title),
      title: i.title,
      qty: i.qty ?? 1,
      unit: i.unit ?? '',
      price: i.unit_price !== undefined ? null : (i.price ?? null),
      ...(i.unit_price !== undefined ? { unit_price: i.unit_price } : {}),
      acceptance: i.acceptance ?? '',
    }));
    Object.assign(next, withItems({ ...next, fee: current.fee }, built), patch.fee !== undefined ? { fee: patch.fee } : {});
  }

  if (patch.client_inputs && patch.client_inputs.length > 0) {
    const idFor = idKeeper(current.client_inputs ?? [], 'c');
    const inputs: ClientInput[] = patch.client_inputs.map(c => ({
      id: idFor(c.title),
      title: c.title,
      due: c.due ?? '',
    }));
    next.client_inputs = inputs;
  }

  // Never leave both deposit_pct and milestones set (scopeSchema rejects that combination).
  if (patch.milestones && patch.milestones.length > 0) {
    const idFor = idKeeper(current.milestones ?? [], 'm');
    const milestones: Milestone[] = patch.milestones.map(m => ({
      id: idFor(m.title),
      title: m.title,
      pct: m.pct,
      due: m.due ?? '',
    }));
    next.milestones = milestones;
    delete next.deposit_pct;
  } else if (patch.deposit_pct !== undefined) {
    next.deposit_pct = patch.deposit_pct;
    delete next.milestones;
  }

  return next;
}

/** Builds a concise text summary of the live editor draft to attach as AI Advisor context. Pure. */
export function summarizeScopeForAdvisor(scope: Scope): string {
  const items = itemsOf(scope);
  const lines = [
    `ACTIVE EDITOR DRAFT:`,
    `- Title: ${scope.title || '(untitled)'}`,
    `- Counterparty: ${scope.client || '(not set)'}`,
    `- Fee: ${scope.fee} ${scope.currency} | Revisions: ${scope.revisions} | Target date: ${scope.due || '(not set)'}`,
    scope.payment_terms ? `- Payment terms: ${scope.payment_terms}` : '',
    scope.deposit_pct ? `- Deposit: ${scope.deposit_pct}%` : '',
    scope.milestones?.length
      ? `- Milestones: ${scope.milestones.map(m => `${m.title} (${m.pct}%)`).join(', ')}`
      : '',
    `- Deliverables (${items.length}): ${items.map(i => `${i.title}${i.qty > 1 ? ` ×${i.qty} ${i.unit}`.trimEnd() : ''}${i.acceptance ? ` [Done when: ${i.acceptance}]` : ''}`).join(' | ') || '(none)'}`,
    `- Exclusions: ${scope.exclusions.trim() || '(empty)'}`,
    `- Working terms: ${scope.notes.trim() || '(empty)'}`,
    scope.client_inputs?.length
      ? `- Counterparty provides: ${scope.client_inputs.map(c => c.title).join(', ')}`
      : '- Counterparty provides: (none)',
  ].filter(Boolean);
  return lines.join('\n').slice(0, 3600);
}
