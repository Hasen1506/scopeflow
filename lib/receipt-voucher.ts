import type {GstBreakdown, Minor} from './contracts';
import {PdfDocument, textWidth, UNPRINTABLE_NOTE_PROJECT, wrap, type Font} from './pdf';
import {formatMoney} from './currency';
import {formatDay} from './time';
import {rupeesInWords, stateName} from './gst';
import {fromMinorOf, invoiceNumberProblem, taxPlacement, toMinorOf, type InvoiceInput} from './invoice';
import {gstFromInclusive} from './invoice-gst';

// WS-03 (H11): a Receipt Voucher for an advance (deposit) received before the supply is invoiced
// (CGST Rules, rule 50; CGST Act s.31(3)(d)). Tax is charged on the advance at the agreed rate, the
// voucher has its own series (RV-0001 …), and the final tax invoice adjusts it ("Less: advance
// received vide RV-0001"). A seller without a GSTIN gets a plain payment receipt instead (no tax).
// Immutable once issued, like an invoice. Needs CA review: receipt vouchers for advances on services.

export type ReceiptVoucherContent = {
  kind: 'receipt_voucher' | 'payment_receipt';
  number: string; issued: string; received: string;
  seller: {name: string; address: string; tax_id: string; state: string};
  client: {name: string; email: string; gstin: string; address: string};
  project: {id: string; title: string; version: number};
  currency: string;
  /** The advance received, minor units, tax included. */
  amount: Minor;
  breakdown: GstBreakdown | null;
  place_of_supply: string | null;
  sac: string;
  payment: {ledger_seq: number; method: string; reference: string};
  total_in_words: string;
};

export const voucherNumber = (seq: number) => 'RV-' + String(seq).padStart(4, '0');
export const receiptNumber = (seq: number) => 'PR-' + String(seq).padStart(4, '0');

/** The voucher for an advance of `amount` (major units, tax included). Pure. */
export function receiptVoucherContent(input: {
  seq: number; issued: string; received: string; amount: number; currency: string;
  seller: InvoiceInput['seller'] & {state: string}; client: {name: string; email: string};
  project: ReceiptVoucherContent['project']; tax_label: string; tax_pct: number; gst?: InvoiceInput['gst'];
  payment: ReceiptVoucherContent['payment'];
}): ReceiptVoucherContent {
  const amount = toMinorOf(input.amount, input.currency);
  const placement = taxPlacement({gst: input.gst, currency: input.currency, tax_label: input.tax_label, tax_pct: input.tax_pct});
  const registered = !!input.seller.tax_id && placement.gstInvoice;
  const number = registered ? voucherNumber(input.seq) : receiptNumber(input.seq);
  const problem = invoiceNumberProblem(number);
  if (problem) throw new Error(problem);
  return {
    kind: registered ? 'receipt_voucher' : 'payment_receipt', number, issued: input.issued, received: input.received,
    seller: {name: input.seller.name, address: input.seller.address, tax_id: input.seller.tax_id, state: input.seller.state},
    client: {name: input.client.name, email: input.client.email, gstin: input.gst?.client_gstin ?? '', address: input.gst?.client_address ?? ''},
    project: input.project, currency: input.currency, amount,
    breakdown: registered ? gstFromInclusive(amount, input.tax_pct, placement.kind) : null,
    place_of_supply: registered ? placement.pos?.code ?? null : null, sac: input.gst?.sac ?? '',
    payment: input.payment, total_in_words: input.currency === 'INR' ? rupeesInWords(input.amount) : '',
  };
}

/**
 * LEFT-2: the refund voucher for an advance given back when no supply was made and no tax invoice issued
 * (CGST Act s.31(3)(e); rule 51 lists what it says). It names the receipt voucher and takes its tax back at the
 * same rate and heads. Wording needs a CA's look, like the receipt voucher's.
 */
export type RefundVoucherContent = Omit<ReceiptVoucherContent, 'kind' | 'received' | 'payment' | 'breakdown'> & {
  kind: 'refund_voucher'; breakdown: GstBreakdown;
  receipt_voucher: {number: string; issued: string; amount: Minor};
  refund: {ledger_seq: number; date: string; method: string; reference: string};
};
export const refundVoucherNumber = (seq: number) => 'RF-' + String(seq).padStart(4, '0');
/** The refund voucher for `amount` (minor units, tax included) of `voucher`. Pure. */
export function refundVoucherContent({seq, issued, voucher: v, amount, refund, prior}: {seq: number; issued: string; voucher: ReceiptVoucherContent; amount: Minor; refund: RefundVoucherContent['refund']; prior?: readonly GstBreakdown[]}): RefundVoucherContent {
  const number = refundVoucherNumber(seq), problem = invoiceNumberProblem(number), b = v.breakdown;
  if (problem) throw new Error(problem);
  if (!b || v.kind !== 'receipt_voucher') throw new Error('Only a receipt voucher has a refund voucher.');
  const rate = b.heads.reduce((s, h) => s + h.rate, 0), names = b.heads.map(h => h.name);
  const kind = names.includes('CGST') ? 'intra' : names.includes('IGST') ? 'inter' : v.place_of_supply === '96' ? 'export' : 'single';
  const priorTotal = (prior ?? []).reduce((s, p) => s + p.total, 0);
  let breakdown: GstBreakdown;
  if (amount === v.amount && !prior?.length) {
    breakdown = b;
  } else if (prior?.length && priorTotal + amount === v.amount) {
    // Final partial refund takes the exact remaining taxable, tax heads, and round-off so partial vouchers sum to RV.
    const taxable = Math.max(0, b.taxable - prior.reduce((s, p) => s + p.taxable, 0));
    const heads = b.heads.map(h => ({...h, amount: Math.max(0, h.amount - prior.reduce((s, p) => s + (p.heads.find(x => x.name === h.name)?.amount ?? 0), 0))}));
    const round_off = amount - taxable - heads.reduce((s, h) => s + h.amount, 0);
    breakdown = {taxable, heads, round_off, total: amount};
  } else {
    breakdown = gstFromInclusive(amount, rate, kind);
  }
  return {
    kind: 'refund_voucher', number, issued, seller: v.seller, client: v.client, project: v.project, currency: v.currency, amount,
    // The whole advance takes back exactly what its voucher charged; a part is worked out the same way.
    breakdown, place_of_supply: v.place_of_supply, sac: v.sac,
    receipt_voucher: {number: v.number, issued: v.issued, amount: v.amount}, refund,
    total_in_words: v.currency === 'INR' ? rupeesInWords(fromMinorOf(amount, v.currency)) : '',
  };
}

const MARGIN = 48;
export function renderReceiptVoucherPdf(c: ReceiptVoucherContent | RefundVoucherContent): Uint8Array {
  const back = c.kind === 'refund_voucher', tax = c.kind !== 'payment_receipt';
  const doc = new PdfDocument({info: {Title: `${back ? 'Refund voucher' : tax ? 'Receipt voucher' : 'Payment receipt'} ${c.number}`, Producer: 'ContractLock'}});
  const W = doc.width - MARGIN * 2, mm = (v: number) => formatMoney(fromMinorOf(v, c.currency), c.currency);
  doc.addPage();
  let y = doc.height - MARGIN;
  const lines = (text: string, {size = 9.5, font = 'regular' as Font, gray = 0, x = MARGIN, width = W} = {}) => { const all = text ? wrap(text, width, size, font) : []; for (const l of all) { doc.text(x, y - size, l, {size, font, gray, width}); y -= size + 3; } };
  const row = (k: string, v: string, font: Font = 'regular') => { doc.text(MARGIN + W - 260, y - 10, k, {size: 10, font, gray: font === 'bold' ? 0 : 0.3}); doc.text(MARGIN + W - textWidth(v, 10, font), y - 10, v, {size: 10, font}); y -= 15; };
  doc.text(MARGIN, 28, `${c.number} · ${c.project.title.slice(0, 60)} · prepared with ContractLock`, {size: 7, gray: 0.45});
  const title = back ? 'REFUND VOUCHER' : tax ? 'RECEIPT VOUCHER' : 'PAYMENT RECEIPT';
  doc.text(MARGIN + W - textWidth(title, 18, 'bold'), y - 18, title, {size: 18, font: 'bold'});
  lines(c.seller.name || 'Seller name not set', {size: 14, font: 'bold', width: W / 2});
  lines(c.seller.address, {size: 9, gray: 0.3, width: W / 2});
  if (c.seller.tax_id) lines(`${tax ? 'GSTIN' : 'Tax ID'}: ${c.seller.tax_id}`, {size: 9, gray: 0.3});
  if (tax && c.seller.state) lines(`State: ${stateName(c.seller.state)} (${c.seller.state})`, {size: 9, gray: 0.3});
  y -= 8;
  for (const [k, v] of [['Number', c.number], ['Issued', formatDay(c.issued)], ...(back ? [['Refunded on', formatDay(c.refund.date)], ['Receipt voucher', `${c.receipt_voucher.number} of ${formatDay(c.receipt_voucher.issued)}`]] : [['Advance received on', formatDay(c.received)]])]) { lines(`${k}: ${v}`, {size: 9.5}); }
  y -= 8;
  doc.text(MARGIN, y - 8, back ? 'REFUNDED TO' : 'RECEIVED FROM', {size: 8, font: 'bold', gray: 0.35}); y -= 14;
  lines(c.client.name, {size: 10.5, font: 'bold'});
  if (c.client.address) lines(c.client.address, {size: 9, gray: 0.3});
  if (c.client.gstin) lines(`GSTIN: ${c.client.gstin}`, {size: 9, gray: 0.3});
  if (c.place_of_supply) lines(`Place of supply: ${stateName(c.place_of_supply)}${c.place_of_supply === '96' ? '' : ` (${c.place_of_supply})`} · Reverse charge: No`, {size: 9, gray: 0.3});
  y -= 12;
  const paid = back ? c.refund : c.payment;
  lines(`${back ? `Refund of ${c.amount < c.receipt_voucher.amount ? `part of the ${mm(c.receipt_voucher.amount)}` : 'the'} advance` : 'Advance'} for ${c.project.title} (approved scope, version ${c.project.version})${c.sac ? ` · SAC ${c.sac}` : ''}. ${back ? 'Refund' : 'Payment'}: ${paid.method}${paid.reference ? `, ref. ${paid.reference}` : ''} (record entry ${paid.ledger_seq}).`, {size: 9.5});
  y -= 6;
  const b = c.breakdown;
  if (b) {
    row(back ? 'Taxable value refunded' : 'Taxable value of the advance', mm(b.taxable));
    for (const h of b.heads) row(`${h.name} (${Math.round(h.rate * 1000) / 1000}%)`, mm(h.amount));
    if (b.round_off) row('Round off', (b.round_off > 0 ? '+' : '-') + mm(Math.abs(b.round_off)));
  }
  row(back ? 'Amount refunded' : 'Amount received', mm(c.amount), 'bold');
  if (c.total_in_words) lines(`Amount in words: ${c.total_in_words}`, {size: 8.5, gray: 0.3});
  y -= 10;
  lines(back ? 'Refund voucher under section 31(3)(e) of the CGST Act, 2017 and rule 51 of the CGST Rules, 2017: the advance above was given back, and no tax invoice was issued for it.'
    : tax
    ? 'Receipt voucher under rule 50 of the CGST Rules, 2017 for an advance received before the supply. The tax invoice for the supply will adjust this advance and charge tax only on the remainder.'
    : 'Payment receipt for an advance. The seller is not registered for GST, so no tax is charged on this receipt. This is not a tax invoice.', {size: 8.5, gray: 0.35});
  if (doc.unprintable) lines(UNPRINTABLE_NOTE_PROJECT, {size: 8, gray: 0.35});
  if (tax) { y -= 18; lines(`For ${c.seller.name}`, {x: MARGIN + W / 2, width: W / 2}); y -= 22; lines('Authorised signatory', {x: MARGIN + W / 2, width: W / 2, size: 8.5, gray: 0.4}); }
  return doc.toBytes();
}
