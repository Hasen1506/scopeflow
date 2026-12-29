import {schedule, totals} from './money';
import {deliveriesOf, feeToDate, paymentsOf, type Agreement, type LedgerEntry} from './ledger';
import {fromMinor, roundMajor} from './minor';
import {isForeign} from './money-ledger';
import {senderPays, type Scope} from './scope';

export type PaidAhead = {
  /** What will have been paid, this payment included. */ paid: number; total: number;
  /** What the agreement asks for by today; null when it names no dates and no steps. */ asked: number | null;
  /** Paid beyond that. */ ahead: number;
  /** Something is on the record as handed over, and not refused. */ handedOver: boolean;
};
/**
 * For the person who pays, before the next payment: is this more than they agreed to have paid by now? Only facts
 * from the record: the signed schedule, what was paid, what was handed over. Null when there is nothing to say.
 * A step counts as due when its date has come, or, without a date, when its part was handed over.
 */
export function paidAhead(content: Scope, agreement: Agreement, entries: LedgerEntry[], today: string, adding = 0): PaidAhead | null {
  if (!senderPays(content) || agreement.months) return null;
  const t = totals(content, feeToDate(agreement)), {paid: cash} = paymentsOf(entries, content.currency);
  // Tax deducted at source is paid too, to the government on the payee's behalf.
  const before = cash + entries.reduce((sum, e) => e.kind === 'tds_credit' && e.payload && !isForeign(e.payload, content.currency) ? sum + fromMinor((e.payload as {amount_minor: number}).amount_minor, content.currency) : sum, 0);
  const paid = roundMajor(before + (Number.isFinite(adding) && adding > 0 ? adding : 0), content.currency);
  if (!(paid > 0) || !(t.total > 0)) return null;
  const done = deliveriesOf(entries).filter(d => d.state !== 'objected'), whole = done.some(d => !d.milestone_id), handedOver = done.length > 0;
  // The steps share out what was signed; changes agreed later are billed on their own (M9).
  const steps = schedule(content, totals(content).total);
  let asked: number | null = null;
  if (whole || (content.due && content.due <= today && !steps.length)) asked = t.total;
  else if (steps.length) {
    // The first step without a date is what starts the work; the ones after it wait for their part.
    const due = steps.filter((m, i) => m.due ? m.due <= today : i === 0 || done.some(d => d.milestone_id === m.id));
    asked = due.length === steps.length ? t.total : Math.min(t.total, roundMajor(due.reduce((sum, m) => sum + m.amount, 0), content.currency));
  } else if (t.deposit_pct > 0) asked = totals(content).deposit;
  const ahead = asked === null ? 0 : Math.max(0, roundMajor(paid - asked, content.currency));
  if (asked !== null && ahead === 0) return null;
  if (asked === null && handedOver && paid <= t.total) return null;
  return {paid, total: t.total, asked, ahead, handedOver};
}
