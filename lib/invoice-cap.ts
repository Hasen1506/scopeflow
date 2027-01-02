import type {AdvanceAdjusted, InvoiceContent, Invoiceable} from './invoice';
import type {ReceiptVoucherContent, RefundVoucherContent} from './receipt-voucher';
import type {CreditNoteContent} from './credit-note';
import type {Acceptance} from './msmed';
import {mulDiv} from './minor';

// WS-03 (C2, H11, H12): the pure part of the invoicing documents of a project: the loaded documents,
// which invoices are cancelled by credit notes, which advances are still to be adjusted, and the cap
// (invoiceable). No database or server imports, so the property suites and WS-04/WS-10 can use it.

export type InvoiceRow = {id: string; seq: number; number: string; version: number; amount: number; currency: string; issued: string; content: string; tds_minor?: number | null; gross_minor?: number | null};
export type InvoiceDoc = {row: InvoiceRow; content: InvoiceContent; total: number; gross: number; gross_taxable: number; credited: number; credited_taxable: number; cancelled_by: string[]; legacy: boolean};
export type VoucherDoc = {seq: number; number: string; ledger_seq: number; amount: number; taxable: number; issued: string; content: ReceiptVoucherContent; /** What of it was given back to the client since (minor units), as lib/invoice-status.ts allocates refunds. */ refunded?: number};
export type CreditDoc = {seq: number; number: string; invoice_seq: number; amount: number; taxable: number; issued: string; content: CreditNoteContent};
export type TdsCreditDoc = {invoice_seq: number; amount: number; certificate_no: string; form: string; quarter: string; received: string};
export type AcceptanceDoc = Acceptance & {milestone_id: string | null; evidence: string; created: string};
/** LEFT-2: the refund voucher of an advance given back; `amount` of receipt voucher `voucher_seq`, by refund entry `refund_seq`. */
export type RefundDoc = {seq: number; number: string; refund_seq: number; voucher_seq: number; amount: number; taxable: number; issued: string; content: RefundVoucherContent};
export type Docs = {/** Absent where the documents were not read from the database. */ refunds?: RefundDoc[]; invoices: InvoiceDoc[]; vouchers: VoucherDoc[]; credits: CreditDoc[]; tdsCredits: TdsCreditDoc[]; acceptances: AcceptanceDoc[]};

/** Receipt-voucher amounts still to be adjusted on an invoice (minor units), oldest first; only those in `currency` when given. */
export function unadjustedAdvances(docs: Docs, currency?: string): AdvanceAdjusted[] {
  const used = new Map<number, {taxable: number; total: number}>();
  for (const i of docs.invoices) if (!cancelled(i)) for (const v of i.content.advance?.vouchers ?? []) { const u = used.get(v.seq); used.set(v.seq, {taxable: (u?.taxable ?? 0) + v.taxable, total: (u?.total ?? 0) + v.total}); }
  const out: AdvanceAdjusted[] = [];
  for (const v of docs.vouchers) {
    if (currency && v.content.currency !== currency) continue;
    // What earlier invoices adjusted is gone, and so is money that was given back; only the rest is still an advance.
    const u = used.get(v.seq) ?? {taxable: 0, total: 0}, back = Math.min(v.refunded ?? 0, v.amount);
    const rvRefunds = (docs.refunds ?? []).filter(r => r.voucher_seq === v.seq);
    const rvBack = rvRefunds.reduce((s, r) => s + r.amount, 0);
    const back_taxable = rvRefunds.length && rvBack === back ? rvRefunds.reduce((s, r) => s + r.taxable, 0) : v.amount > 0 ? mulDiv(v.taxable, BigInt(back), BigInt(v.amount)) : 0;
    const total = v.amount - u.total - back, taxable = Math.min(total, Math.max(0, v.taxable - u.taxable - back_taxable));
    if (total <= 0) continue;
    out.push({seq: v.seq, number: v.number, issued: v.issued.slice(0, 10), taxable, tax: total - taxable, total});
  }
  return out;
}

/** A fully credited invoice: it stops counting toward the cap and releases the advances it adjusted. */
export const cancelled = (i: InvoiceDoc) => i.credited > 0 && i.total - i.credited <= 0;

/**
 * C2: agreement total less every live invoice across all baselines (gross: payable plus the advances
 * it adjusted). `total` is also net of advances not yet adjusted (what an ordinary invoice may still
 * cover); `gross_total` includes them (what the invoice that completes the agreement covers).
 * With `currency`, documents a replaced agreement issued in another currency count for nothing here. Pure.
 */
export function computeInvoiceable(agreement: {total: number; taxable: number; currency?: string}, docs: Docs, only?: {invoice: (i: InvoiceDoc) => boolean; voucher: (v: VoucherDoc) => boolean}): Invoiceable {
  let committed = 0, committed_taxable = 0;
  for (const i of docs.invoices) {
    if (cancelled(i) || (agreement.currency && i.row.currency !== agreement.currency) || (only && !only.invoice(i))) continue;
    committed += Math.max(0, i.total - i.credited) + (i.content.advance?.total ?? 0);
    committed_taxable += Math.max(0, i.gross_taxable - i.credited_taxable);
  }
  let advances = 0, advances_taxable = 0;
  for (const a of unadjustedAdvances(docs, agreement.currency)) { if (only && !only.voucher(docs.vouchers.find(v => v.seq === a.seq)!)) continue; advances += a.total; advances_taxable += a.taxable; }
  const gross_total = Math.max(0, agreement.total - committed), gross_taxable = Math.max(0, agreement.taxable - committed_taxable);
  return {agreement_total: agreement.total, agreement_taxable: agreement.taxable, committed: committed + advances, committed_taxable: committed_taxable + advances_taxable,
    total: Math.max(0, gross_total - advances), taxable: Math.max(0, gross_taxable - advances_taxable), gross_total, gross_taxable, advances, advances_taxable, over: Math.max(0, committed - agreement.total)};
}

export type RatePart = {rate: number; label: string; total: number; taxable: number};
/** Match a receipt voucher to its tax-rate part when an agreement spans multiple rates (AGR-01). */
export const voucherRateOf = (v: VoucherDoc, fallback: number) => v.content.breakdown?.heads.reduce((s, h) => s + h.rate, 0) ?? fallback;
/** Unadjusted advances belonging to `part` (all advances when there is only one rate). Pure. */
export function advancesForPart(docs: Docs, currency: string, part: RatePart, parts: readonly RatePart[]): AdvanceAdjusted[] {
  const all = unadjustedAdvances(docs, currency);
  if (parts.length < 2) return all;
  const last = parts[parts.length - 1], partAt = (rate: number | undefined) => parts.find(p => p.rate === rate) ?? last;
  return all.filter(a => { const v = docs.vouchers.find(x => x.seq === a.seq); return v ? partAt(voucherRateOf(v, last.rate)) === part : false; });
}
/**
 * AGR-01: what can still be invoiced at each tax rate the client agreed to, oldest first. An invoice has one rate,
 * so months agreed under an earlier version are invoiced at theirs. One part (the whole cap) for any other agreement.
 */
export function invoiceableParts(agreement: RatePart & {currency?: string; parts?: RatePart[]}, docs: Docs): (RatePart & {cap: Invoiceable})[] {
  const whole = computeInvoiceable(agreement, docs), parts = agreement.parts ?? [];
  if (parts.length < 2) return [{rate: agreement.rate, label: agreement.label, total: agreement.total, taxable: agreement.taxable, cap: whole}];
  const last = parts[parts.length - 1], partAt = (rate: number | undefined) => parts.find(p => p.rate === rate) ?? last;
  return parts.map(p => {
    const cap = computeInvoiceable({...p, currency: agreement.currency}, docs, {
      invoice: i => partAt(invoiceRate(i.content)) === p, voucher: v => partAt(voucherRateOf(v, last.rate)) === p,
    });
    // Invoicing beyond one part (issued before this rule) is never paid for twice: the whole agreement's cap still holds.
    for (const k of ['total', 'taxable', 'gross_total', 'gross_taxable'] as const) cap[k] = Math.min(cap[k], whole[k]);
    return {...p, cap};
  });
}
/** The tax rate an invoice was issued at. */
export const invoiceRate = (c: InvoiceContent) => c.gst?.rate ?? c.tax?.pct ?? 0;

/** Gross (cap-counting) amount of live invoices matching `pick`, minor units. */
export function invoicedFor(docs: Docs, pick: (c: InvoiceContent, row: InvoiceRow) => boolean) {
  return docs.invoices.filter(i => !cancelled(i) && pick(i.content, i.row)).reduce((s, i) => s + i.gross - i.credited, 0);
}
