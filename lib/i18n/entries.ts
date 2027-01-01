// The record's entries and a change's summary in the reader's language. English keeps the full sentences of
// lib/ledger.ts, which the PDFs, the dispute pack and the API also use; the other languages say the same facts
// in short lines. What people typed themselves (titles, notes, reasons) is never translated.
import {coSummary, describeEntry, type LedgerEntry} from '../ledger';
import {formatMoney, type Item} from '../scope';
import {fromMinor} from '../minor';
import {formatDay} from '../time';
import {signIn, type Translate} from './core';

const sign = (n: number) => (n > 0 ? '+' : '−') + Math.abs(n);
/** "Tax" is the word the app uses when the owner named none; a name the owner typed stays as typed. */
export const taxWord = (label: string, t: Translate) => label === 'Tax' ? t('doc.tax') : label;

export function sayChange(co: Parameters<typeof coSummary>[0], currency: string, items: Item[], t: Translate): string {
  if (t.lang === 'en') return coSummary(co, currency, items);
  return [
    ...co.add_items.map(i => t('change.add', {text: i.title + (i.qty > 1 || i.unit ? ` ×${i.qty}${i.unit ? ' ' + i.unit : ''}` : '')})),
    ...co.remove_item_ids.map(id => t('change.remove', {text: items.find(i => i.id === id)?.title ?? id})),
    co.fee_delta ? signIn(t('change.days'), co.fee_delta) + formatMoney(Math.abs(co.fee_delta), currency) : '',
    co.days_delta ? t('change.days', {n: sign(co.days_delta)}) : '', co.revisions_delta ? t('change.rounds', {n: sign(co.revisions_delta)}) : '', co.bank_delta ? t('change.bank', {n: sign(co.bank_delta)}) : '',
  ].filter(Boolean).join(' · ');
}

type Fields = Record<string, string | number | undefined>;
export function sayEntry(e: LedgerEntry, currency: string, items: Item[], inputs: {id: string; title: string}[], t: Translate): string {
  if (t.lang === 'en') return describeEntry(e, currency, items, inputs);
  if (!e.payload) return t('entry.other');
  const p = e.payload as unknown as Fields, day = (v: unknown) => typeof v === 'string' ? formatDay(v, t.lang) : '', s = (v: unknown) => String(v ?? '');
  const cash = (n: unknown, c = currency) => formatMoney(Number(n), c), minor = (n: unknown) => cash(fromMinor(Number(n) as Parameters<typeof fromMinor>[0], s(p.currency) || currency), s(p.currency) || currency);
  const plus = (line: string, note: unknown) => note ? `${line}: ${s(note)}` : line, ref = p.reference ? ` (${s(p.reference)})` : '';
  switch (e.kind) {
    case 'change_order': return t('entry.co', {seq: e.seq, text: `${s(p.title)} (${sayChange(e.payload as Parameters<typeof sayChange>[0], currency, items, t)})`});
    case 'change_request': return t('entry.asked', {name: s(p.name), text: s(p.text)});
    case 'payment_answer': return plus(t(p.answer === 'arrived' ? 'entry.arrived' : 'entry.notArrived', {name: s(p.signer), seq: s(p.payment_seq), date: day(p.on)}), p.note);
    case 'request_answer': return plus(t(p.answer === 'included' ? 'entry.included' : 'entry.notAgreed', {seq: s(p.request_seq)}), p.note);
    case 'settle': return plus(p.outcome === 'withdrawn' ? t('entry.coWithdrawn', {seq: s(p.ref_seq)}) : t(p.outcome === 'approved' ? 'entry.coApproved' : 'entry.coDeclined', {seq: s(p.ref_seq), name: s(p.signer)}), p.comment);
    case 'goodwill': return t('entry.goodwill', {text: s(p.title), amount: cash(p.value)});
    case 'revision_round': return plus(t('entry.round', {date: day(p.feedback_date)}), p.note);
    case 'payment': return t('entry.paid', {amount: cash(p.amount, s(p.currency) || currency), date: day(e.created.slice(0, 10))}) + ` (${s(p.payment_id)})`;
    case 'payment_received': return t('entry.paid', {amount: cash(p.amount), date: day(p.received)}) + ref;
    case 'payment_claim_confirmed': return t('entry.paid', {amount: minor(p.amount_minor), date: day(p.received)}) + ref;
    case 'refund': return plus(t('entry.refund', {amount: cash(p.amount), date: day(p.refunded)}) + ref, p.note);
    case 'client_input': return t('entry.input', {text: inputs.find(i => i.id === p.input_id)?.title ?? s(p.input_id), date: day(p.received)});
    case 'baseline_superseded': return t('entry.replaced', {to: s(p.to), from: s(p.from), amount: minor(p.paid_minor)});
    case 'tds_credit': return t('entry.tds', {amount: minor(p.amount_minor), date: day(p.credited)});
    case 'excess_payment': return t('entry.excess', {amount: minor(p.amount_minor)});
    case 'delivery_accepted': return p.deemed ? t('entry.deemed', {date: day(p.accepted)}) : e.actor === 'client' ? t('entry.accepted', {name: s(p.signer), date: day(p.accepted)}) : t('entry.acceptedByCreator', {date: day(p.accepted)});
    case 'delivery': return plus(t('entry.delivered', {date: day(p.delivered)}), p.note);
    case 'delivery_objected': return t('entry.objected', {name: s(p.signer), date: day(p.objected), text: s(p.reason)});
    case 'period_open': return t('entry.periodOpen', {period: s(p.period)});
    case 'usage': return plus(t('entry.used', {n: s(p.qty), text: items.find(i => i.id === p.item_id)?.title ?? s(p.item_id), period: s(p.period)}), p.note);
    case 'period_close': return t('entry.periodClosed', {period: s(p.period)});
    default: return t('entry.other');
  }
}
