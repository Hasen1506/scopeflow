import type {Item, Scope} from '@/lib/scope';
import type {Agreement} from '@/lib/ledger';

/** What approved changes made of the signed scope: shown on the sheet instead of the scope as first approved. */
export type SheetNow = {signed: Scope; changes: number; added: Record<string, number>; removed: string[]};

/** The agreement as it stands (the approved scope with every approved change in it), or null while nothing changed. */
export function sheetNow(signed: Scope, a: Agreement | null): {scope: Scope; now: SheetNow} | null {
  const changes = a?.change_orders.filter(c => c.status === 'approved').length ?? 0;
  if (!a || !changes) return null;
  const added: Record<string, number> = {};
  const items: Item[] = a.items.map(({source, ...i}) => { if (typeof source === 'number') added[i.id] = source; return i; });
  return {
    scope: {...signed, items, deliverables: a.deliverables, fee: a.fee, revisions: a.revisions_allowed, due: a.due, ...(signed.revision_bank && a.bank ? {revision_bank: {...signed.revision_bank, amount: a.bank.allowed}} : {})},
    now: {signed, changes, added, removed: a.removed.map(i => i.title)},
  };
}
