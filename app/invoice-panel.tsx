'use client';
import {usePlace} from '@/app/use-place';
import Link from 'next/link';
import {useCallback, useEffect, useRef, useState} from 'react';
import {FilePlus2} from 'lucide-react';
import {toast} from './toast';
import {api, post, Skeleton, type ApiError} from './ui';
import {formatMoney} from '@/lib/scope';
import {tidy} from '@/lib/minor';
import {amountStep} from '@/lib/money';
import {useWork, type Work} from './use-work';
import {gstinState, stateCodes, stateName} from '@/lib/gst';
import {checkGstin} from '@/lib/gstin';
import TdsField, {type TdsValue} from './components/slots/tds-field';
import MsmedTerms from './components/slots/msmed-terms';
import {Dialog, DialogContent, DialogDescription, DialogTitle} from '@/components/ui/dialog';
import {focusFirstField, restoreFocus} from './a11y';
import {creditReasonProblem, CREDIT_REASON_MAX, describedBy} from '@/lib/a11y';

type Status = 'paid' | 'paid_net_of_tds' | 'tds_credited' | 'part' | 'open' | 'cancelled';
type InvoiceView = {seq: number; number: string; amount: number; currency: string; issued: string; due: string; description: string; tax_invoice: boolean; milestone: string | null; covered: number; open: number; status: Status; overdue: boolean; days_overdue: number; change_order: number | null; credited: number; cancelled_by: string[]; tds: {amount: number; net_receivable: number; label: string; rate_pct: number; credited: number} | null; open_with_tds: number; advance_adjusted: string[]};
type ScheduleView = {id: string; title: string; pct: number; due: string; amount: number; invoiced: number};
type CoView = {seq: number; title: string; fee_delta: number; display: string; total: number; invoiced: number};
type Voucher = {/** Only when it is not the agreement's. */ currency?: string; seq: number; number: string; kind: string; amount: number; received: string; adjusted: boolean};
type Credit = {/** Only when it is not the agreement's. */ currency?: string; seq: number; number: string; invoice_number: string; amount: number; full: boolean; reason: string};
type Billing = {client_gstin: string; client_state: string; client_address: string; client_pays_foreign: boolean | null};
type RefundVoucher = {seq: number; number: string; receipt_voucher: string; amount: number; currency?: string; refunded: string};
type Invoicing = {invoices: InvoiceView[]; schedule: ScheduleView[]; change_orders: CoView[]; net_days: number | null; invoiceable: {total: number; gross_total: number; advances: number; agreement_total: number; over: number; /** AGR-01: only when months were agreed at different tax rates, oldest first. */ by_rate?: {rate: number; label: string; total: number; gross_total: number}[]} | null; receipt_vouchers: Voucher[]; refund_vouchers?: RefundVoucher[]; credit_notes: Credit[]; tds: {terms: TdsValue}; msmed: {invoices: {seq: number; text: string}[]}; tax?: {warnings?: string[]; rate: number; label: string; kind?: string; place?: string} | null};

const statusText = (i: InvoiceView, w: Work['w']) => i.status === 'cancelled' ? w('Cancelled by {n}', {n: i.cancelled_by.join(', ')}) : i.status === 'paid' ? w('Paid') : i.status === 'paid_net_of_tds' ? w('Paid net of TDS (certificate pending)') : i.status === 'tds_credited' ? w('Paid (TDS credited)') : i.overdue ? w(i.days_overdue === 1 ? 'Overdue {n} day' : 'Overdue {n} days', {n: i.days_overdue}) : i.status === 'part' ? w('{amount} open', {amount: formatMoney(i.open, i.currency)}) : w('Open');

/** Numbered invoices for the approved agreement: each is frozen when issued and downloads as a PDF. */
export function InvoicePanel({projectId, currency, balance, archived}: {projectId: string; currency: string; balance: number; archived: boolean}) {
  const {w, say, day} = useWork();
  const [data, setData] = useState<Invoicing | null>(null);
  const [open, setOpen] = useState(false);
  const [milestone, setMilestone] = useState('');
  const [co, setCo] = useState('');
  const [amount, setAmount] = useState('');
  const [includesTax, setIncludesTax] = useState(false);
  const [tds, setTds] = useState<TdsValue>(null);
  const [description, setDescription] = useState('');
  const [dueDays, setDueDays] = useState('15');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needsProfile, setNeedsProfile] = useState(false);
  const [requestId, setRequestId] = useState(''); // made when the form opens, so a retried submit is not issued twice
  const [billing, setBilling] = useState<Billing | null>(null);
  const [billingOpen, setBillingOpen] = useState(false);
  const [billingError, setBillingError] = useState('');
  const [loadError, setLoadError] = useState('');
  const load = useCallback(() => Promise.all([
    // UX-C21: a failed load is an error with a retry, never an empty list (which reads as "no invoices yet").
    api(`/api/scopes/${projectId}/invoices`).then((d: Invoicing) => { setData(d); setLoadError(''); }, (e: Error) => setLoadError(e.message || 'Request failed.')),
    api(`/api/scopes/${projectId}`).then(d => setBilling({client_gstin: d.project.client_gstin ?? '', client_state: d.project.client_state ?? '', client_address: d.project.client_address ?? '', client_pays_foreign: d.project.client_pays_foreign ?? null}), () => {}),
  ]), [projectId]);
  // `balance` moves when a payment, a refund or an agreed change lands: what is left to invoice moves with it.
  useEffect(() => { void load(); }, [load, balance]);
  const invoices = data?.invoices ?? null, plan = data?.schedule ?? [], cos = data?.change_orders ?? [];
  // AGR-01: an invoice has one tax rate, so months agreed at another rate are invoiced first, on their own. A milestone or a change order is at the current rate.
  const byRate = data?.invoiceable?.by_rate ?? [], rates = byRate.filter(r => r.gross_total > 0), rate = milestone || co ? byRate.at(-1) : rates[0], currentGross = byRate.at(-1)?.gross_total;
  // C2: what is still uninvoiced on the agreement (falls back to the balance before the API answers).
  const rateName = (r: {rate: number; label: string}) => r.rate > 0 ? `${r.rate}% ${r.label}` : w('no tax');
  const allLeft = data?.invoiceable ? data.invoiceable.total : balance, left = rate ? rate.total : allLeft;
  const leftGross = rate ? rate.gross_total : data?.invoiceable ? data.invoiceable.gross_total : balance;
  // A paisa per invoice is rounding, not a lower price.
  const over = data?.invoiceable && data.invoiceable.over > Number(amountStep(currency)) * (data.invoices.length + 1) ? data.invoiceable.over : 0;
  const overTarget = over > 0 ? [...(data?.invoices ?? [])].reverse().find(i => i.status !== 'cancelled' && i.amount - i.credited > 0) ?? null : null;
  const overPart = overTarget ? Math.min(over, tidy(overTarget.amount - overTarget.credited)) : 0;
  // U7: the browser stops an amount above what is left to invoice before it reaches the server.
  const overCap = leftGross > 0 && tidy(Number(amount) - leftGross) > 0;
  const openOf = (m: {amount?: number; total?: number; invoiced: number}) => Math.max(0, tidy((m.amount ?? m.total ?? 0) - m.invoiced));
  function pick(id: string) {
    setMilestone(id); setCo('');
    const m = plan.find(x => x.id === id);
    if (m) { setAmount(String(Math.min(openOf(m), currentGross ?? leftGross))); setIncludesTax(true); } else { setAmount(''); setIncludesTax(false); }
  }
  function pickCo(seq: string) {
    setCo(seq); setMilestone('');
    const c = cos.find(x => String(x.seq) === seq);
    if (c) { setAmount(String(Math.min(openOf(c), currentGross ?? leftGross))); setIncludesTax(true); } else { setAmount(''); setIncludesTax(false); }
  }
  function start() {
    const next = plan.find(m => openOf(m) > 0);
    setMilestone(next?.id ?? ''); setCo(''); setAmount(next ? String(Math.min(openOf(next), leftGross)) : ''); setIncludesTax(!!next);
    setTds(data?.tds.terms ?? null); setDescription(''); setDueDays(String(data?.net_days ?? 15)); setError(''); setNeedsProfile(false); setRequestId(crypto.randomUUID()); opener.current = document.activeElement as HTMLElement | null; setOpen(true);
  }
  async function issue(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setNeedsProfile(false);
    try {
      const r = await api(`/api/scopes/${projectId}/invoices`, post({amount: tidy(Number(amount)), includes_tax: includesTax, description, due_days: Number(dueDays) || 0, request_id: requestId, tds: tds && tds.rate_pct > 0 ? {section_2025: tds.section_2025, rate_pct: tds.rate_pct} : null, ...(milestone ? {milestone_id: milestone} : {}), ...(co ? {change_order_seq: Number(co)} : {})}));
      toast.success(w('Invoice {n} issued.', {n: r.invoice.number})); closeForm(); await load();
    } catch (err) { const x = err as ApiError; setNeedsProfile(x.code === 'profile_required'); setError(x.message); }
    finally { setBusy(false); }
  }
  // UX-C41: the credit-note reason is asked in an in-app dialog (required, 3–300 characters), not window.prompt,
  // so an empty reason and a cancel are no longer the same thing and the reason can be checked before it is printed.
  const [crediting, setCrediting] = useState<InvoiceView | null>(null), [creditPart, setCreditPart] = useState<number | null>(null);
  async function cancelInvoice(i: InvoiceView, reason: string) {
    setBusy(true);
    try { const r = await api(`/api/scopes/${projectId}/credit-notes`, post({invoice_seq: i.seq, reason: reason.trim(), request_id: crypto.randomUUID(), ...(creditPart !== null ? {amount: creditPart} : {})})); toast.success(w('Credit note {n} issued.', {n: r.credit_note.number})); setCrediting(null); await load(); return null; }
    catch (err) { return (err as Error).message; } finally { setBusy(false); }
  }
  // UX-C46: the invoice form takes focus when it opens and gives it back to "Create invoice" when it closes.
  const formRef = useRef<HTMLFormElement>(null), opener = useRef<HTMLElement | null>(null), headRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) focusFirstField(formRef.current); }, [open]);
  function closeForm() { setOpen(false); restoreFocus(opener.current, headRef.current?.querySelector('button')); }
  async function saveBilling(e: React.FormEvent) {
    e.preventDefault(); if (!billing) return; setBusy(true); setBillingError('');
    try {
      const r = await api(`/api/scopes/${projectId}`, {...post(billing), method: 'PATCH'});
      setBilling({client_gstin: r.project.client_gstin, client_state: r.project.client_state, client_address: r.project.client_address, client_pays_foreign: r.project.client_pays_foreign ?? null}); void load(); setBillingOpen(false); toast.success(w('Client billing details saved. They are printed on new invoices.'));
    } catch (err) { setBillingError((err as Error).message); } finally { setBusy(false); }
  }
  const place = usePlace(), india = place.india || currency === 'INR', indiaBilling = india || !!billing?.client_gstin || !!billing?.client_state;
  const pos = billing ? (gstinState(billing.client_gstin) || billing.client_state) : '';
  // MON-04: the question of how the client pays matters only for a client outside India.
  const abroad = pos === '96' || (!pos && data?.tax?.place === '96');
  // X5: the scope's own tax name (GST, VAT…), never a hard-coded GST.
  const taxName = data?.tax?.label?.trim() || w('tax');
  // X4: the client GSTIN is checked here the same way onboarding checks the owner's.
  const clientGstin = billing?.client_gstin.trim() ? checkGstin(billing.client_gstin.trim()) : null;
  const gstinBad = !!clientGstin && !clientGstin.ok;
  const interest = new Map((data?.msmed.invoices ?? []).map(x => [x.seq, x.text]));
  return (
    <div className="section-gap">
      <div className="small-title" ref={headRef}><h4 className="h-sub">{w('Invoices')}</h4>{data && !open && !archived && leftGross > 0 && <button className="secondary" onClick={start}><FilePlus2 size={15} />{w('Create invoice')}</button>}</div>
      {loadError
        ? <p className="error" role="alert">{w('Couldn’t load invoices ({why}).', {why: loadError})} <button type="button" className="help-link" onClick={() => void load()}>{w('Retry')}</button></p>
        : !data && <Skeleton lines={2} label={w('Loading invoices…')} />}
      {data?.invoiceable && <p className="fine" data-testid="invoiceable">{allLeft > 0 ? w('Up to {amount} still to invoice', {amount: formatMoney(allLeft, currency)}) : w('Everything agreed is invoiced')}{data.invoiceable.advances > 0 ? w(', plus {amount} received as an advance that the final invoice adjusts', {amount: formatMoney(data.invoiceable.advances, currency)}) : ''} {w('(agreed total {amount}).', {amount: formatMoney(data.invoiceable.agreement_total, currency)})}</p>}
      {/* MON-07: a change order lowered the price after invoicing. The client is only asked for the agreed amount; the credit note puts the papers right. */}
      {data?.invoiceable && over > 0 && overTarget && <div className="muted-box" role="note" data-testid="over-invoiced"><p>{w('Your invoices ask for {amount} more than the agreed total of {total}. Your client is only asked for the agreed amount.', {amount: formatMoney(over, currency), total: formatMoney(data.invoiceable.agreement_total, currency)})}{!archived && ' ' + w('Issue a credit note so the invoice says the same.')}</p>{!archived && <button type="button" className="secondary" onClick={() => { setCreditPart(overPart); setCrediting(overTarget); }}>{w('Credit {amount} on {n}', {amount: formatMoney(overPart, currency), n: overTarget.number})}</button>}</div>}
      {plan.length > 0 && <ul className="receipt-list payment-list" aria-label={w('Payment schedule')}>{plan.map(m => <li key={m.id}><span><strong>{m.title}</strong> · {m.pct}% · {formatMoney(m.amount, currency)}{m.due ? ` · ${w('due {date}', {date: day(m.due)})}` : ''}</span><span className="fine">{m.invoiced >= m.amount - 0.005 ? w('Invoiced') : m.invoiced > 0 ? w('{amount} invoiced', {amount: formatMoney(m.invoiced, currency)}) : w('Not invoiced')}</span></li>)}</ul>}
      {cos.length > 0 && <ul className="receipt-list payment-list" aria-label={w('Approved change orders')}>{cos.map(c => <li key={c.seq}><span><strong>CO {c.title}</strong> · <span data-testid="co-display">{c.display}</span></span><span className="fine">{c.invoiced >= c.total - 0.005 ? w('Invoiced') : c.invoiced > 0 ? w('{amount} invoiced', {amount: formatMoney(c.invoiced, currency)}) : w('Not invoiced')}</span></li>)}</ul>}
      {open && (
        <form ref={formRef} className="ledger-form" aria-label={w('Create invoice')} onSubmit={issue}>
          {plan.length > 0 && <label>{w('Milestone')}<select value={milestone} onChange={e => pick(e.target.value)}><option value="">{w('No milestone (any amount)')}</option>{plan.map(m => <option key={m.id} value={m.id} disabled={openOf(m) <= 0}>{m.title} · {w('{amount} to invoice', {amount: formatMoney(openOf(m), currency)})}</option>)}</select></label>}
          {cos.length > 0 && <label>{w('Change order')}<select value={co} onChange={e => pickCo(e.target.value)}><option value="">{w('None')}</option>{cos.map(c => <option key={c.seq} value={c.seq} disabled={openOf(c) <= 0}>{c.title} · {w('{amount} to invoice', {amount: formatMoney(openOf(c), currency)})}</option>)}</select></label>}
          <div className="two-col"><label>{includesTax ? w('Amount, including tax ({cur})', {cur: currency}) : w('Amount before tax, the taxable value ({cur})', {cur: currency})}<input type="number" min={amountStep(currency)} max={leftGross > 0 ? leftGross : undefined} step={amountStep(currency)} inputMode="decimal" required value={amount} aria-invalid={overCap || undefined} aria-describedby={overCap ? 'invoice-amount-err' : undefined} onChange={e => setAmount(e.target.value)} />{overCap ? <span id="invoice-amount-err" className="error-text">{w('At most {amount} is left to invoice on this agreement.', {amount: formatMoney(leftGross, currency)})}</span> : <span className="fine block">{w('Up to {amount} with tax still to invoice.', {amount: formatMoney(left, currency)})}</span>}</label><label>{w('Due in (days)')}<input type="number" min={0} max={120} step={1} required value={dueDays} onChange={e => setDueDays(e.target.value)} />{data?.net_days != null && <span className="fine block">{w('Net {n} from the payment terms.', {n: data.net_days})}</span>}</label></div>
          {rate && !milestone && !co && rates.length > 1 && <p className="muted-box" role="note" data-testid="rate-first">{w('The earlier months were agreed with {a}. An invoice has one tax rate, so they are invoiced first, on their own; the rest follows with {b}.', {a: rateName(rate), b: rates.slice(1).map(rateName).join(', ')})}</p>}
          {rate?.rate !== 0 && <label className="consent"><input type="checkbox" checked={includesTax} onChange={e => setIncludesTax(e.target.checked)} /> {w('The amount includes {tax}', {tax: rate?.label || taxName})}</label>}
          <label>{w('Description')} <span className="quiet">· {w('optional')}</span><input maxLength={200} placeholder={milestone ? w('Milestone payment for the approved scope') : w('Balance for the approved scope')} value={description} onChange={e => setDescription(e.target.value)} /></label>
          {(india || !!tds) && <TdsField value={tds} onChange={setTds} label={w('TDS on this invoice')} />}
          <p className="consequence">{w('Invoices are numbered in order and cannot be edited or deleted once issued; cancel one with a credit note.')} {pos ? w('Your business details from Settings are printed as the seller; place of supply {state}.', {state: say(stateName(pos))}) : w('Your business details from Settings are printed as the seller.')}</p>
          {data?.tax?.warnings?.map(x => <p key={x} className="muted-box" role="note">{say(x)}</p>)}
          {error && <p className="error" role="alert">{error}{needsProfile && <> <Link className="help-link" href="/account#h-business">{w('Add business details')}</Link></>}</p>}
          <div className="actions"><button type="submit" className="primary" disabled={busy || overCap}>{busy ? w('Issuing…') : w('Issue invoice')}</button><button type="button" className="secondary" disabled={busy} onClick={closeForm}>{w('Cancel')}</button></div>
        </form>
      )}
      {invoices && invoices.length > 0
        ? <ul className="receipt-list payment-list">{invoices.map(i => <li key={i.seq}><span><strong>{i.number}</strong>{i.tax_invoice ? ` (${w('tax invoice')})` : ''} · {formatMoney(i.amount, i.currency)} · {w('issued {a}, due {b}', {a: day(i.issued), b: day(i.due)})} · <span className={i.overdue ? 'warn-text' : i.status === 'paid' || i.status === 'tds_credited' ? 'ok-text' : ''}>{statusText(i, w)}</span>{i.tds && <span className="fine block" data-testid="tds-line">{w('TDS expected {amount} ({law}); net receivable {net}', {amount: formatMoney(i.tds.amount, i.currency), law: i.tds.label, net: formatMoney(i.tds.net_receivable, i.currency)})}</span>}{i.advance_adjusted.length > 0 && <span className="fine block">{w('Adjusts advance {n}', {n: i.advance_adjusted.join(', ')})}</span>}{interest.get(i.seq) && <span className="fine block warn-text" data-testid="msmed-interest">{interest.get(i.seq)}</span>}</span><span className="pay-actions">{!archived && i.status !== 'cancelled' && <button className="help-link" onClick={() => { setCreditPart(null); setCrediting(i); }}>{w('Credit note')}<span className="sr-only"> {i.number}</span></button>}<a className="help-link" href={`/api/scopes/${projectId}/invoices/${i.seq}`} download>PDF<span className="sr-only"> {i.number}</span></a></span></li>)}</ul>
        : invoices && !open && <p className="fine">{leftGross > 0 ? w('Create a numbered invoice for what is left to invoice, or part of it. Record the payment above when the money arrives.') : w('Everything agreed has been invoiced.')}</p>}
      {data && data.receipt_vouchers.length > 0 && <ul className="receipt-list payment-list" aria-label={w('Receipt vouchers')}>{data.receipt_vouchers.map(v => <li key={v.seq}><span><strong>{v.number}</strong> · {w(v.kind === 'receipt_voucher' ? 'receipt voucher for an advance of {amount} received {date}' : 'payment receipt for an advance of {amount} received {date}', {amount: formatMoney(v.amount, v.currency ?? currency), date: day(v.received)})}{v.adjusted ? ' · ' + w('adjusted') : ''}</span><a className="help-link" href={`/api/scopes/${projectId}/invoices/receipt-vouchers/${v.seq}`} download>PDF<span className="sr-only"> {v.number}</span></a></li>)}</ul>}
      {!!data?.refund_vouchers?.length && <ul className="receipt-list payment-list" aria-label={w('Refund vouchers')}>{data.refund_vouchers.map(r => <li key={r.seq}><span><strong>{r.number}</strong> · {w('refund voucher for {amount} of {n}, given back {date}', {amount: formatMoney(r.amount, r.currency ?? currency), n: r.receipt_voucher, date: day(r.refunded)})}</span><a className="help-link" href={`/api/scopes/${projectId}/invoices/refund-vouchers/${r.seq}`} download>PDF<span className="sr-only"> {r.number}</span></a></li>)}</ul>}
      {data && data.credit_notes.length > 0 && <ul className="receipt-list payment-list" aria-label={w('Credit notes')}>{data.credit_notes.map(c => <li key={c.seq}><span><strong>{c.number}</strong> · {w('against {n}', {n: c.invoice_number})} · {formatMoney(c.amount, c.currency ?? currency)}{c.full ? ` (${w('full')})` : ''} · {c.reason}</span><a className="help-link" href={`/api/scopes/${projectId}/credit-notes/${c.seq}`} download>PDF<span className="sr-only"> {c.number}</span></a></li>)}</ul>}
      {india && <MsmedTerms projectId={projectId} disabled={archived} onChanged={() => void load()} />}
      {billing && (
        <details className="disclosure" open={billingOpen || undefined} onToggle={e => setBillingOpen((e.target as HTMLDetailsElement).open)}>
          <summary>{w('Client billing details')} <span className="quiet">· {billing.client_gstin || (billing.client_state ? say(stateName(billing.client_state)) : india ? w('for tax invoices, optional') : w('optional'))}</span></summary>
          <form className="ledger-form" aria-label={w('Client billing details')} onSubmit={saveBilling}>
            {indiaBilling && <div className="two-col">
              <label>{w('Client GSTIN')} <span className="quiet">· {w('if registered')}</span><input maxLength={15} autoComplete="off" value={billing.client_gstin} aria-invalid={gstinBad || undefined} aria-describedby="client-gstin-hint" onChange={e => setBilling({...billing, client_gstin: e.target.value.toUpperCase().trim()})} /><span id="client-gstin-hint" className={gstinBad ? 'error-text' : 'fine block'}>{clientGstin ? (clientGstin.ok ? w('Valid · registered in state {n}', {n: clientGstin.state}) : say(clientGstin.message)) : w('Leave empty if the client is not GST-registered.')}</span></label>
              <label>{w('Client state')}<select value={billing.client_state} onChange={e => setBilling({...billing, client_state: e.target.value})}><option value="">{gstinState(billing.client_gstin) ? w('From the GSTIN ({state})', {state: say(stateName(gstinState(billing.client_gstin)))}) : w('Not set')}</option>{stateCodes.map(c => <option key={c} value={c}>{c === '96' ? say(stateName(c)) : `${c} · ${say(stateName(c))}`}</option>)}</select></label>
            </div>}
            {abroad && <label className="consent"><input type="checkbox" checked={billing.client_pays_foreign ?? currency !== 'INR'} onChange={e => setBilling({...billing, client_pays_foreign: e.target.checked})} /> {w('Paid in foreign currency, or in rupees as the RBI allows. Without this it is not an export, and IGST applies.')}</label>}
            <label>{w('Billing address')}{!indiaBilling && <span className="quiet"> · {w('with their tax number, if the invoice needs one')}</span>}<textarea rows={2} maxLength={500} value={billing.client_address} onChange={e => setBilling({...billing, client_address: e.target.value})} /></label>
            <p className="fine">{w('Printed on new invoices.')}{indiaBilling && ' ' + w('The place of supply is the client’s GSTIN state, else the state above; with neither, the client is billed from your own state, whatever the currency. For a client outside India, choose “Outside India (export)”.')}</p>
            {billingError && <p className="error" role="alert">{billingError}</p>}
            <div className="actions"><button type="submit" className="secondary" disabled={busy || gstinBad}>{w('Save billing details')}</button></div>
          </form>
        </details>
      )}
      <CreditNoteDialog invoice={crediting} part={creditPart} busy={busy} onCancel={() => { if (!busy) setCrediting(null); }} onIssue={cancelInvoice} />
    </div>
  );
}

/** UX-C41: why the invoice is being cancelled, printed on the credit note. Required, with the consequence spelled out. */
function CreditNoteDialog({invoice, part, busy, onCancel, onIssue}: {invoice: InvoiceView | null; /** An amount below the invoice's: a partial credit, the invoice stays. */ part: number | null; busy: boolean; onCancel: () => void; onIssue: (i: InvoiceView, reason: string) => Promise<string | null>}) {
  const {w, say} = useWork();
  const [shown, setShown] = useState<InvoiceView | null>(invoice);
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState('');
  const [wasOpen, setWasOpen] = useState(!!invoice);
  // A new invoice, or reopening the same one (N7), opens a fresh form; the last one stays rendered while the dialog animates closed.
  if (!!invoice !== wasOpen) setWasOpen(!!invoice);
  if (invoice && (invoice !== shown || !wasOpen)) { setShown(invoice); setReason(''); setTouched(false); setError(''); }
  const i = invoice ?? shown;
  const problem = creditReasonProblem(reason), partial = !!i && part !== null && part < tidy(i.amount - i.credited);
  const showProblem = touched && problem;
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setTouched(true);
    if (!i || problem) return;
    const failed = await onIssue(i, reason);
    setError(failed ?? '');
  }
  return (
    <Dialog open={!!invoice} onOpenChange={o => { if (!o && !busy) onCancel(); }}>
      {/* N7: while the credit note is being issued, Esc and outside clicks do not close the dialog. */}
      <DialogContent onEscapeKeyDown={e => { if (busy) e.preventDefault(); }} onInteractOutside={e => { if (busy) e.preventDefault(); }}>
        {i && <form onSubmit={submit} noValidate>
          <DialogTitle>{partial ? w('Credit {amount} on {n}?', {amount: formatMoney(part ?? 0, i.currency), n: i.number}) : w('Cancel {n} with a credit note?', {n: i.number})}</DialogTitle>
          <DialogDescription>{w('A credit note for {amount} is issued against {n} and takes the next number in your credit-note series (CN-…).', {amount: formatMoney(partial ? part ?? 0 : Math.max(0, tidy(i.amount - i.credited)), i.currency), n: i.number})} {partial ? w('The rest of the invoice stays.') : w('The amount can then be invoiced again.')}</DialogDescription>
          <p className="consequence">{w('Credit notes are permanent: once issued it cannot be edited or deleted.')}</p>
          <label>{w('Reason')} <span className="quiet">· {w('printed on the credit note')}</span>
            <textarea rows={3} required minLength={3} maxLength={CREDIT_REASON_MAX} value={reason} autoFocus
              aria-invalid={!!showProblem} aria-describedby={describedBy(showProblem && 'credit-reason-err', error && 'credit-issue-err')}
              onChange={e => { setReason(e.target.value); setError(''); }} onBlur={() => setTouched(true)}
              placeholder={partial ? w('e.g. Change order lowered the agreed price') : w('e.g. Invoice raised on the wrong milestone')} />
            {showProblem && <span id="credit-reason-err" className="error-text">{say(problem ?? '')}</span>}
          </label>
          {error && <p id="credit-issue-err" className="error" role="alert">{error}</p>}
          <div className="actions">
            <button type="button" className="secondary" disabled={busy} onClick={onCancel}>{w('Keep the invoice')}</button>
            <button type="submit" className="primary danger" disabled={busy}>{busy ? w('Issuing…') : w('Issue credit note')}</button>
          </div>
        </form>}
      </DialogContent>
    </Dialog>
  );
}
