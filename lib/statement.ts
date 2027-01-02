import {PdfDocument, hasUnprintable, textWidth, UNPRINTABLE_NOTE, wrap, type Font} from './pdf';
import {drawPdfBrand, type PdfBrand} from './brand';
import {paymentAnswers, paymentsOf, type Agreement, type LedgerEntry, type PaymentLine, feeToDate} from './ledger';
import {fxLine, schedule, totals, totalsToDate, type ScheduleLine, type TotalsToDate} from './money';
import {formatMoney, senderPays, type Scope} from './scope';
import {formatDay, stamp} from './time';
import {recordWarning} from './receipt';
import {gstFromExclusive, type HeadKind} from './invoice-gst';
import {isGstLabel} from './gst';
import {fromMinor, tidy, toMinor} from './minor';

// Statement of account for an approved project: what the agreement says is owed (the current
// fee after approved change orders, plus tax), every payment on the signed record (Razorpay
// deposits and payments the owner recorded) and the balance still due. Built only from the
// ledger, so the owner's and the client's copies always match. Deterministic like the receipt.

export type StatementModel = {
  project_id: string; version: number;
  title: string; client: string; currency: string;
  fee_base: number; fee: number; /** Retainers: months started so far. */ months?: number; earlier?: Agreement['earlier']; /** AGR-01: what was agreed at each tax rate, when there is more than one. */ taxes?: TotalsToDate['taxes']; tax_label: string; tax_pct: number; tax: number; total: number;
  deposit_pct: number; deposit: number;
  payment_terms: string | null; pending_change_orders: number;
  /** The person who sent the scope is the one paying (MON-14). */
  sender_pays?: boolean;
  /** Sender pays: what the person paid said about each recorded payment, by entry. */
  answers?: Record<number, string>;
  /** Payment milestones with what the payments received cover, oldest first. */
  schedule: (ScheduleLine & {covered: number; status: 'paid' | 'part' | 'open'})[];
  fx: string; bank: Agreement['bank'];
  lines: PaymentLine[]; paid: number; balance: number; overpaid: number;
  head: string | null; entries: number;
  /** LED-03: set when the ledger behind these figures was checked and does not fully verify. */
  warning?: string;
  time_zone: string; generated: string;
  /** WS-03: the tax heads (CGST + SGST, IGST or one head), the same head logic as the project's invoices (§9.3). */
  heads?: {name: string; rate: number; amount: number}[];
  /** MON-06: the paisa between separately rounded heads and the signed total, when there is one. */
  round_off?: number;
  /** WS-03 (M10): invoices and advance vouchers with what the one allocation says the payments cover. */
  billing?: StatementBilling;
};
export type StatementBilling = {
  invoices: {number: string; issued: string; total: number; covered: number; status: string; tds: number; tds_credited: number; cancelled_by: string[]; /** Only when it is not the agreement's. */ currency?: string}[];
  vouchers: {number: string; received: string; amount: number; covered: number; currency?: string}[];
  credits: {number: string; invoice: string; amount: number; currency?: string}[];
  tds_credited: number; unapplied: number;
};


/** The statement for the approved baseline `content` (version `version`) and its ledger entries. Pure. */
export function statementModel({project_id, version, content, agreement, entries, time_zone = 'UTC', generated, kind, billing, integrity}: {integrity?: {state: string; reason: string | null}; project_id: string; version: number; content: Scope; agreement: Agreement; entries: LedgerEntry[]; time_zone?: string; generated: string; kind?: HeadKind; billing?: StatementBilling}): StatementModel {
  const own = entries.filter(e => e.baseline_version === version);
  const agreedFee = feeToDate(agreement), t = totalsToDate(content, agreement), signed = totals(content);
  let heads: StatementModel['heads'], round_off = 0;
  const taxed = t.taxes ?? [{label: t.tax_label, pct: t.tax_pct, fee: agreedFee, tax: t.tax}];
  if (kind && taxed.some(x => x.pct > 0)) {
    // Per head, in minor units. The total stays the one the client signed (MON-06); heads that round
    // separately leave a round-off line, as on the last invoice.
    const cur = agreement.currency, b = taxed.map(x => ({label: x.label, ...gstFromExclusive(toMinor(x.fee, cur), x.pct, isGstLabel(x.label) ? kind : 'none')}));
    heads = b.flatMap(x => x.heads.map(h => ({name: h.name === 'GST' ? x.label : h.name, rate: h.rate, amount: fromMinor(h.amount, cur)})));
    round_off = tidy(t.total - b.reduce((s, x) => s + fromMinor(x.total, cur), 0));
  }
  // C4: money belongs to the project, not to one baseline. Payments and refunds recorded against an
  // earlier (superseded) baseline still count toward the current agreement, as in lib/money-ledger.ts.
  const {lines, paid} = paymentsOf(entries, content.currency);
  const extra: Partial<StatementModel> = {};
  if (senderPays(content)) { extra.sender_pays = true; extra.answers = Object.fromEntries(paymentAnswers(entries).filter(a => a.state !== 'open').map(a => [a.seq, `${a.state === 'arrived' ? 'confirmed as received' : 'not received'} by ${a.by} on ${formatDay(a.on)}`])); }
  if (heads) extra.heads = heads;
  if (round_off) extra.round_off = round_off;
  if (t.taxes) extra.taxes = t.taxes;
  if (billing) extra.billing = billing;
  if (integrity && integrity.state !== 'valid' && (entries.length || integrity.state !== 'unsigned')) extra.warning = recordWarning(integrity);
  return {...extra,
    project_id, version, title: content.title, client: content.client, currency: agreement.currency,
    fee_base: agreement.fee_base, fee: agreedFee, ...(agreement.months ? {months: agreement.months} : {}), ...(agreement.earlier ? {earlier: agreement.earlier} : {}), tax_label: t.tax_label, tax_pct: t.tax_pct, tax: t.tax, total: t.total,
    deposit_pct: signed.deposit_pct, deposit: signed.deposit,
    payment_terms: content.payment_terms ?? null, pending_change_orders: agreement.pending,
    schedule: coverSchedule(schedule(content, t.total), paid), fx: fxLine(content, t.total), bank: agreement.bank,
    lines, paid, balance: tidy(Math.max(0, t.total - paid)), overpaid: tidy(Math.max(0, paid - t.total)),
    head: own.at(-1)?.hash ?? null, entries: own.length,
    time_zone, generated,
  };
}

/** Applies the money received to the milestones in order: the earliest are covered first. Pure. */
export function coverSchedule(lines: ScheduleLine[], paid: number): StatementModel['schedule'] {
  let left = tidy(paid);
  return lines.map(l => {
    const covered = tidy(Math.min(l.amount, Math.max(0, left)));
    left = tidy(left - covered);
    return {...l, covered, status: covered >= l.amount ? 'paid' : covered > 0 ? 'part' : 'open'};
  });
}

const MARGIN = 48;
export function renderStatementPdf(m: StatementModel, brand: PdfBrand | null = null): Uint8Array {
  const doc = new PdfDocument({info: {Title: `ContractLock statement: ${m.title} v${m.version}`, Producer: 'ContractLock'}});
  const W = doc.width - MARGIN * 2;
  const money = (v: number, currency = m.currency) => formatMoney(v, currency);
  let y = 0;
  const page = () => { doc.addPage(); y = doc.height - MARGIN; doc.text(MARGIN, 28, `ContractLock statement · ${m.title.slice(0, 60)} · version ${m.version} · ${m.project_id}`, {size: 7, gray: 0.45}); };
  const need = (h: number) => { if (y - h < 60) page(); };
  const para = (text: string, {size = 9.5, font = 'regular' as Font, gray = 0, gap = 3} = {}) => {
    for (const line of wrap(text, W, size, font)) { need(size + 3); doc.text(MARGIN, y - size, line, {size, font, gray, width: W}); y -= size + 3; }
    y -= gap;
  };
  const heading = (text: string) => { need(30); y -= 8; doc.text(MARGIN, y - 8, text.toUpperCase(), {size: 8, font: 'bold', gray: 0.35}); y -= 13; doc.line(MARGIN, y, MARGIN + W, y); y -= 7; };
  /** Label on the left, amount right-aligned. */
  const amount = (k: string, v: string, {font = 'regular' as Font, note = ''} = {}) => {
    const labels = wrap(k, W - 130, 10, font);
    need(labels.length * 13 + 14);
    labels.forEach((line, i) => doc.text(MARGIN, y - 10 - i * 13, line, {size: 10, font, gray: font === 'bold' ? 0 : 0.25}));
    // Amounts are digits and separators, which have the same advance in Helvetica and Helvetica-Bold.
    doc.text(MARGIN + W - textWidth(v, 10, font), y - 10, v, {size: 10, font});
    y -= labels.length * 13 + 1;
    if (note) { doc.text(MARGIN, y - 8, note, {size: 8, gray: 0.45}); y -= 12; }
  };

  page();
  const branded = drawPdfBrand(doc, brand, {margin: MARGIN, top: y});
  doc.text(MARGIN, y - 10, brand?.name ? `${brand.name.toUpperCase().slice(0, 50)} · STATEMENT OF ACCOUNT` : 'CONTRACTLOCK · STATEMENT OF ACCOUNT', {size: 9, font: 'bold', gray: 0.35});
  y -= Math.max(30, branded);
  para(m.title, {size: 18, font: 'bold', gap: 2});
  para(`Prepared for ${m.client} · Approved version ${m.version} · Issued ${stamp(m.generated, m.time_zone)}`, {size: 10, gray: 0.3, gap: 6});
  if (m.warning) para(m.warning, {size: 10.5, font: 'bold', gap: 8});

  heading('What is owed');
  amount(m.months ? 'Agreed fee so far' : 'Agreed fee', money(m.fee), {note: m.months ? `${[...m.earlier?.at.map(x => ({months: x.months, fee: fromMinor(x.fee_minor, m.currency)})) ?? [], {months: m.months, fee: m.fee_base}].map(x => `${x.months} month${x.months === 1 ? '' : 's'} at ${money(x.fee)}`).join(' and ')}${tidy(m.fee - m.fee_base * m.months - (m.earlier?.at ?? []).reduce((s, x) => s + fromMinor(x.fee_minor * x.months, m.currency), 0)) ? ', and approved change orders' : ''}.` : m.fee !== m.fee_base ? `Approved at ${money(m.fee_base)}; changed by approved change orders.` : ''});
  if (m.heads) for (const h of m.heads) amount(`${h.name} (${Math.round(h.rate * 1000) / 1000}%)`, money(h.amount));
  else for (const x of m.taxes ?? [{label: m.tax_label, pct: m.tax_pct, tax: m.tax}]) if (x.pct > 0) amount(`${x.label} (${x.pct}%)`, money(x.tax));
  if (m.round_off) amount('Round-off', money(m.round_off));
  amount(m.tax > 0 || m.tax_pct > 0 ? `Total with ${m.tax_pct > 0 ? m.tax_label : m.taxes?.find(x => x.pct > 0)?.label ?? m.tax_label}` : 'Total', money(m.total), {font: 'bold'});
  if (m.deposit_pct > 0) amount(`Deposit on signature (${m.deposit_pct}%)`, money(m.deposit), {note: m.paid >= m.deposit ? 'Covered by the payments below.' : 'Part of the total above, due on signature.'});
  if (m.fx) para(m.fx, {size: 8.5, gray: 0.4});
  if (m.pending_change_orders > 0) para(`${m.pending_change_orders} change order${m.pending_change_orders > 1 ? 's are' : ' is'} awaiting the client's approval and not included above.`, {size: 8.5, gray: 0.4});

  if (m.sender_pays) para(`Under this agreement the person who sent the scope pays ${m.client}.`, {size: 9.5, gray: 0.25});
  heading(m.sender_pays ? 'Payments made' : 'Payments received');
  if (!m.lines.length) para('No payments are on the record yet.', {size: 9.5, gray: 0.35});
  for (const l of m.lines) {
    const detail = [l.method, l.reference ? `ref. ${l.reference}` : '', l.source === 'owner' || l.source === 'refund' ? l.note : `Confirmed by ${l.method}`].filter(Boolean).join(' · ');
    amount(`${formatDay(l.received)} · ${detail}`, money(l.amount, l.currency), {note: `${l.currency ? `In ${l.currency}, so not counted in the total. ` : ''}Record entry ${l.seq}${l.source === 'owner' || (l.source === 'refund' && !l.provider_refund_id) ? ', recorded by the creator' : ''}${m.answers?.[l.seq] ? `, ${m.answers[l.seq]}` : ''}`});
  }
  y -= 2; doc.line(MARGIN, y, MARGIN + W, y); y -= 6;
  amount(m.sender_pays ? 'Total paid' : 'Total received', money(m.paid));
  amount(m.overpaid > 0 ? (m.sender_pays ? 'Paid above the total' : 'Received above the total') : 'Balance due', money(m.overpaid > 0 ? m.overpaid : m.balance), {font: 'bold', note: m.balance === 0 && m.overpaid === 0 ? 'Paid in full.' : ''});

  if (m.billing && (m.billing.invoices.length || m.billing.vouchers.length)) {
    heading('Invoices and advances');
    for (const v of m.billing.vouchers) amount(`${v.number} · advance received ${formatDay(v.received)}`, money(v.amount, v.currency), {note: v.covered >= v.amount ? 'Received.' : `${money(v.covered, v.currency)} of it on the record.`});
    for (const i of m.billing.invoices) {
      const note = i.cancelled_by.length ? `Cancelled by ${i.cancelled_by.join(', ')}.` : i.status === 'paid' ? 'Paid.' : i.status === 'paid_net_of_tds' ? `Paid net of TDS; TDS of ${money(i.tds, i.currency)} awaits its certificate.` : i.status === 'tds_credited' ? 'Paid; TDS certificate recorded.' : i.covered > 0 ? `${money(i.covered, i.currency)} received, ${money(tidy(i.total - i.covered - i.tds_credited), i.currency)} open.` : 'Open.';
      amount(`${i.number} · issued ${formatDay(i.issued)}`, money(i.total, i.currency), {note});
    }
    for (const c of m.billing.credits) amount(`${c.number} · credit note against ${c.invoice}`, '-' + money(c.amount, c.currency));
    if (m.billing.tds_credited > 0) amount('TDS credited (certificates recorded)', money(m.billing.tds_credited));
    if (m.billing.unapplied > 0) para(`${money(m.billing.unapplied)} received is not yet applied to an invoice.`, {size: 8.5, gray: 0.4});
  }
  if (m.schedule.length) {
    heading('Payment schedule');
    for (const l of m.schedule) amount(`${l.title} (${l.pct}%)${l.due ? ` · due ${formatDay(l.due)}` : ''}`, money(l.amount), {note: l.status === 'paid' ? 'Paid.' : l.status === 'part' ? `${money(l.covered)} received, ${money(tidy(l.amount - l.covered))} open.` : 'Open.'});
  }
  if (m.bank) {
    heading(m.bank.unit === 'hours' ? 'Revision hours' : 'Revision budget');
    const v = (n: number) => (m.bank!.unit === 'hours' ? `${n}h` : money(n));
    para(`${v(m.bank.used)} of ${v(m.bank.allowed)} used${m.bank.over ? `; ${v(m.bank.over)} over${m.bank.overage_value ? `, ${money(m.bank.overage_value)} billable at the agreed rate` : ''}` : `; ${v(m.bank.left)} left`}.`);
  }
  if (m.payment_terms) { heading('Payment terms'); para(m.payment_terms); }

  heading('About this statement');
  if (doc.unprintable || hasUnprintable(JSON.stringify([m.title, m.client, m.lines, m.payment_terms]))) para(UNPRINTABLE_NOTE, {size: 8, gray: 0.35});
  if (m.head) para(`Built from the ${m.warning ? '' : 'signed '}record of this project: ${m.entries} ${m.entries === 1 ? 'entry' : 'entries'}, latest entry fingerprint ${m.head}.`, {size: 8, gray: 0.35});
  para('Payments marked "recorded by the creator" were entered by the creator after the money arrived outside ContractLock; ContractLock did not handle that money. This statement is not a tax invoice.', {size: 8, gray: 0.35});
  return doc.toBytes();
}

