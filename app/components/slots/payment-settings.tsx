'use client';
// Slot: PaymentSettings. Owner: WS-04 (implements it). Mounted by: WS-08 (Account → Payments), and
// by WS-04's own /payments page. The owner's own payment accounts (C3, SF-20): a UPI ID (clients pay
// bank to bank), their own Razorpay (connect with Razorpay when the Technology Partner OAuth is
// live, or their API keys meanwhile), their own Stripe, and a Route linked account when the server
// enables Route; plus the inbox of clients' "I've paid" claims to confirm, and payment alerts.
// ContractLock never holds client money: every rail here pays the freelancer directly.
import {usePlace} from '@/app/use-place';
import {payPlaceholder} from '@/lib/places';
import {leaveTo} from '@/lib/navigate';
import Link from 'next/link';
import {ArrowLeft} from 'lucide-react';
import {useCallback, useEffect, useState} from 'react';
import {api} from '@/app/ui';
import {useAuth} from '@/lib/auth/client';
import {formatMoney} from '@/lib/currency';
import {fromMinor} from '@/lib/minor';
import {useAppLang} from '@/app/components/app-lang-provider';
import {PAY_STRINGS} from '@/lib/i18n/pay-strings';
import {fill} from '@/lib/i18n/side-strings';
import styles from './payment-settings.module.css';

export type PaymentSettingsProps = {showInbox?: boolean};
type Account = {id: string; kind: string; status: string; public: Record<string, unknown>; created: string; webhook_url: string | null};
type Accounts = {accounts: Account[]; readiness: {payments: string; warnings: string[]; encryption: boolean}; razorpay_oauth: boolean; route_enabled: boolean};
type Claim = {id: string; project_id: string; title: string; client: string; purpose: string; invoice_seq: number | null; amount_minor: number; currency: string; method: string; utr: string; payer_name: string; created: string};
type Alert = {id: string; project_id: string | null; kind: string; detail: Record<string, unknown> & {refund?: {path: string; body: Record<string, unknown>}}; created: string};

const LABEL: Record<string, string> = {upi: 'UPI ID', razorpay_keys: 'Razorpay (your API keys)', razorpay_oauth: 'Razorpay (connected)', razorpay_route: 'Razorpay Route linked account', stripe_keys: 'Stripe (your key)'};
// M4 (WS-01): minor units through lib/minor.ts (ISO exponents), never Intl.
const fmt = (minor: number, currency: string) => formatMoney(fromMinor(minor, currency), currency);
async function call(path: string, init?: RequestInit) {
  return api(path, init);
}
const send = (method: string, data?: unknown): RequestInit => ({method, headers: {'Content-Type': 'application/json'}, ...(data === undefined ? {} : {body: JSON.stringify(data)})});
const describe = (a: Account) => {
  const p = a.public;
  if (a.kind === 'upi') return [p.vpa, p.payee_name].filter(Boolean).join(' · ');
  if (a.kind === 'razorpay_keys') return `${String(p.key_id)} (${String(p.mode)})${p.has_webhook_secret ? '' : ' · webhook secret missing'}`;
  if (a.kind === 'razorpay_oauth') return `${String(p.razorpay_account_id)} (${String(p.mode)})`;
  if (a.kind === 'razorpay_route') return String(p.linked_account_id);
  if (a.kind === 'stripe_keys') return `${String(p.key_hint)} (${String(p.mode)})${p.has_webhook_secret ? '' : ' · webhook secret missing'}`;
  return '';
};

/** The heading of the page, in the reader's language like the rest of it. */
export function PaymentsTop() { const {lang} = useAppLang(), w = PAY_STRINGS[lang]; return <><Link className="back-link" href="/account"><ArrowLeft size={15} aria-hidden="true"/>{w.settings}</Link><h1>{w.title}</h1></>; }

export default function PaymentSettings({showInbox = true}: PaymentSettingsProps) {
  const {lang} = useAppLang(), w = PAY_STRINGS[lang];
  const {user: fbUser, loading: authLoading} = useAuth();
  const [data, setData] = useState<Accounts | null>(null);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [sameAs, setSameAs] = useState<Record<string, {seq: number; text: string}>>({});
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [note, setNote] = useState(''), [error, setError] = useState('');
  const [vpa, setVpa] = useState(''), [payee, setPayee] = useState(''), [bank, setBank] = useState<string | null>(null);
  const [rz, setRz] = useState({key_id: '', key_secret: '', webhook_secret: ''});
  const [st, setSt] = useState({secret_key: '', webhook_secret: '', include_inr: false});
  const [route, setRoute] = useState('');
  const load = useCallback(async () => {
    try {
      setData(await call('/api/payment-accounts'));
      const {profile} = await call('/api/profile');
      setBank(profile.payment_details ?? ''); setPayee(p => p || (profile.business_name || (fbUser?.displayName.includes('@') ? '' : fbUser?.displayName) || '').slice(0, 50));
      if (showInbox) { setClaims((await call('/api/payments/claims')).claims); setAlerts((await call('/api/payments/alerts')).alerts); }
      setError('');
    } catch (e) { setError((e as Error & {status?: number}).status === 401 ? 'signed-out' : (e as Error).message); }
  }, [showInbox, fbUser?.displayName]);
  useEffect(() => {
    if (authLoading) return;
    const t = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(t);
  }, [load, authLoading, fbUser?.uid]);
  const act = async (fn: () => Promise<unknown>, done: string) => { setNote(''); try { await fn(); setNote(done); await load(); } catch (e) { setNote((e as Error).message); } };

  // MON-03: a reference already on the record is asked about, so one transfer is never counted twice.
  const confirmClaim = (id: string, extra: object = {}) => act(async () => {
    try { await call('/api/payments/claims/' + id, send('POST', {action: 'confirm', ...extra})); }
    catch (e) { const x = e as Error & {code?: string; data?: {seq?: number}}; if (x.code !== 'duplicate_reference' || !x.data?.seq) throw e; setSameAs(s => ({...s, [id]: {seq: x.data!.seq!, text: x.message}})); throw new Error(w.notYet); }
  }, 'same_as' in extra ? w.matched : w.confirmed);

  const place = usePlace(), {india} = place;
  if (authLoading) return <p role="status">{w.loading}</p>;
  if (error) return <p role="alert">{error === 'signed-out' ? w.signIn : error}</p>;
  if (!data) return <p role="status">{w.loading}</p>;
  const active = data.accounts.filter(a => a.status === 'active');
  // UPI and Razorpay only take Indian accounts: offered in India, and to anyone who already connected one.
  const showIndia = india || active.some(a => a.kind !== 'stripe_keys');
  return <div className={styles.wrap} data-testid="payment-settings">
    {/* What a client is waiting on comes before anything to set up. */}
    {showInbox && claims.length > 0 && <section className={styles.card} aria-labelledby="claims-h">
      <h3 id="claims-h">{w.reported}</h3>
      <ul className={styles.list}>{claims.map(c => <li key={c.id} className={styles.item} data-testid="claim">
        <span><strong>{fmt(c.amount_minor, c.currency)}</strong> · {c.title} ({c.client}) · {c.purpose === 'invoice' ? fill(w.invoiceN, {n: c.invoice_seq ?? ''}) : c.purpose === 'deposit' ? w.deposit : c.purpose === 'balance' ? w.balance : c.purpose} · {c.method === 'upi' ? 'UPI' : w.byBank} {w.ref} <span className={styles.mono}>{c.utr}</span>{c.payer_name ? ' · ' + fill(w.from, {who: c.payer_name}) : ''}</span>
        {sameAs[c.id] ? <span role="group" aria-label={w.onRecord} data-testid="claim-duplicate"><span className={styles.warn}>{sameAs[c.id].text}</span> <button type="button" className="primary" onClick={() => void confirmClaim(c.id, {same_as: sameAs[c.id].seq})}>{w.same}</button> <button type="button" className="secondary" onClick={() => void confirmClaim(c.id, {confirm_duplicate: true})}>{w.other}</button></span>
        : <span><button type="button" className="primary" onClick={() => void confirmClaim(c.id)} data-testid="claim-confirm">{w.confirm}</button> <button type="button" className="secondary" onClick={() => void act(() => call('/api/payments/claims/' + c.id, send('POST', {action: 'reject'})), w.rejected)}>{w.notReceived}</button></span>}
      </li>)}</ul>
    </section>}
    {showInbox && alerts.length > 0 && <section className={styles.card} aria-labelledby="alerts-h">
      <h3 id="alerts-h">{w.attention}</h3>
      <ul className={styles.list}>{alerts.map(a => <li key={a.id} className={styles.item} data-testid="payment-alert">
        <span><strong>{(w.alerts as Record<string, string>)[a.kind] ?? a.kind}</strong>{typeof a.detail.excess_minor === 'number' && typeof a.detail.currency === 'string' ? ' · ' + fill(w.extra, {amount: fmt(a.detail.excess_minor, a.detail.currency)}) : ''}{typeof a.detail.short_minor === 'number' && typeof a.detail.currency === 'string' ? ' · ' + fill(w.short, {amount: fmt(a.detail.short_minor, a.detail.currency)}) : ''}</span>
        <span>{a.detail.refund && <button type="button" className="secondary" onClick={() => void act(() => call(a.detail.refund!.path, send('POST', a.detail.refund!.body)), w.refunded)}>{w.refund}</button>} <button type="button" className="secondary" onClick={() => void act(() => call('/api/payments/alerts/' + a.id, send('POST', {})), w.dealt)}>{w.dismiss}</button></span>
      </li>)}</ul>
    </section>}
    {note && <p role="status" className={styles.fine}>{note}</p>}
    <p className={styles.fine}>{showIndia ? w.directIn : w.direct} {w.never}</p>
    {data.readiness.payments === 'misconfigured' && data.readiness.warnings.map(w => <p key={w} className={styles.warn} role="note">{w}</p>)}
    {!data.readiness.encryption && <p className={styles.warn} role="note">{showIndia ? w.noKeyIn : w.noKey}</p>}
    {active.length > 0 && <section className={styles.card} aria-labelledby="pa-h">
      <h3 id="pa-h">{w.connected}</h3>
      <ul className={styles.list}>{active.map(a => <li key={a.id} className={styles.item} data-testid={'account-' + a.kind}>
        <span><strong>{LABEL[a.kind] ?? a.kind}</strong> · {describe(a)}{a.webhook_url && <><br/><span className={styles.fine}>Webhook URL: <span className={styles.mono}>{a.webhook_url}</span></span></>}</span>
        <button type="button" className="secondary" onClick={() => void act(() => call('/api/payment-accounts/' + a.id, send('DELETE')), w.gone)}>{w.disconnect}</button>
      </li>)}</ul>
    </section>}
    {showIndia && <><section className={styles.card} aria-labelledby="upi-h">
      <h3 id="upi-h">UPI ID</h3>
      <form className={styles.row} onSubmit={e => { e.preventDefault(); void act(() => call('/api/payment-accounts', send('POST', {kind: 'upi', vpa, payee_name: payee})), w.savedUpi); }}>
        <label>UPI ID<input name="vpa" value={vpa} onChange={e => setVpa(e.target.value)} placeholder="name@bank" autoComplete="off" required/></label>
        <label>{w.upiName}<input name="payee_name" value={payee} onChange={e => setPayee(e.target.value)} maxLength={50} required/></label>
        <button type="submit" className="primary">{w.saveUpi}</button>
      </form>
      <p className={styles.fine}>{w.upiHint}</p>
    </section>
    </>}
    {bank !== null && <section className={styles.card} aria-labelledby="bank-h">
      <h3 id="bank-h">{w.bank}</h3>
      <form className={styles.row} onSubmit={e => { e.preventDefault(); void act(async () => { const {profile} = await call('/api/profile'); await call('/api/profile', send('PUT', {...profile, payment_details: bank.trim()})); }, w.savedBank); }}>
        <label className={styles.wide}>{w.bankSee}<textarea name="payment_details" rows={3} maxLength={500} value={bank} onChange={e => setBank(e.target.value)} placeholder={payPlaceholder(place.code)}/></label>
        <button type="submit" className="primary">{w.saveBank}</button>
      </form>
      <p className={styles.fine}>{w.bankHint}</p>
    </section>}
    <details className="disclosure" open={active.some(a => a.kind !== 'upi') || undefined}><summary>{w.card} <span className="quiet">· {showIndia ? w.cardIn : w.cardOut}</span></summary><div className={styles.wrap}>
    {showIndia && <>
    <section className={styles.card} aria-labelledby="rz-h">
      <h3 id="rz-h">{w.rz}</h3>
      {data.razorpay_oauth && <p><button type="button" className="primary" onClick={() => leaveTo('/api/payment-accounts/razorpay/connect')}>{w.rzGo}</button></p>}
      <form className={styles.row} onSubmit={e => { e.preventDefault(); void act(() => call('/api/payment-accounts', send('POST', {kind: 'razorpay_keys', key_id: rz.key_id, key_secret: rz.key_secret, ...(rz.webhook_secret ? {webhook_secret: rz.webhook_secret} : {})})), w.rzDone); }}>
        <label>Key ID<input name="key_id" value={rz.key_id} onChange={e => setRz({...rz, key_id: e.target.value})} placeholder="rzp_live_…" autoComplete="off" required/></label>
        <label>Key secret<input name="key_secret" type="password" value={rz.key_secret} onChange={e => setRz({...rz, key_secret: e.target.value})} autoComplete="off" required/></label>
        <label>Webhook secret<input name="webhook_secret" type="password" value={rz.webhook_secret} onChange={e => setRz({...rz, webhook_secret: e.target.value})} autoComplete="off"/></label>
        <button type="submit" className="secondary">{w.rzKeys}</button>
      </form>
      <p className={styles.fine}>{w.rzHint}</p>
    </section>
    </>}
    <section className={styles.card} aria-labelledby="st-h">
      <h3 id="st-h">{w.st}</h3>
      <form className={styles.row} onSubmit={e => { e.preventDefault(); void act(() => call('/api/payment-accounts', send('POST', {kind: 'stripe_keys', secret_key: st.secret_key, include_inr: st.include_inr, ...(st.webhook_secret ? {webhook_secret: st.webhook_secret} : {})})), w.stDone); }}>
        <label>Secret or restricted key<input name="secret_key" type="password" value={st.secret_key} onChange={e => setSt({...st, secret_key: e.target.value})} placeholder="rk_live_…" autoComplete="off" required/></label>
        <label>Webhook signing secret<input name="stripe_webhook_secret" type="password" value={st.webhook_secret} onChange={e => setSt({...st, webhook_secret: e.target.value})} placeholder="whsec_…" autoComplete="off"/></label>
        {showIndia && <label className="check-row">{/* R5: box beside its text */}<input type="checkbox" checked={st.include_inr} onChange={e => setSt({...st, include_inr: e.target.checked})}/><span>{w.stInr}</span></label>}
        <button type="submit" className="secondary">{w.stGo}</button>
      </form>
      <p className={styles.fine}>{showIndia ? w.stHintIn : w.stHint}</p>
    </section>
    {data.route_enabled && <section className={styles.card} aria-labelledby="route-h">
      <h3 id="route-h">Razorpay Route</h3>
      <form className={styles.row} onSubmit={e => { e.preventDefault(); void act(() => call('/api/payment-accounts', send('POST', {kind: 'razorpay_route', linked_account_id: route})), 'Linked account saved.'); }}>
        <label>Linked account ID<input name="linked_account_id" value={route} onChange={e => setRoute(e.target.value)} placeholder="acc_…" required/></label>
        <button type="submit" className="secondary">Save</button>
      </form>
    </section>}
    </div></details>
  </div>;
}
