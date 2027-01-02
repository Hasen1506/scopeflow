import {createHash, randomUUID} from 'node:crypto';
import {maybeSignPdf} from './pades';
import {getConnection} from '@/db/connection.mjs';
import {deliveriesOf, earlierRetainer, paymentsOf, entryKindEnabled, type LedgerEntry, type PaymentLine} from './ledger';
import type {EarlierRetainer} from './retainer';
import {allocate, type Allocation, type InvoiceAlloc, type InvoiceAllocStatus} from './invoice-status';
import {sumMinor} from './minor';
import {coDisplay, fromMinorOf, invoiceGross, isAdvanceOf, toMinorOf, taxPlacement, type InvoiceContent, type Invoiceable} from './invoice';
import {gstFromExclusive, type HeadKind} from './invoice-gst';
import {agreementTotals} from './agreement-totals';
import {balanceOpen, moneyState} from './money-ledger';
import {schedule, totals} from './money';
import {gstinState} from './gst';
import {profileFromRow, type Profile, type ProfileRow} from './profile';
import {receiptVoucherContent, refundVoucherContent} from './receipt-voucher';
import {certificateDueFor, tdsAmount, tdsQuarter, type Tds} from './tds';
import {acceptanceDay, msmedApplies, msmedDueDates, msmedInterest, msmedWarnings, msmeProfileSchema, type InterestResult, type MsmeProfile, type RateBasis} from './msmed';
import {ensurePdfFonts} from './pdf-fonts';
import {zoneOrUtc} from './time';
import type {Scope} from './scope';

// WS-03 server side of invoicing: one read of every invoicing document of a project (invoices,
// credit notes, receipt vouchers, TDS credits, acceptance), the C2 cap (invoiceable), the single
// allocation (allocate) and the views built from them. Writes that must be ordered (a new invoice,
// credit note or receipt voucher) run in one transaction holding the project row lock
// (SELECT … FOR UPDATE), so two parallel requests can never both pass the cap.

// QA-01: load fonts and HarfBuzz when the first invoicing route module loads, not on the first PDF.
void ensurePdfFonts();

export type InvoiceView = {
  seq: number; number: string; version: number; amount: number; currency: string; issued: string; due: string; description: string; tax_invoice: boolean; milestone: string | null;
  covered: number;
  /** What the client still has to pay in cash (the TDS part they deduct is excluded). */
  open: number;
  /** MON-07: on the client's page, what the document itself still asks for when that is more than the agreement does. */
  billed_open?: number;
  status: InvoiceAllocStatus; overdue: boolean; days_overdue: number;
  // WS-03
  change_order: number | null; credited: number; cancelled_by: string[];
  tds: {amount: number; net_receivable: number; label: string; rate_pct: number; credited: number} | null;
  /** Still owed in all, the TDS part included until its certificate is recorded. */
  open_with_tds: number;
  advance_adjusted: string[];
};

/** Today's date in the project's time zone (YYYY-MM-DD). */
export const todayIn = (timezone: string | null) => new Intl.DateTimeFormat('en-CA', {timeZone: zoneOrUtc(timezone), year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date());

export {cancelled, computeInvoiceable, invoiceableParts, invoicedFor, unadjustedAdvances} from './invoice-cap';
export type {AcceptanceDoc, CreditDoc, Docs, InvoiceDoc, InvoiceRow, TdsCreditDoc, VoucherDoc} from './invoice-cap';
import {cancelled, computeInvoiceable, invoiceableParts, invoicedFor, type RatePart, type RefundDoc, type AcceptanceDoc, type CreditDoc, type Docs, type InvoiceDoc, type InvoiceRow, type VoucherDoc} from './invoice-cap';

// ---- SQL ----------------------------------------------------------------------------------------
type Row = Record<string, unknown>;
export type Sql = {unsafe(query: string, values?: unknown[]): Promise<Row[]>};
const conn = () => getConnection() as unknown as Sql & {begin<T>(fn: (tx: Sql) => Promise<T>): Promise<T>};
/** Runs `fn` in one transaction holding the project's row lock (C2, H11, H12: no two writers pass the cap at once). */
export function withProjectLock<T>(projectId: string, fn: (tx: Sql) => Promise<T>): Promise<T> {
  return conn().begin(async tx => {
    await tx.unsafe('SELECT id FROM scopeflow.projects WHERE id=$1 FOR UPDATE', [projectId]);
    return fn(tx);
  });
}
/** Serializes an owner's document series (CN, RV) inside a transaction. */
export const lockOwnerSeries = (tx: Sql, owner: string, series: string) => tx.unsafe('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`scopeflow:ws03:${series}:${owner}`]);
export const readSql = (): Sql => conn();

// ---- Loading ------------------------------------------------------------------------------------
export const loadDocs = async (sql: Sql, projectId: string): Promise<Docs> => (await loadDocsOf(sql, [projectId])).get(projectId)!;
/** The documents of several projects in one round of reads. */
export async function loadDocsOf(sql: Sql, projectIds: string[]): Promise<Map<string, Docs>> {
  const [inv, cn, rv, tds, acc, rf] = await Promise.all([
    sql.unsafe('SELECT project_id,id,seq,number,version,amount,currency,issued,content,tds_minor,gross_minor FROM scopeflow.invoices WHERE project_id = ANY($1) ORDER BY seq', [projectIds]),
    sql.unsafe('SELECT project_id,seq,number,invoice_seq,amount_minor,taxable_minor,issued,content FROM scopeflow.credit_notes WHERE project_id = ANY($1) ORDER BY seq', [projectIds]),
    sql.unsafe('SELECT project_id,seq,number,ledger_seq,amount_minor,taxable_minor,issued,content FROM scopeflow.receipt_vouchers WHERE project_id = ANY($1) ORDER BY seq', [projectIds]),
    sql.unsafe('SELECT project_id,invoice_seq,amount_minor,certificate_no,form,quarter,received FROM scopeflow.tds_credits WHERE project_id = ANY($1) ORDER BY created', [projectIds]),
    sql.unsafe('SELECT project_id,milestone_id,delivered_on,accepted_on,objection_on,objection_removed_on,evidence,created FROM scopeflow.delivery_acceptances WHERE project_id = ANY($1) ORDER BY created', [projectIds]),
    sql.unsafe('SELECT project_id,seq,number,refund_seq,voucher_seq,amount_minor,taxable_minor,issued,content FROM scopeflow.refund_vouchers WHERE project_id = ANY($1) ORDER BY seq', [projectIds]),
  ]);
  const byProject = (rows: Iterable<Record<string, unknown>>) => Map.groupBy(rows, r => String(r.project_id));
  const [invs, cns, rvs, tdss, accs, rfs] = [inv, cn, rv, tds, acc, rf].map(byProject);
  return new Map(projectIds.map(id => [id, docsFrom(invs.get(id) ?? [], cns.get(id) ?? [], rvs.get(id) ?? [], tdss.get(id) ?? [], accs.get(id) ?? [], rfs.get(id) ?? [])]));
}
type Raw = Record<string, unknown>[];
function docsFrom(inv: Raw, cn: Raw, rv: Raw, tds: Raw, acc: Raw, rf: Raw): Docs {
  const credits: CreditDoc[] = cn.map(r => ({seq: Number(r.seq), number: String(r.number), invoice_seq: Number(r.invoice_seq), amount: Number(r.amount_minor), taxable: Number(r.taxable_minor), issued: String(r.issued), content: JSON.parse(String(r.content))}));
  const invoices: InvoiceDoc[] = inv.map(r => {
    const row = r as unknown as InvoiceRow, content = JSON.parse(row.content) as InvoiceContent;
    const g = invoiceGross(content), mine = credits.filter(c => c.invoice_seq === row.seq);
    const total = content.breakdown?.total ?? toMinorOf(content.total, content.currency);
    return {row, content, total, gross: g.total, gross_taxable: g.taxable, credited: mine.reduce((s, c) => s + c.amount, 0), credited_taxable: mine.reduce((s, c) => s + c.taxable, 0), cancelled_by: mine.filter(c => c.content.full).map(c => c.number), legacy: !content.breakdown};
  });
  const refunds: RefundDoc[] = rf.map(r => ({seq: Number(r.seq), number: String(r.number), refund_seq: Number(r.refund_seq), voucher_seq: Number(r.voucher_seq), amount: Number(r.amount_minor), taxable: Number(r.taxable_minor), issued: String(r.issued), content: JSON.parse(String(r.content))}));
  return {
    invoices, credits, refunds,
    vouchers: rv.map(r => ({seq: Number(r.seq), number: String(r.number), ledger_seq: Number(r.ledger_seq), amount: Number(r.amount_minor), taxable: Number(r.taxable_minor), issued: String(r.issued), content: JSON.parse(String(r.content))})),
    tdsCredits: tds.map(r => ({invoice_seq: Number(r.invoice_seq), amount: Number(r.amount_minor), certificate_no: String(r.certificate_no), form: String(r.form), quarter: String(r.quarter), received: String(r.received)})),
    acceptances: acc.map(r => ({milestone_id: (r.milestone_id as string | null) ?? null, delivered_on: String(r.delivered_on), accepted_on: (r.accepted_on as string | null) ?? null, objection_on: (r.objection_on as string | null) ?? null, objection_removed_on: (r.objection_removed_on as string | null) ?? null, evidence: String(r.evidence ?? ''), created: String(r.created)})),
  };
}

// ---- Agreement and the cap (C2) -------------------------------------------------------------------
export type ProjectBilling = {client_gstin: string | null; client_state: string | null; client_address: string | null; /** MON-04; null or absent: the owner has not said. */ client_pays_foreign?: boolean | null};
export type AgreementMoney = {currency: string; fee: number; rate: number; label: string; kind: HeadKind; total: number; taxable: number; /** GST place of supply, when the tax is GST. */ place?: string; /** AGR-01: what is agreed at each tax rate, when there is more than one. */ parts?: RatePart[]; /** Why the tax may be placed wrongly (lib/gst.ts), for the owner. */ warnings?: string[]};
/** `scope`: the signed scope, whose client country places the supply when the billing details name no GSTIN (MON-04). */
export const gstContext = (profile: Profile, project: ProjectBilling, scope: Pick<Scope, 'client_country'> & Partial<Pick<Scope, 'currency'>> | null) => ({seller_state: profile.gst_state || gstinState(profile.tax_id), sac: profile.sac_code, lut_arn: profile.lut_arn, client_gstin: project.client_gstin ?? '', client_state: project.client_state ?? '', client_address: project.client_address ?? '', forex_confirmed: paysForeign(project, scope?.currency), ...(scope?.client_country ? {client_country: scope.client_country} : {})});
/** MON-04: whether the client's money counts as foreign exchange: what the owner said, else whether the agreement is in another currency than the rupee. */
export const paysForeign = (project: Pick<ProjectBilling, 'client_pays_foreign'>, currency: string | undefined) => project.client_pays_foreign ?? (!!currency && currency !== 'INR');

/**
 * The agreement in minor units. MON-06: the total is the one the client signed (tax on the whole fee);
 * where CGST and SGST round separately to a paisa more or less, the last invoice and the statement carry
 * the difference as a round-off, so the client never sees two totals.
 */
export function agreementMoney(content: Scope, entries: LedgerEntry[], version: number, profile: Profile, project: ProjectBilling, earlier?: EarlierRetainer): AgreementMoney {
  const t = agreementTotals(content, entries.filter(e => e.baseline_version === version), {earlier});
  const rate = content.tax_pct ?? 0, label = content.tax_label || 'Tax';
  const {kind, pos, gstInvoice} = taxPlacement({gst: gstContext(profile, project, content), currency: content.currency, tax_label: label, tax_pct: rate});
  return {currency: content.currency, fee: t.fee, rate, label, kind, total: t.total, taxable: t.fee, ...(gstInvoice && pos ? {place: pos.code} : {}), ...(t.parts ? {parts: t.parts.map(p => ({rate: p.rate, label: p.label, total: p.total, taxable: p.fee}))} : {}),
    // The export note is about the LUT: a seller whose LUT is on a zero-rated invoice has nothing left to do.
    ...(gstInvoice && pos?.warnings.length && !(pos.zero_rated && profile.lut_arn) ? {warnings: pos.warnings} : {})};
}

/** What the project's ledger says was received or refunded, across every baseline (plan §6.4). */
export const moneyLines = (entries: LedgerEntry[]): PaymentLine[] => paymentsOf(entries).lines;

/**
 * MON-02/MON-03: the currency each money entry is in. An online payment or a confirmed claim says it itself,
 * a refund follows the payment it returns; a payment recorded by hand is in the currency its version was
 * invoiced in, else in `currency` (the agreement's).
 */
function moneyCurrencies(docs: Docs, entries: LedgerEntry[], currency: string): Map<number, string> {
  const invoiced = new Map(docs.invoices.map(i => [i.row.version, i.row.currency])), out = new Map<number, string>();
  for (const e of entries) {
    const p = e.payload as {currency?: unknown; refund_of?: unknown} | null;
    out.set(e.seq, typeof p?.currency === 'string' && p.currency ? p.currency : out.get(Number(p?.refund_of)) ?? invoiced.get(e.baseline_version) ?? currency);
  }
  return out;
}
/** The TDS still expected on an invoice: on the taxable value its credit notes leave (MON-08). */
const tdsExpected = (i: InvoiceDoc) => !i.content.tds ? 0 : i.credited > 0 && i.content.breakdown
  ? Math.min(i.content.tds.amount, tdsAmount(Math.max(0, i.content.breakdown.taxable - i.credited_taxable), i.content.tds.rate_pct, i.content.currency)) : i.content.tds.amount;

/**
 * M10: the one allocation, from the documents and the ledger. Minor units of two currencies never meet:
 * each currency's money covers that currency's documents, and the totals are those of `currency`. Pure.
 */
export function allocationOf(docs: Docs, entries: LedgerEntry[], currency: string, today: string): Allocation {
  const lines = moneyLines(entries), inCurrency = moneyCurrencies(docs, entries, currency);
  const one = (cur: string) => allocate({
    payments: lines.filter(l => inCurrency.get(l.seq) === cur).map(l => ({seq: l.seq, amount: toMinorOf(l.amount, cur), date: l.received, ...(l.refund_of ? {refund_of: l.refund_of} : {})})),
    invoices: docs.invoices.filter(i => i.row.currency === cur).map(i => ({seq: i.row.seq, issued: i.content.issued, due: i.content.due, total: i.total, credited: i.credited, tds: tdsExpected(i), ...(i.legacy ? {paid_before: toMinorOf(i.content.agreement.paid_before, i.content.currency)} : {})})),
    receiptVouchers: docs.vouchers.filter(v => v.content.currency === cur).map(v => ({seq: v.seq, payment_seq: v.ledger_seq, total: v.amount})),
    tdsCredits: docs.tdsCredits,
    today,
  });
  const main = one(currency), others = new Set([...docs.invoices.map(i => i.row.currency), ...docs.vouchers.map(v => v.content.currency)]);
  others.delete(currency);
  for (const cur of others) { const a = one(cur); main.invoices.push(...a.invoices); main.receipt_vouchers.push(...a.receipt_vouchers); }
  main.invoices.sort((a, b) => a.seq - b.seq); main.receipt_vouchers.sort((a, b) => a.seq - b.seq);
  return main;
}

/** The documents, with what was given back of each advance: an invoice must not deduct money the client has again. Pure. */
export function withRefunds(docs: Docs, alloc: Allocation): Docs {
  const covered = new Map(alloc.receipt_vouchers.map(r => [r.seq, r.covered]));
  return {...docs, vouchers: docs.vouchers.map(v => ({...v, refunded: Math.max(0, v.amount - (covered.get(v.seq) ?? v.amount))}))};
}

export function viewsOf(docs: Docs, alloc: Allocation): InvoiceView[] {
  const by = new Map<number, InvoiceAlloc>(alloc.invoices.map(a => [a.seq, a]));
  return docs.invoices.map(i => {
    const c = i.content, a = by.get(i.row.seq)!, M = (v: number) => fromMinorOf(v, c.currency);
    return {
      seq: i.row.seq, number: i.row.number, version: i.row.version, amount: i.row.amount, currency: i.row.currency, issued: c.issued, due: c.due, description: c.line.description, tax_invoice: !!c.gst, milestone: c.milestone?.id ?? null,
      covered: M(a.covered), open: M(a.net_open), status: a.status, overdue: a.overdue, days_overdue: a.days_overdue,
      change_order: c.change_order?.seq ?? null, credited: M(i.credited), cancelled_by: i.cancelled_by,
      // The document keeps its own figures; after a credit note the client deducts on what is left.
      tds: c.tds ? {amount: M(i.credited ? a.tds_expected : c.tds.amount), net_receivable: M(i.credited ? a.live - a.tds_expected : c.tds.net_receivable), label: c.tds.label, rate_pct: c.tds.rate_pct, credited: M(a.tds_credited)} : null,
      open_with_tds: M(a.open), advance_adjusted: (c.advance?.vouchers ?? []).map(v => v.number),
    };
  }).sort((a, b) => a.seq - b.seq);
}

/** Invoices of a project with what the payments on the record cover (pure; `rows` alone, for tests and legacy callers). */
export function invoiceViews(rows: InvoiceRow[], entries: LedgerEntry[], today: string): InvoiceView[] {
  if (!rows.length) return [];
  const docs: Docs = {invoices: rows.map(row => { const content = JSON.parse(row.content) as InvoiceContent, g = invoiceGross(content); return {row, content, total: content.breakdown?.total ?? toMinorOf(content.total, content.currency), gross: g.total, gross_taxable: g.taxable, credited: 0, credited_taxable: 0, cancelled_by: [], legacy: !content.breakdown}; }), vouchers: [], credits: [], tdsCredits: [], acceptances: []};
  return viewsOf(docs, allocationOf(docs, entries, rows[0].currency, today));
}

/**
 * MON-07: what the client is asked for never adds up to more than the agreement's open balance. When a
 * change order lowered the price after invoicing (or an older invoice was a paisa above the signed
 * total), the newest invoices ask for less until the credit note is issued; `billed_open` keeps what the
 * document itself still says.
 */
export function capToBalance(views: InvoiceView[], balance: number, currency: string): InvoiceView[] {
  let left = Math.max(0, balance);
  return views.map(v => {
    const open = toMinorOf(v.open, currency), ask = Math.min(open, left);
    left -= ask;
    return ask === open ? v : {...v, open: fromMinorOf(ask, currency), open_with_tds: fromMinorOf(Math.max(0, toMinorOf(v.open_with_tds, currency) - (open - ask)), currency), billed_open: v.open, ...(ask === 0 ? {overdue: false, days_overdue: 0, ...(v.covered > 0 ? {status: 'paid' as const} : {})} : {})};
  });
}

/**
 * The invoices a client can see through a review link: those of the approved version and of the versions
 * it replaced. An unpaid invoice does not vanish from the client's page because a new version was agreed.
 */
export async function clientInvoices(projectId: string, version: number, entries: LedgerEntry[], timezone: string | null, content: Scope) {
  const docs = await loadDocs(readSql(), projectId);
  if (!docs.invoices.length) return [];
  const currency = content.currency;
  // Invoices in another currency belong to an agreement this one replaced; they are not part of its balance.
  const views = viewsOf(docs, allocationOf(docs, entries, currency, todayIn(timezone))).filter(v => v.currency === currency);
  // AGR-01: the months under the retainers this version replaced are part of its balance.
  const approved = content.engagement === 'retainer' ? await readSql().unsafe("SELECT version,content FROM scopeflow.versions WHERE project_id=$1 AND status='approved' AND version<=$2", [projectId, version]) : [];
  const earlier = earlierRetainer(approved.map(v => ({version: Number(v.version), content: JSON.parse(String(v.content)) as Scope})), entries, version);
  const t = agreementTotals(content, entries.filter(e => e.baseline_version === version), {earlier});
  const balance = balanceOpen(moneyState(entries, {baseline_version: version, currency, total: t.total, deposit: t.deposit}), t.total);
  return capToBalance(views, balance, currency).filter(v => v.version <= version);
}

// ---- Profile and project ------------------------------------------------------------------------
export async function loadProfile(sql: Sql, owner: string): Promise<{profile: Profile; raw: Row | null}> {
  const [raw] = await sql.unsafe('SELECT * FROM scopeflow.business_profiles WHERE owner=$1', [owner]);
  return {profile: profileFromRow((raw ?? null) as ProfileRow | null), raw: raw ?? null};
}
/** Udyam details: WS-08's profile columns when present, else WS-03's msme_profiles row. */
export async function loadMsmeProfile(sql: Sql, owner: string, raw: Row | null = null): Promise<MsmeProfile | null> {
  if (raw && raw.udyam_number) {
    const p = msmeProfileSchema.safeParse({udyam_number: raw.udyam_number, registered_on: raw.udyam_registered_on ?? raw.udyam_date, category: raw.msme_category ?? raw.udyam_category});
    if (p.success) return p.data;
  }
  const [r] = await sql.unsafe('SELECT udyam_number,registered_on,category FROM scopeflow.msme_profiles WHERE owner=$1', [owner]);
  return r ? {udyam_number: String(r.udyam_number), registered_on: String(r.registered_on), category: r.category as MsmeProfile['category']} : null;
}
export type Terms = {tds: Tds | null; msmed_agreed_days: number | null; msmed_rate_basis: RateBasis};
export async function loadTerms(sql: Sql, projectId: string, content: Scope | null): Promise<Terms> {
  const [r] = await sql.unsafe('SELECT tds,msmed_agreed_days,msmed_rate_basis FROM scopeflow.invoice_terms WHERE project_id=$1', [projectId]);
  const tds = r?.tds ? JSON.parse(String(r.tds)) as Tds : (content?.tds as Tds | undefined) ?? null;
  return {tds, msmed_agreed_days: r?.msmed_agreed_days != null ? Number(r.msmed_agreed_days) : content?.msmed?.agreed_days ?? null, msmed_rate_basis: (r?.msmed_rate_basis as RateBasis) ?? 'on_due_date'};
}

// ---- M9: the frozen milestone schedule --------------------------------------------------------
export type FrozenMilestone = {id: string; title: string; pct: number; due: string; amount: number};
/**
 * The payment schedule of a baseline in minor units, frozen at its approval: shares of the baseline's
 * own total (approved change orders never move them; they are billed as their own lines). Written once
 * per (project, version) and read back thereafter.
 */
export async function frozenSchedule(sql: Sql, projectId: string, version: number, content: Scope): Promise<FrozenMilestone[]> {
  if (!content.milestones?.length) return [];
  const [hit] = await sql.unsafe('SELECT schedule FROM scopeflow.milestone_schedules WHERE project_id=$1 AND version=$2', [projectId, version]);
  if (hit) return JSON.parse(String(hit.schedule));
  const lines = schedule(content, totals(content).total).map(l => ({id: l.id, title: l.title, pct: l.pct, due: l.due, amount: toMinorOf(l.amount, content.currency)}));
  await sql.unsafe('INSERT INTO scopeflow.milestone_schedules (project_id,version,currency,schedule,created) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING', [projectId, version, content.currency, JSON.stringify(lines), new Date().toISOString()]);
  return lines;
}

// ---- H11: receipt vouchers for advances --------------------------------------------------------
export type VoucherContext = {owner: string; projectId: string; version: number; content: Scope; entries: LedgerEntry[]; profile: Profile; project: ProjectBilling & {client_email: string | null; timezone?: string | null}; agreement: AgreementMoney};
/**
 * Issues a receipt voucher (or plain payment receipt) for every advance on the record that has none:
 * an online deposit, a payment recorded as a deposit/advance, or money received before the project's
 * first invoice. Projects with invoices issued before WS-03 keep the old rule and get none. Must run
 * inside withProjectLock. Returns the vouchers issued.
 */
export async function ensureReceiptVouchers(tx: Sql, ctx: VoucherContext, only?: number): Promise<VoucherDoc[]> {
  if (!ctx.profile.business_name) return [];
  let docs = await loadDocs(tx, ctx.projectId);
  if (docs.invoices.some(i => i.legacy)) return [];
  const have = new Set(docs.vouchers.map(v => v.ledger_seq));
  const firstInvoice = docs.invoices.map(i => i.row.issued).sort()[0] ?? null;
  const issued: VoucherDoc[] = [];
  const inCurrency = moneyCurrencies(docs, ctx.entries, ctx.content.currency);
  for (const line of moneyLines(ctx.entries)) {
    // MON-02: money in another currency is not an advance toward this agreement.
    if (inCurrency.get(line.seq) !== ctx.content.currency) continue;
    if (line.amount <= 0 || have.has(line.seq) || (only !== undefined && line.seq !== only)) continue;
    if (only === undefined && !isAdvanceOf(line, firstInvoice)) continue;
    const parts = invoiceableParts(ctx.agreement, withRefunds(docs, allocationOf(docs, ctx.entries, ctx.content.currency, todayIn(ctx.project.timezone ?? null))));
    // AGR-01: with months agreed at another rate, an advance is for the oldest part still to invoice.
    const part = parts.find(p => p.cap.total > 0) ?? parts[parts.length - 1];
    const amount = Math.min(toMinorOf(line.amount, ctx.content.currency), part.cap.total);
    // Money beyond what is left to invoice is an excess (WS-04), not an advance.
    if (amount <= 0) continue;
    await lockOwnerSeries(tx, ctx.owner, 'rv');
    const [n] = await tx.unsafe('SELECT coalesce(max(seq),0)+1 AS seq FROM scopeflow.receipt_vouchers WHERE owner=$1', [ctx.owner]);
    const seq = Number(n.seq), today = todayIn(ctx.project.timezone ?? null); // the project's date (IST), not UTC
    const content = receiptVoucherContent({
      seq, issued: today, received: line.received, amount: fromMinorOf(amount, ctx.content.currency), currency: ctx.content.currency,
      seller: {name: ctx.profile.business_name, address: ctx.profile.business_address, tax_id: ctx.profile.tax_id, payment_details: ctx.profile.payment_details, state: ctx.profile.gst_state || gstinState(ctx.profile.tax_id)},
      client: {name: ctx.content.client, email: ctx.project.client_email ?? ''}, project: {id: ctx.projectId, title: ctx.content.title, version: ctx.version},
      tax_label: part.label, tax_pct: part.rate, gst: gstContext(ctx.profile, ctx.project, ctx.content),
      payment: {ledger_seq: line.seq, method: line.method, reference: line.reference},
    });
    await tx.unsafe('INSERT INTO scopeflow.receipt_vouchers (id,owner,project_id,seq,number,ledger_seq,amount_minor,taxable_minor,currency,issued,content) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT DO NOTHING',
      [randomUUID(), ctx.owner, ctx.projectId, seq, content.number, line.seq, amount, content.breakdown?.taxable ?? amount, ctx.content.currency, new Date().toISOString(), JSON.stringify(content)]);
    docs = await loadDocs(tx, ctx.projectId);
    const v = docs.vouchers.find(x => x.ledger_seq === line.seq);
    if (v) issued.push(v);
    have.add(line.seq);
  }
  return issued;
}

/**
 * LEFT-2: a refund voucher for every part of a receipt voucher that was given back before any invoice adjusted it
 * (CGST Act s.31(3)(e), rule 51), by the refund entry that gave it back. Plain payment receipts carry no tax, so a
 * refund of one needs none. Must run inside withProjectLock. Returns the number issued.
 */
export async function ensureRefundVouchers(tx: Sql, ctx: Pick<VoucherContext, 'owner' | 'projectId' | 'entries' | 'project'> & {currency: string}): Promise<number> {
  const loaded = await loadDocs(tx, ctx.projectId);
  if (!loaded.vouchers.some(v => v.content.kind === 'receipt_voucher')) return 0;
  const inCurrency = moneyCurrencies(loaded, ctx.entries, ctx.currency);
  const today = todayIn(ctx.project.timezone ?? null), due = refundsDue(withRefunds(loaded, allocationOf(loaded, ctx.entries, ctx.currency, today)), moneyLines(ctx.entries), inCurrency);
  const priorByVoucher = new Map<number, NonNullable<VoucherDoc['content']['breakdown']>[]>(
    loaded.vouchers.map(v => [v.seq, (loaded.refunds ?? []).filter(r => r.voucher_seq === v.seq).map(r => r.content.breakdown)]),
  );
  for (const d of due) {
    await lockOwnerSeries(tx, ctx.owner, 'rf');
    const [n] = await tx.unsafe('SELECT coalesce(max(seq),0)+1 AS seq FROM scopeflow.refund_vouchers WHERE owner=$1', [ctx.owner]);
    const prior = priorByVoucher.get(d.voucher.seq) ?? [];
    const seq = Number(n.seq), content = refundVoucherContent({seq, issued: today, voucher: d.voucher.content, amount: d.amount, refund: d.refund, prior});
    await tx.unsafe('INSERT INTO scopeflow.refund_vouchers (id,owner,project_id,seq,number,refund_seq,voucher_seq,amount_minor,taxable_minor,currency,issued,content) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT DO NOTHING',
      [randomUUID(), ctx.owner, ctx.projectId, seq, content.number, d.refund.ledger_seq, d.voucher.seq, d.amount, content.breakdown.taxable, content.currency, new Date().toISOString(), JSON.stringify(content)]);
    prior.push(content.breakdown);
    priorByVoucher.set(d.voucher.seq, prior);
  }
  return due.length;
}
/** What of each receipt voucher was given back and has no refund voucher yet, by refund entry. Pure. */
export function refundsDue(docs: Docs, lines: PaymentLine[], inCurrency?: ReadonlyMap<number, string>): {voucher: VoucherDoc; amount: number; refund: {ledger_seq: number; date: string; method: string; reference: string}}[] {
  const out: ReturnType<typeof refundsDue> = [], have = docs.refunds ?? [], backs = lines.filter(l => l.amount < 0);
  const spent = new Map<number, number>();
  for (const r of have) spent.set(r.refund_seq, (spent.get(r.refund_seq) ?? 0) + r.amount);
  for (const v of docs.vouchers) {
    if (v.content.kind !== 'receipt_voucher') continue;
    const cur = v.content.currency;
    let used = 0;
    for (const i of docs.invoices) if (!cancelled(i)) for (const a of i.content.advance?.vouchers ?? []) if (a.seq === v.seq) used += a.total;
    let left = Math.min(v.refunded ?? 0, v.amount - used) - have.filter(r => r.voucher_seq === v.seq).reduce((s, r) => s + r.amount, 0);
    // Filter refunds to the voucher's currency, and never steal a refund explicitly tied to another payment.
    const sameCur = backs.filter(l => !inCurrency || inCurrency.get(l.seq) === cur);
    const named = sameCur.filter(l => l.refund_of === v.ledger_seq);
    for (const l of [...named, ...sameCur.filter(l => !l.refund_of && l.seq > v.ledger_seq)]) {
      if (left <= 0) break;
      const amount = Math.min(left, toMinorOf(-l.amount, cur) - (spent.get(l.seq) ?? 0));
      if (amount <= 0) continue;
      out.push({voucher: v, amount, refund: {ledger_seq: l.seq, date: l.received, method: l.method.replace(/^Refund · /, ''), reference: l.reference}});
      spent.set(l.seq, (spent.get(l.seq) ?? 0) + amount); left -= amount;
    }
  }
  return out;
}

// ---- SF-07: MSMED ---------------------------------------------------------------------------------
export type MsmedSummary = {
  applies: boolean; profile: MsmeProfile | null; warnings: {code: string; message: string}[];
  acceptance: {day: string | null; basis: string; delivered_on: string | null; evidence: string} | null;
  pay_by: string | null; interest_from: string | null; agreed_days: number | null; rate_basis: RateBasis;
  /** `pay_by`: from the acceptance of the work this invoice is for (its milestone's own, when recorded). */
  invoices: {seq: number; number: string; principal: number; interest: number; pay_by: string; text: string}[];
  interest_total: number;
};
type MsmedInput = {profile: MsmeProfile | null; contract_date: string | null; timezone?: string | null; acceptances: AcceptanceDoc[]; terms: Terms; views: InvoiceView[]; currency: string; today: string};
/**
 * The acceptance that starts the clock for an invoice: its milestone's own latest record once that names a
 * day, else the latest one for the whole project. Work accepted for another milestone says nothing about it.
 * Without a milestone: the latest for the whole project, else the latest of all.
 */
export function acceptanceFor<A extends AcceptanceDoc>(acceptances: A[], milestone: string | null, today: string): A | null {
  const whole = acceptances.filter(a => !a.milestone_id).at(-1), own = milestone ? acceptances.filter(a => a.milestone_id === milestone).at(-1) : undefined;
  void today;
  if (own) return own;
  return whole ?? (milestone ? null : acceptances.at(-1) ?? null);
}
/**
 * AGR-03: the client's signed answers are the record; the dated copy the rules above read is written with them.
 * An answer whose copy failed in the past (before the two were one write) is read from its entry.
 */
export function withSignedAnswers(rows: AcceptanceDoc[], entries: LedgerEntry[]): AcceptanceDoc[] {
  const missing: AcceptanceDoc[] = [], deliveries = deliveriesOf(entries);
  for (const [n, e] of entries.entries()) {
    if (e.actor !== 'client' || !e.payload || (e.kind !== 'delivery_accepted' && e.kind !== 'delivery_objected')) continue;
    const p = e.payload as {delivery_seq?: number; signer?: string; accepted?: string; objected?: string}, d = deliveries.find(x => x.seq === p.delivery_seq);
    if (!d || rows.some(r => r.evidence.endsWith(` on the review link, entry ${e.seq}`))) continue;
    const before = deliveriesOf(entries.slice(0, n)).find(x => x.seq === d.seq), refused = before?.state === 'objected' ? before.on : null;
    missing.push({milestone_id: d.milestone_id ?? null, delivered_on: d.delivered, accepted_on: p.accepted ?? null, objection_on: p.objected ?? refused, objection_removed_on: p.accepted && refused ? p.accepted : null,
      evidence: `Answered by ${p.signer} on the review link, entry ${e.seq}`, created: e.created});
  }
  return missing.length ? [...rows, ...missing].sort((a, b) => a.created.localeCompare(b.created)) : rows;
}
/** The overdue invoices with the s.16 computation of each (minor units), for the summary and the worksheet of the pack. */
export function msmedInvoices(p: MsmedInput): {view: InvoiceView; acceptance: AcceptanceDoc; pay_by: string; interest_from: string; computation: InterestResult}[] {
  if (!msmedApplies(p.profile)) return [];
  return p.views.filter(v => v.open > 0 && v.status !== 'cancelled' && v.currency === p.currency).flatMap(view => {
    const acceptance = acceptanceFor(p.acceptances, view.milestone, p.today), day = acceptance && acceptanceDay(acceptance, p.today).day;
    if (!day) return [];
    const {pay_by, interest_from} = msmedDueDates(day, p.terms.msmed_agreed_days);
    if (p.today <= pay_by) return [];
    return [{view, acceptance, pay_by, interest_from, computation: msmedInterest({principal: toMinorOf(view.open, p.currency), interest_from, paid_on: p.today, rate_basis: p.terms.msmed_rate_basis})}];
  });
}
/** MSMED position of a project today: acceptance, due dates, warnings, and s.16 interest per overdue invoice. */
export function msmedSummary(p: MsmedInput): MsmedSummary {
  const latest = acceptanceFor(p.acceptances, null, p.today);
  const acc = latest ? acceptanceDay(latest, p.today) : null;
  const dates = acc?.day ? msmedDueDates(acc.day, p.terms.msmed_agreed_days) : null;
  const applies = msmedApplies(p.profile), overdue = msmedInvoices(p), covered = overdue.every(o => o.computation.covered);
  const out: MsmedSummary['invoices'] = overdue.map(({view: v, pay_by, computation: r}) => {
    const interest = fromMinorOf(r.interest, p.currency);
    return {seq: v.seq, number: v.number, principal: v.open, interest, pay_by, text: `Interest under MSMED s.16: ${new Intl.NumberFormat('en-IN', {style: 'currency', currency: p.currency}).format(interest)} (estimate — confirm with your CA)`};
  });
  return {
    applies, profile: p.profile, warnings: msmedWarnings({profile: p.profile, contract_date: p.contract_date, timezone: p.timezone, agreed_days: p.terms.msmed_agreed_days, covered}),
    acceptance: latest ? {day: acc?.day ?? null, basis: acc?.basis ?? 'pending', delivered_on: latest.delivered_on, evidence: latest.evidence} : null,
    pay_by: dates?.pay_by ?? null, interest_from: dates?.interest_from ?? null, agreed_days: p.terms.msmed_agreed_days, rate_basis: p.terms.msmed_rate_basis,
    invoices: out, interest_total: fromMinorOf(sumMinor(overdue.map(o => o.computation.interest)), p.currency),
  };
}

/** H19: invoices paid net of TDS whose certificate is past due (for the owner's quarterly reminder). */
export function tdsCertificatesPending(views: InvoiceView[], entries: LedgerEntry[], today: string, alloc?: Allocation) {
  const lines = moneyLines(entries).filter(l => l.amount > 0);
  // N4: "paid on" is the date of the payment that settled the invoice's cash part (from the allocation);
  // the last payment on or after the issue date is only the fallback for callers without an allocation.
  const settled = new Map((alloc?.invoices ?? []).filter(a => a.settled_by).map(a => [a.seq, a.settled_by!.date]));
  return views.filter(v => v.status === 'paid_net_of_tds').map(v => {
    const paidOn = settled.get(v.seq) ?? lines.filter(l => l.received >= v.issued).at(-1)?.received ?? v.issued;
    return {seq: v.seq, number: v.number, amount: v.tds ? v.tds.amount - v.tds.credited : 0, quarter: tdsQuarter(paidOn), certificate_due: certificateDueFor(paidOn), overdue: today > certificateDueFor(paidOn)};
  }).filter(x => x.amount > 0);
}

/** Mirrors a WS-03 fact to the signed ledger once WS-05 enables the kind (tds_credit, delivery_accepted). */
export function ledgerKindReady(kind: 'tds_credit' | 'delivery_accepted') { return entryKindEnabled(kind); }

// ---- The whole invoicing state of a project ------------------------------------------------------
type Ledger = {earlier?: EarlierRetainer; baseline: {id: string; version: number; decided?: string | null} | null; content: Scope | null; entries: LedgerEntry[]; agreement: {change_orders: {seq: number; title: string; fee_delta: number; status: string; [k: string]: unknown}[]} | null};
export type ProjectRow = ProjectBilling & {id: string; owner: string; client_email: string | null; timezone: string | null; archived?: string | null};
export type InvoicingState = {
  docs: Docs; alloc: Allocation; views: InvoiceView[]; agreement: AgreementMoney | null; cap: Invoiceable | null; /** AGR-01: the same by tax rate, oldest first; one part for most agreements. */ parts: ReturnType<typeof invoiceableParts>;
  schedule: (FrozenMilestone & {invoiced: number})[]; change_orders: {seq: number; title: string; fee_delta: number; display: string; total: number; invoiced: number; milestone_id: string | null}[];
  terms: Terms; profile: Profile; msme: MsmeProfile | null; today: string; currency: string;
};
/**
 * Loads and derives everything about a project's invoicing. With `issueVouchers`, it first issues any
 * receipt vouchers due (inside the project lock). `tx` reuses an open transaction.
 */
export async function invoicingState(project: ProjectRow, l: Ledger, {tx, issueVouchers = false}: {tx?: Sql; issueVouchers?: boolean} = {}): Promise<InvoicingState> {
  const run = async (sql: Sql) => {
    const {profile, raw} = await loadProfile(sql, project.owner);
    const content = l.baseline ? l.content : null;
    const agreement = content && l.baseline ? agreementMoney(content, l.entries, l.baseline.version, profile, project, l.earlier) : null;
    if (issueVouchers && content && agreement && l.baseline) await ensureReceiptVouchers(sql, {owner: project.owner, projectId: project.id, version: l.baseline.version, content, entries: l.entries, profile, project, agreement});
    if (issueVouchers && content) await ensureRefundVouchers(sql, {owner: project.owner, projectId: project.id, entries: l.entries, project, currency: content.currency});
    let docs = await loadDocs(sql, project.id);
    docs.acceptances = withSignedAnswers(docs.acceptances, l.entries);
    const currency = content?.currency ?? docs.invoices[0]?.row.currency ?? 'INR';
    const today = todayIn(project.timezone);
    const alloc = allocationOf(docs, l.entries, currency, today);
    docs = withRefunds(docs, alloc);
    const views = viewsOf(docs, alloc);
    const cap = agreement ? computeInvoiceable(agreement, docs) : null, parts = agreement ? invoiceableParts(agreement, docs) : [];
    const frozen = content && l.baseline ? await frozenSchedule(sql, project.id, l.baseline.version, content) : [];
    const version = l.baseline?.version;
    const schedule = frozen.map(m => ({...m, invoiced: invoicedFor(docs, (c, r) => r.version === version && c.milestone?.id === m.id)}));
    const change_orders = (l.agreement?.change_orders ?? []).filter(c => c.status === 'approved' && c.fee_delta !== 0 && agreement).map(c => {
      const rate = typeof c.tax_pct === 'number' ? c.tax_pct : agreement!.rate;
      const b = gstFromExclusive(toMinorOf(Math.abs(c.fee_delta), currency), rate, agreement!.kind);
      return {seq: c.seq, title: c.title, fee_delta: c.fee_delta, display: coDisplay(c.fee_delta, rate, agreement!.label, currency, agreement!.kind).text, total: c.fee_delta > 0 ? b.total : -b.total, invoiced: invoicedFor(docs, cc => cc.change_order?.seq === c.seq), milestone_id: typeof c.milestone_id === 'string' ? c.milestone_id : null};
    });
    const terms = await loadTerms(sql, project.id, content);
    const msme = await loadMsmeProfile(sql, project.owner, raw);
    return {docs, alloc, views, agreement, cap, parts, schedule, change_orders, terms, profile, msme, today, currency};
  };
  if (tx) return run(tx);
  if (issueVouchers) return withProjectLock(project.id, run);
  return run(readSql());
}

/** The C2 cap for a project, for WS-04 checkout and WS-10 MCP: what can still be invoiced, in minor units. */
export async function invoiceable(project: ProjectRow, l: Ledger): Promise<Invoiceable | null> {
  return (await invoicingState(project, l)).cap;
}

// ---- QA-01: PDF responses ------------------------------------------------------------------------
const pdfCache = new Map<string, {bytes: Uint8Array; at: number}>();
const PDF_TTL = 10 * 60_000, PDF_MAX = 64;
/** Stable cache key for a record: SHA-256 of its JSON. */
export const recordKey = (...parts: unknown[]) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
/**
 * A rendered (and, when configured, PAdES-signed) PDF for a record, cached by the record's hash for ten
 * minutes: repeated downloads skip layout, font embedding and signing. Issued documents never change,
 * so their key is their content; statements key on the ledger head and documents.
 */
export async function cachedPdf(key: string, render: () => Uint8Array | Promise<Uint8Array>): Promise<Uint8Array> {
  const hit = pdfCache.get(key);
  if (hit && Date.now() - hit.at < PDF_TTL) { pdfCache.delete(key); pdfCache.set(key, hit); return hit.bytes; }
  await ensurePdfFonts();
  const bytes = await maybeSignPdf(await render());
  pdfCache.set(key, {bytes, at: Date.now()});
  while (pdfCache.size > PDF_MAX) pdfCache.delete(pdfCache.keys().next().value!);
  return bytes;
}
/** Streams a PDF in 64 KB chunks (the client starts receiving before the whole body is copied). */
export function streamPdf(bytes: Uint8Array, filename: string) {
  let at = 0;
  const body = new ReadableStream<Uint8Array>({pull(c) { if (at >= bytes.length) { c.close(); return; } c.enqueue(bytes.subarray(at, at + 65536)); at += 65536; }});
  return new Response(body, {status: 200, headers: {
    'Content-Type': 'application/pdf', 'Content-Length': String(bytes.length),
    'Content-Disposition': `attachment; filename="${filename.replace(/[^A-Za-z0-9._-]/g, '-')}"`,
    'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
  }});
}
