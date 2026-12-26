import {feeAfterItems} from './money';
import {itemLine, itemsOf, type Item, type Scope} from './scope';

/** The scope with its deliverables changed, and what is derived from them kept true: the plain list, the fee while it
 * equals their sum, and a retainer's monthly quotas ("16 posts" made 12 in the list is a quota of 12, not 16). */
export function withItems(scope: Scope, items: Item[]): Scope {
  const next: Scope = {...scope, items, fee: feeAfterItems(scope.fee, itemsOf(scope), items, scope.currency), deliverables: items.map(itemLine).join('\n')};
  if (scope.engagement === 'retainer' && scope.retainer) next.retainer = {...scope.retainer, quotas: items.filter(i => i.qty > 0).map(i => ({item_id: i.id, qty: i.qty}))};
  return next;
}
