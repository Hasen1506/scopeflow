import {sameContent} from './same-content';
import type {Scope} from './scope';

const LABELS: [string, (keyof Scope)[]][] = [['the deliverables', ['items', 'deliverables']], ['the fee', ['fee', 'currency']], ['the delivery date', ['due']], ['the revision rounds', ['revisions']], ['what is outside this scope', ['exclusions']], ['the working terms', ['notes']], ['the tax, deposit or payment terms', ['tax_label', 'tax_pct', 'deposit_pct', 'payment_terms', 'milestones']], ['the names', ['title', 'client']]];
/** What the other version changed, in words, so the edits still on screen can be checked against it. */
export function otherEdits(before: Scope, after: Scope): string {
  const changed = LABELS.filter(([, keys]) => keys.some(k => !sameContent(before[k], after[k]))).map(([l]) => l);
  return changed.length ? changed.join(', ').replace(/, ([^,]*)$/, ' and $1') : 'details';
}
