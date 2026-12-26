import { itemLine, itemsOf, newId, type ClientInput, type Item, type Milestone, type Scope } from './scope';
import { currencyList } from './currency';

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

function asStr(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t ? t.slice(0, max) : undefined;
}

function asNum(v: unknown, min: number, max: number): number | undefined {
  if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
  return Math.min(max, Math.max(min, v));
}

function sanitizePatch(raw: unknown): EditorDraftPatch | null {
  if (!isRecord(raw)) return null;
  const out: EditorDraftPatch = {};

  const title = asStr(raw.title, 160);
  if (title) out.title = title;
  const client = asStr(raw.client, 120);
  if (client) out.client = client;
  const fee = asNum(raw.fee, 0, 10_000_000);
  if (fee !== undefined) out.fee = fee;
  if (typeof raw.currency === 'string' && VALID_CURRENCIES.has(raw.currency.toUpperCase())) {
    out.currency = raw.currency.toUpperCase() as Scope['currency'];
  }
  const revisions = asNum(raw.revisions, 0, 50);
  if (revisions !== undefined) out.revisions = Math.round(revisions);
  if (typeof raw.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.due.trim())) {
    out.due = raw.due.trim();
  }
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
  if (depositPct !== undefined) out.deposit_pct = Math.round(depositPct);

  if (Array.isArray(raw.items)) {
    const cleanItems: DraftItemPatch[] = [];
    for (const row of raw.items.slice(0, 30)) {
      if (!isRecord(row)) continue;
      const itemTitle = asStr(row.title, 200);
      if (!itemTitle) continue;
      const qty = asNum(row.qty, 1, 10_000);
      const unit = typeof row.unit === 'string' ? row.unit.trim().slice(0, 40) : '';
      const acceptance = typeof row.acceptance === 'string' ? row.acceptance.trim().slice(0, 1000) : '';
      const price = row.price === null ? null : asNum(row.price, 0, 10_000_000);
      const unitPrice = asNum(row.unit_price, 0, 10_000_000);
      cleanItems.push({
        title: itemTitle,
        qty: qty !== undefined ? Math.round(qty) : 1,
        unit,
        acceptance,
        ...(unitPrice !== undefined ? { price: null, unit_price: unitPrice } : { price: price ?? null }),
      });
    }
    if (cleanItems.length > 0) out.items = cleanItems;
  }

  if (Array.isArray(raw.client_inputs)) {
    const cleanInputs: DraftClientInputPatch[] = [];
    for (const row of raw.client_inputs.slice(0, 20)) {
      if (!isRecord(row)) continue;
      const inputTitle = asStr(row.title, 200);
      if (!inputTitle) continue;
      const due = typeof row.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.due.trim()) ? row.due.trim() : '';
      cleanInputs.push({ title: inputTitle, due });
    }
    if (cleanInputs.length > 0) out.client_inputs = cleanInputs;
  }

  if (Array.isArray(raw.milestones)) {
    const cleanMilestones: DraftMilestonePatch[] = [];
    for (const row of raw.milestones.slice(0, 12)) {
      if (!isRecord(row)) continue;
      const mTitle = asStr(row.title, 120);
      const pct = asNum(row.pct, 1, 100);
      if (!mTitle || pct === undefined) continue;
      const due = typeof row.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.due.trim()) ? row.due.trim() : '';
      cleanMilestones.push({ title: mTitle, pct: Math.round(pct * 100) / 100, due });
    }
    const pctSum = cleanMilestones.reduce((acc, m) => acc + m.pct, 0);
    if (cleanMilestones.length > 0 && Math.abs(pctSum - 100) <= 0.5) {
      out.milestones = cleanMilestones;
    }
  }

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
  if (!b) return a.slice(0, 3000);
  if (b.toLowerCase().includes(a.toLowerCase())) return base;
  const sep = /[.!?।]$/.test(b) ? '\n' : '.\n';
  return `${b}${sep}${a}`.slice(0, 3000);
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
    const built: Item[] = patch.items.map(i => ({
      id: newId('i'),
      title: i.title,
      qty: i.qty ?? 1,
      unit: i.unit ?? '',
      price: i.unit_price !== undefined ? null : (i.price ?? null),
      ...(i.unit_price !== undefined ? { unit_price: i.unit_price } : {}),
      acceptance: i.acceptance ?? '',
    }));
    next.items = built;
    next.deliverables = built.map(itemLine).join('\n');
  }

  if (patch.client_inputs && patch.client_inputs.length > 0) {
    const inputs: ClientInput[] = patch.client_inputs.map(c => ({
      id: newId('c'),
      title: c.title,
      due: c.due ?? '',
    }));
    next.client_inputs = inputs;
  }

  // Never leave both deposit_pct and milestones set (scopeSchema rejects that combination).
  if (patch.milestones && patch.milestones.length > 0) {
    const milestones: Milestone[] = patch.milestones.map(m => ({
      id: newId('m'),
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
