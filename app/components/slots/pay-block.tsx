'use client';
// Slot: PayBlock. Owner: WS-04 (implements it). Mounted by: WS-07 (client page), and by WS-04's
// own /pay/<token> page. How the client pays the freelancer directly, with no operator custody
// (LT-02, SF-02, C3): a UPI QR code and UPI app link for the exact open amount (deposit, invoice
// or balance; INR only), the freelancer's bank details, their own online checkout when they
// connected Razorpay or Stripe, and an "I've paid" claim with the UTR that the freelancer
// confirms. Usage: <PayBlock token={token} /> (optionally purpose/seq to preselect a target).
import {useCallback, useEffect, useMemo, useState} from 'react';
import QRCode from 'qrcode';
import {formatMoney} from '@/lib/currency';
import {copyText} from '@/lib/clipboard';
import {exponentOf, fromMinor} from '@/lib/minor';
import {sayError, translator, type Lang, type Translate} from '@/lib/i18n';
import {payLinkFor, payLinks} from '@/lib/pay-links';
import styles from './pay-block.module.css';

export type PayBlockProps = {token: string; purpose?: 'deposit' | 'invoice' | 'balance'; seq?: number; onPaid?: () => void; /** The reader's language (client page); English when unset. */ lang?: Lang; /** The name the client agreed with, offered as the payer. */ signer?: string};
type Target = {purpose: 'deposit' | 'invoice' | 'balance'; seq: number | null; label: string; due_minor: number; open_minor: number; upi_uri: string | null; ref: string};
type Claim = {id: string; purpose: string; invoice_seq: number | null; amount_minor: number; currency: string; method: string; utr: string; status: string; created: string};
type Options = {
  project_id: string; title: string; currency: string; payee: string;
  money: {received_minor: number; refunded_minor: number; net_minor: number; total_minor: number; balance_minor: number; deposit: {due: number; paid: number; covered: boolean}};
  targets: Target[]; upi: {vpa: string; payee_name: string} | null; bank: string | null;
  online: {enabled: boolean; provider: 'razorpay' | 'stripe' | null; status: string}; claims: Claim[];
  paths: {deposit: string; invoice: string; claim: string; verify: string};
};
type RazorpayCtor = new (o: Record<string, unknown>) => {open: () => void};

// M4 (WS-01): minor units through lib/minor.ts (ISO exponents), never Intl.
const fmt = (minor: number, currency: string) => formatMoney(fromMinor(minor, currency), currency);
async function call(path: string, init?: RequestInit) {
  const r = await fetch(path, init);
  const data = await r.json().catch(() => ({}));
  if (!r.ok && r.status !== 202) throw Object.assign(new Error(typeof data.error === 'string' ? data.error : 'Something went wrong. Please try again.'), {code: data.code});
  return data;
}
const postJson = (data: unknown): RequestInit => ({method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)});
function loadCheckout() {
  return new Promise<void>((resolve, reject) => {
    if ((window as unknown as {Razorpay?: unknown}).Razorpay) return resolve();
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve(); s.onerror = () => reject(new Error('Razorpay Checkout could not be loaded.'));
    document.head.appendChild(s);
  });
}
/** What a target is, in the reader's language (the API labels are English: they also go into the UPI note). */
const nameOf = (x: Target, t: Translate, all = false) => x.purpose === 'deposit' ? t('deposit.title') : x.purpose === 'balance' ? t(all ? 'pay.all' : 'pay.balance') : t('pay.invoice', {number: x.label.replace(/^Invoice /, '')});
/** What can be paid now. The balance is left out when one invoice already asks for all of it. */
const payable = (all: Target[]) => { const open = all.filter(t => t.open_minor > 0); return open.filter(t => t.purpose !== 'balance' || !open.some(o => o.purpose === 'invoice' && o.open_minor === t.open_minor)); };
const keyOf = (t: Target) => t.purpose + ':' + (t.seq ?? '');

export default function PayBlock({token, purpose, seq, onPaid, lang = 'en', signer = ''}: PayBlockProps) {
  const tr = translator(lang);
  const [options, setOptions] = useState<Options | null>(null);
  const [error, setError] = useState('');
  const [pick, setPick] = useState('');
  const [qr, setQr] = useState<{uri: string; url: string} | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [utr, setUtr] = useState(''), [method, setMethod] = useState<'upi' | 'bank_transfer'>('upi'), [payer, setPayer] = useState(signer);
  const load = useCallback(async () => {
    try { const o = await call(`/api/review/${token}/payments`) as Options; setOptions(o); setError(''); if (!o.upi) setMethod('bank_transfer'); }
    catch (e) { setError((e as Error).message); }
  }, [token]);
  useEffect(() => { let live = true; call(`/api/review/${token}/payments`).then((o: Options) => { if (!live) return; setOptions(o); if (!o.upi) setMethod('bank_transfer'); }, e => { if (live) setError((e as Error).message); }); return () => { live = false; }; }, [token]);
  const targets = useMemo(() => payable(options?.targets ?? []), [options]);
  const preferred = targets.find(t => t.purpose === purpose && (purpose !== 'invoice' || t.seq === seq)) ?? targets[0];
  const target = targets.find(t => keyOf(t) === pick) ?? preferred;
  const uri = target?.upi_uri ?? null;
  useEffect(() => {
    let live = true;
    if (uri) QRCode.toDataURL(uri, {errorCorrectionLevel: 'M', margin: 4, scale: 6}).then(url => { if (live) setQr({uri, url}); }, () => { /* no QR: the link still works */ });
    return () => { live = false; };
  }, [uri]);

  if (error) return <section className={styles.block} id="pay" aria-labelledby="pay-h"><h2 id="pay-h">{tr('pay.titlePlain')}</h2><p role="alert">{sayError(error, tr)}</p></section>;
  if (!options) return <section className={styles.block} aria-busy="true"><p role="status">{tr('pay.loading')}</p></section>;
  const c = options.currency, payee = options.payee || tr('pay.creator');
  const pending = options.claims.filter(x => x.status === 'pending');
  const links = payLinks(options.bank);
  // Already reported and waiting: another reference for the same thing corrects it.
  const waiting = target ? pending.find(p => p.purpose === target.purpose && (p.invoice_seq ?? null) === (target.seq ?? null)) : undefined;
  // The newest report for this was answered with "not arrived". Saying nothing would leave them thinking they had paid.
  const latest = target ? options.claims.find(p => p.purpose === target.purpose && (p.invoice_seq ?? null) === (target.seq ?? null)) : undefined;
  const notFound = latest?.status === 'rejected' ? latest : undefined;
  const qrUrl = qr && qr.uri === uri ? qr.url : '';

  async function payOnline(t: Target) {
    if (!options || t.purpose === 'balance') return;
    setBusy(true); setNote('');
    try {
      const path = t.purpose === 'deposit' ? options.paths.deposit : options.paths.invoice.replace('{seq}', String(t.seq));
      const o = await call(path, postJson({}));
      if (o.provider === 'stripe') { try { sessionStorage.setItem('scopeflow:payment-return', token); } catch { /* the return page finds the payment anyway */ } location.assign(o.url); return; }
      await loadCheckout();
      const Razorpay = (window as unknown as {Razorpay: RazorpayCtor}).Razorpay;
      new Razorpay({key: o.key_id, order_id: o.order_id, amount: o.amount_minor, currency: o.currency, name: o.name, description: o.description,
        handler: async (r: {razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string}) => {
          setNote(tr('pay.confirming'));
          try { const v = await call(o.verify_path ?? options.paths.verify, postJson(r)); setNote(tr(v.pending ? 'pay.pending' : 'pay.done')); }
          catch (e) { setNote(sayError(e, tr)); }
          await load(); onPaid?.();
        }}).open();
    } catch (e) { setNote(sayError(e, tr)); }
    finally { setBusy(false); }
  }
  async function claim(t: Target, waiting?: Claim) {
    setBusy(true); setNote('');
    try {
      await call(options!.paths.claim, postJson({purpose: t.purpose, ...(t.seq ? {invoice_seq: t.seq} : {}), amount_minor: t.open_minor, method, utr, payer_name: payer, ...(waiting ? {replaces: waiting.id} : {})}));
      setUtr(''); setNote(tr('pay.thanks', {payee}));
      await load();
    } catch (e) { setNote(sayError(e, tr)); }
    finally { setBusy(false); }
  }

  return <section className={styles.block} id="pay" tabIndex={-1} aria-labelledby="pay-h" data-testid="pay-block">
    <div className={styles.head}>
      <h2 id="pay-h">{tr('pay.title', {payee})}</h2>
      <p className={styles.summary} data-testid="pay-received">{tr('pay.received', {paid: fmt(options.money.net_minor, c), total: fmt(options.money.total_minor, c)})}</p>
    </div>
    {options.money.deposit.due > 0 && <p className={options.money.deposit.covered ? styles.ok : styles.summary} data-testid="pay-deposit-state">{options.money.deposit.covered ? tr('pay.depositCovered', {amount: fmt(options.money.deposit.due, c)}) : tr('pay.depositDue', {amount: fmt(options.money.deposit.due - options.money.deposit.paid, c)})}</p>}
    {!targets.length || !target ? <p className={styles.ok} role="status">{tr('pay.nothing')}</p> : <>
      {targets.length > 1 && <div className={styles.targets} role="group" aria-label={tr('pay.what')}>{targets.map(t => <button key={keyOf(t)} type="button" className={styles.target} aria-pressed={keyOf(t) === keyOf(target)} onClick={() => setPick(keyOf(t))}>{nameOf(t, tr, !options.money.net_minor)} · {fmt(t.open_minor, c)}</button>)}</div>}
      {notFound && <p className={styles.warn} role="status" data-testid="claim-not-found">{tr('pay.notFound', {payee: payee.charAt(0).toUpperCase() + payee.slice(1), amount: fmt(notFound.amount_minor, notFound.currency), ref: notFound.utr})}</p>}
      {/* Reported and not yet confirmed: showing the ways to pay again would invite paying twice. */}
      {!waiting && options.upi && uri ? <div className={styles.upi}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a generated data: URL QR code, nothing to optimise */}
        {qrUrl ? <img className={styles.qr} src={qrUrl} width={200} height={200} alt={tr('pay.qrAlt', {amount: fmt(target.open_minor, c), payee})} data-upi={uri} data-testid="upi-qr"/> : <span/>}
        <div>
          <p className={styles.payto} data-testid="pay-to">{tr('pay.to', {amount: fmt(target.open_minor, c), payee})}</p>
          <p className={styles.vpa}>{tr('pay.upiId')}: <span data-testid="upi-vpa">{options.upi.vpa}</span> · {nameOf(target, tr, !options.money.net_minor)}</p>
          <p className={styles.fine}>{tr('pay.upiHelp', {payee})}</p>
          <div className={styles.apps}>
            <a className="secondary" href={uri} data-testid="upi-intent">{tr('pay.openApp')}</a>
            <button type="button" className="secondary" onClick={() => { void copyText(options.upi!.vpa).then(ok => setNote(tr(ok ? 'pay.copied' : 'pay.copyFailed'))); }}>{tr('pay.copyId')}</button>
          </div>
        </div>
      </div> : null}
      {!waiting && options.bank && <div><p className={styles.fine}>{tr('pay.details', {payee})}</p><p className={styles.bank} data-testid="pay-bank">{options.bank}</p></div>}
      {!waiting && links.map((l, i) => <div key={l.url}>
        <a className={i || options.online.enabled ? 'secondary' : 'primary'} href={payLinkFor(l, fromMinor(target.open_minor, c).toFixed(exponentOf(c)), c)} target="_blank" rel="noopener noreferrer nofollow" data-testid="pay-link">{tr('pay.link', {site: l.site})}</a>
        <p className={styles.fine}>{tr('pay.linkHelp', {site: l.site, payee, amount: fmt(target.open_minor, c)})}</p>
      </div>)}
      {!waiting && options.online.enabled && target.purpose !== 'balance' && <div>
        <button type="button" className="primary" disabled={busy} aria-busy={busy || undefined} onClick={() => void payOnline(target)} data-testid="pay-online">{busy ? tr('deposit.opening') : tr(c === 'INR' ? 'pay.online' : 'pay.onlineCard', {amount: fmt(target.open_minor, c)})}</button>
        <p className={styles.fine}>{tr('pay.onlineVia', {payee, provider: options.online.provider === 'stripe' ? 'Stripe' : 'Razorpay'})}</p>
      </div>}
      {!waiting && !(options.upi && uri) && !options.bank && !options.online.enabled && <p data-testid="pay-details-later">{tr('pay.noDetails', {payee: payee.charAt(0).toUpperCase() + payee.slice(1)})}</p>}
      <form className={styles.claim} onSubmit={e => { e.preventDefault(); void claim(target, waiting); }} aria-labelledby="claim-h">
        <strong id="claim-h">{waiting ? tr('pay.fixRef') : tr('pay.already', {amount: fmt(target.open_minor, c)})}</strong>
        {waiting && <p className={styles.fine}>{tr('pay.fixRefHelp', {ref: waiting.utr})}</p>}
        <div className={styles.claimRow}>
          <label>{tr('pay.how')}<select value={method} onChange={e => setMethod(e.target.value as 'upi' | 'bank_transfer')}>{c === 'INR' && <option value="upi">UPI</option>}<option value="bank_transfer">{tr('pay.transfer')}</option></select></label>
          <label>{tr(c === 'INR' ? 'pay.ref' : 'pay.refAny')}<input name="utr" inputMode={method === 'upi' ? 'numeric' : 'text'} autoComplete="off" required maxLength={40} value={utr} onChange={e => setUtr(e.target.value)} placeholder={tr(method === 'upi' ? 'pay.refUpi' : 'pay.refBank')}/></label>
          <label>{tr('decide.name')}<input name="payer" autoComplete="name" maxLength={120} value={payer} onChange={e => setPayer(e.target.value)}/></label>
          <button type="submit" className="secondary" disabled={busy || !utr.trim()} data-testid="claim-submit">{tr('pay.claim')}</button>
        </div>
        <p className={styles.fine}>{tr('pay.claimHelp', {payee})}</p>
      </form>
    </>}
    {pending.length > 0 && <ul className={styles.claims} aria-label={tr('pay.reported')}>{pending.map(p => <li key={p.id} data-testid="claim-pending">{fmt(p.amount_minor, p.currency)} · {tr('pay.refLine', {ref: p.utr})} · <span className={styles.warn}>{tr('pay.waiting', {payee})}</span></li>)}</ul>}
    <p role="status" aria-live="polite" className={styles.fine}>{note}</p>
  </section>;
}
