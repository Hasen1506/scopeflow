'use client';
import type {Agreement, LedgerEntry} from '@/lib/ledger';
import {paidAhead} from '@/lib/paid-ahead';
import {formatMoney, type Scope} from '@/lib/scope';
import {usePayerWords} from './payer-words';

/** Before the next payment: what you will have paid, beside what you both agreed to have paid by now. In both looks. */
export function PaidAhead({content, agreement, entries, today, adding = 0}: {content: Scope; agreement: Agreement; entries: LedgerEntry[]; today: string; adding?: number}) {
  const {p, fill} = usePayerWords(), a = paidAhead(content, agreement, entries, today, adding);
  if (!a || (!adding && a.asked === null && a.paid >= a.total)) return null;
  const m = (n: number) => formatMoney(n, content.currency);
  return (
    <p className="muted-box" role="note" data-testid="paid-ahead"><span>
      <strong>{fill(adding > 0 ? p.youWill : p.youHave, {paid: m(a.paid), total: m(a.total)})}</strong>{' '}
      {a.asked === null ? p.noDates : <>{fill(p.asksNow, {amount: m(a.asked)})} {fill(p.aheadBy, {amount: m(a.ahead)})}</>}{' '}
      {!a.handedOver && <>{p.nothingDone} </>}{p.yourCall}
    </span></p>
  );
}
