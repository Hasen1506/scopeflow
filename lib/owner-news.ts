import {formatMoney} from './scope';
import {fromMinor} from './minor';

/**
 * What an email to the owner says, per event (pure). `head` completes a sentence with the project's
 * title; `detail` holds the facts; `ref` makes the email one per happening: two payments reported
 * in the same hour are two emails, the same one retried is one.
 */
export type OwnerNews = {head: (title: string) => string; detail: string[]; action: string; ref: string | null};
type Data = Record<string, unknown>;

const text = (v: unknown, max = 600) => typeof v === 'string' ? v.trim().slice(0, max) : typeof v === 'number' ? String(v) : '';
const amount = (d: Data) => typeof d.amount_minor === 'number' && typeof d.currency === 'string' ? formatMoney(fromMinor(d.amount_minor, d.currency), d.currency) : '';
const METHOD: Record<string, string> = {upi: 'UPI', bank_transfer: 'bank transfer', other: 'another way'};

export const CLIENT_ANSWERS = ['approved', 'changes_requested', 'co_approved', 'co_declined', 'delivery_accepted', 'delivery_objected', 'change_request', 'payment_arrived', 'payment_missing', 'kept_right', 'kept_wrong', 'point_asked', 'point_answered'] as const;
export type ClientAnswer = typeof CLIENT_ANSWERS[number];
const ANSWER: Record<ClientAnswer, {head: (t: string, what: string) => string; action: string}> = {
  approved: {head: t => `${t} was approved`, action: 'Open the project:'},
  changes_requested: {head: t => `Changes requested on ${t}`, action: 'Read the request and send a new version:'},
  co_approved: {head: (t, what) => `${what} on ${t} was approved`, action: 'Open the project:'},
  co_declined: {head: (t, what) => `${what} on ${t} was declined`, action: 'Open the project:'},
  delivery_accepted: {head: t => `A delivery on ${t} was accepted`, action: 'Open the project to invoice it:'},
  delivery_objected: {head: t => `Something is wrong with a delivery on ${t}`, action: 'Open the project to put it right:'},
  payment_arrived: {head: (t, what) => `${what} for ${t} arrived`, action: 'Open the project:'},
  payment_missing: {head: (t, what) => `${what} for ${t} has not arrived`, action: 'Check the transfer, then tell them its reference:'},
  kept_right: {head: (t, what) => `${what} on ${t} was confirmed`, action: 'Open the project:'},
  kept_wrong: {head: (t, what) => `${what} on ${t}: they say it is not right`, action: 'Read what they wrote:'},
  point_asked: {head: (t, what) => `A question about ${what} on ${t}`, action: 'Answer it on the project:'},
  point_answered: {head: (t, what) => `${what} on ${t} was answered`, action: 'Read the answer on the project:'},
  change_request: {head: t => `Your client asked for something more on ${t}`, action: 'See whether it is covered, then price it or say it is included:'},
};
const ALERT: Record<string, string> = {
  payment_unrecorded: 'The provider took the payment, but it could not be added to the record.',
  refund_unrecorded: 'The refund went through at the provider, but it could not be added to the record.',
  claim_unrecorded: 'You confirmed a payment, but it could not be added to the record.',
  excess_payment: 'The client paid more than was open.',
  short_payment: 'The client paid less than was asked for.',
  stale_order: 'A payment was started and never finished.',
};

export function ownerNews(event: 'client_answered' | 'payment_claim' | 'payment_alert', data: Data): OwnerNews {
  if (event === 'client_answered') {
    const kind = CLIENT_ANSWERS.find(k => k === data.answer) ?? 'approved', a = ANSWER[kind];
    const signer = text(data.signer, 120), comment = text(data.comment), what = text(data.what, 160) || 'A change order';
    return {head: t => a.head(t, what), action: a.action, ref: text(data.ref, 80) || null,
      detail: [signer && `Name given: ${signer}.`, comment && `They wrote: “${comment}”`].filter(Boolean) as string[]};
  }
  const money = amount(data);
  if (event === 'payment_claim') {
    const number = text(data.invoice_number, 40), purpose = data.purpose === 'invoice' ? (number ? `invoice ${number}` : 'an invoice') : ['deposit', 'balance'].includes(String(data.purpose)) ? `the ${data.purpose}` : 'the agreement';
    return {head: t => `Your client says they paid for ${t}`, action: 'Check your account, then confirm or reject it on the project:', ref: text(data.claim_id, 80) || null,
      detail: [`${money || 'A payment'} for ${purpose}, by ${METHOD[text(data.method)] ?? 'another way'}, reference ${text(data.utr, 40) || 'not given'}.`,
        'ContractLock can’t see your account, so nothing is marked paid until you confirm it.']};
  }
  return {head: t => `A payment for ${t} needs your attention`, action: 'Open the project to fix it:', ref: text(data.ref, 80) || null,
    detail: [ALERT[text(data.kind)] ?? '', money && `Amount: ${money}.`, text(data.note, 300)].filter(Boolean) as string[]};
}
