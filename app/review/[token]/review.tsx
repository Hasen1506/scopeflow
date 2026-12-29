'use client';
import {ClientFooter} from './client-footer';
import Link from 'next/link';
import {useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore} from 'react';
import {brandNameInk, readableOn, serverThemeSnapshot, subscribeTheme, themeSnapshot} from '@/lib/theme';
import {sha256, paymentAnswers, paymentsOf, computeAgreement, deliveriesOf} from '@/lib/ledger';
import {Scope, Version, formatMoney, senderPays} from '@/lib/scope';
import {api, post, Skeleton, type ApiError} from '@/app/ui-core';
import {Checkbox} from '@/components/ui/checkbox';
import {ScopeDiff} from '@/app/scope-diff';
import {formatDay, formatInZone} from '@/lib/time';
import {totals} from '@/lib/money';
import type {FirstSheet} from '@/lib/first-sheet';
import {afterConsent} from '@/lib/a11y';
import {sayError} from '@/lib/i18n';
import {useClientLang} from '@/app/use-client-lang';
import type {FirstLang} from '@/lib/i18n/server';
import PayBlock from '@/app/components/slots/pay-block';
import DataNotice from '@/app/components/slots/data-notice';
import {AgreementView, ClientChanges, useVerification, type ClientLedger} from './agreement';
import {Deliveries, PaymentsSent} from './deliveries';
import {CodeNote, OtpGate} from './otp-gate';
import {Countersign, type CosignState} from './countersign';
import {KeptHere, Points, sideWaits} from './side';
import type {CodeCheck} from './otp-gate';
import type {SideView} from '@/lib/side-record-server';
import {ClientHeader} from './client-header';
import {ScopeDocument} from '@/app/scope-document';
import {sheetNow} from '@/app/scope-sheet';
import {ClosedBanner, NewerBanner, OwnBanner, WaitingBanner, readonlyOf, type ReadonlyInfo} from './closed';
import {LinkProblem, problemOf, type LinkProblemState} from './link-problem';
import {SlotOr} from './slot';
import {DECISION_COOLDOWN_S, decisionUnavailable, tellSenderHref} from './states';
import {EvidenceBlock, type RecordEvidence} from './evidence';
import styles from './client.module.css';

/** WS-04 may attach TDS figures to an invoice; the net is shown when present. */
type InvoiceShown = NonNullable<ClientLedger['invoices']>[number] & {tds?: {net_receivable?: number}};
type Brand = {name: string; color: string | null; text_color: string | null; logo_url: string | null};
type Deposit = {pct: number; amount: number; currency: string; paid: null | {amount: number; currency: string; payment_id: string | null; paid_at: string | null; paid_on?: string | null}; enabled: boolean; provider: string | null; reason: string | null};
type Identity = {method: string; to: string | null; channel?: 'email' | 'sms' | 'whatsapp'};
type ReviewData = {
  scope: Version & {latest: number; in_force?: number | null}; previous: Scope | null; previous_version?: number | null; ledger?: ClientLedger | null; deposit?: Deposit | null; time_zone?: string;
  identity_check?: Identity | null; answer_check?: Identity | null; cosign?: CosignState | null; link_expires?: string | null; brand?: Brand | null;
  /** Who sent it: their business name, or the name on their account. */
  sender?: string | null;
  /** M32 (WS-08): days after which the reviewer's IP address and browser are redacted. */
  retention_days?: number | null;
  /** AGR-10: on a waiting version, the approved one it would replace and what is paid on it. */
  replaces?: {version: number; paid: number; currency: string} | null;
  /** L12 (WS-02): where the newer version can be opened, when the API shares it. */
  newer_url?: string | null;
  /** L12 (WS-02): the newer version's number, when the GET shares it. */
  /** You are signed in as the person who sent this link. */
  own?: boolean;
  newer_version?: number | null;
  /** WS-02: server-written expiry wording; preferred over formatting `link_expires` here. */
  link_expires_text?: string | null;
  /** WS-02: how the decision was evidenced. */
  evidence?: RecordEvidence | null;
  /** The server cannot sign a record right now, so no decision could be saved. */
  paused?: boolean;
  /** What was kept and asked around the agreement (lib/side-record.ts), and the code asked for before saying a kept item is right. */
  side?: SideView | null; kept_check?: CodeCheck;
  /** WS-08: a server-written data notice line, when present. */
  data_notice?: string | null;
};
type Notice = {retention_days?: number | null; data_notice?: string | null};
/** Where the reviewer's unsent name and comment are kept on this device (L12): never the full link token. */
const draftKey = (token: string) => 'scopeflow:review-draft:' + token.slice(0, 16);

/** Loads Razorpay Checkout once, on demand (CSP allows only checkout.razorpay.com). */
const CHECKOUT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';
let checkoutLoading: Promise<void> | null = null;
/** U3: one script tag per page: a retry reuses the pending load (or the tag already on the page) instead of adding another. */
function loadCheckout() {
  if ((window as unknown as {Razorpay?: unknown}).Razorpay) return Promise.resolve();
  if (checkoutLoading) return checkoutLoading;
  checkoutLoading = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${CHECKOUT_SRC}"]`);
    const s = existing ?? document.createElement('script');
    const fail = () => { checkoutLoading = null; s.remove(); reject(new Error('Razorpay Checkout could not be loaded.')); };
    s.addEventListener('load', () => resolve(), {once: true});
    s.addEventListener('error', fail, {once: true});
    if (!existing) { s.src = CHECKOUT_SRC; s.async = true; document.head.appendChild(s); }
  });
  return checkoutLoading;
}
type RazorpayInstance = {open: () => void; on: (event: string, cb: (r: {error?: {description?: string}}) => void) => void};

export default function Review({token, first, early = null}: {token: string; first: FirstLang; /** The sheet to read, sent with the page: shown until the full data arrives. */ early?: FirstSheet | null}) {
  const [data, setData] = useState<ReviewData | null>(null), [problem, setProblem] = useState<LinkProblemState | null>(null);
  const [busy, setBusy] = useState(false), [name, setName] = useState(''), [comment, setComment] = useState(''), [checked, setChecked] = useState(false);
  const [receipt, setReceipt] = useState<Record<string, unknown> | null>(null), [asking, setAsking] = useState<string | null>(null);
  const [depositNote, setDepositNote] = useState(''), [paying, setPaying] = useState(false), [returned, setReturned] = useState<'ok' | 'cancel' | null>(null);
  const [invoiceNote, setInvoiceNote] = useState(''), [payingInvoice, setPayingInvoice] = useState<number | null>(null);
  // A6: both decision buttons share one busy pattern; `deciding` says which one shows "Saving…".
  const [deciding, setDeciding] = useState<string | null>(null);
  const [decideError, setDecideError] = useState(''), [newer, setNewer] = useState<{version: number; url: string | null} | null>(null), [justApproved, setJustApproved] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null), noticeAsked = useRef(false);
  const outcome = useRef<HTMLHeadingElement>(null), focusOutcome = useRef(false);

  // SF-09: ?lang= > the reader's own choice on this device > the creator's scope language > Accept-Language > English.
  const [payFilled, setPayFilled] = useState(false);
  // #59/B-1: after the server could not record a decision, both buttons rest for a short cooldown and the
  // reader gets a clear message plus a way to tell the sender. Server behaviour is unchanged.
  const [unavailable, setUnavailable] = useState(false), [cooldown, setCooldown] = useState(0);
  useEffect(() => { if (cooldown <= 0) return; const id = setTimeout(() => setCooldown(c => c - 1), 1000); return () => clearTimeout(id); }, [cooldown]);
  const resting = cooldown > 0;
  const {lang, t, choose: chooseLang} = useClientLang(first, data?.scope.content.language);

  const apply = useCallback((d: ReviewData) => { setData(d); setProblem(null); }, []);
  const load = useCallback(async () => { apply(await api('/api/review/' + token)); }, [token, apply]);
  useEffect(() => { let live = true; api('/api/review/' + token).then(d => { if (live) apply(d); }, e => { if (live) setProblem(problemOf(e)); }); return () => { live = false; }; }, [token, apply]);
  // M32: the review payload may lack retention; ask the account notice once, and ignore a 404 (or any failure).
  useEffect(() => {
    if (!data || noticeAsked.current || typeof data.retention_days === 'number') return;
    noticeAsked.current = true;
    api('/api/account/notice/' + token).then((n: Notice) => { if (n && typeof n === 'object') setNotice(n); }, () => { /* no notice: the honest default line */ });
  }, [data, token]);
  useEffect(() => { if (focusOutcome.current && data && data.scope.status !== 'pending') { focusOutcome.current = false; outcome.current?.focus(); } }, [data]);

  // L12: the typed name and comment survive a reload, a 409 and a replaced version, on this device only.
  useEffect(() => { try { const saved = JSON.parse(localStorage.getItem(draftKey(token)) || 'null') as {name?: string; comment?: string} | null; if (saved) queueMicrotask(() => { if (typeof saved.name === 'string') setName(saved.name); if (typeof saved.comment === 'string') setComment(saved.comment); }); } catch { /* storage blocked or malformed */ } }, [token]);
  useEffect(() => { try { if (name || comment) localStorage.setItem(draftKey(token), JSON.stringify({name, comment})); else localStorage.removeItem(draftKey(token)); /* U5: a cleared draft stays cleared after a reload */ } catch { /* storage blocked */ } }, [token, name, comment]);
  // L12: when the reader comes back to the tab, re-check whether a newer version was shared meanwhile.
  useEffect(() => {
    let last = Date.now();
    const onVisible = () => { if (document.visibilityState !== 'visible' || Date.now() - last < 60_000) return; last = Date.now(); api('/api/review/' + token).then(apply, () => { /* keep what is shown */ }); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [token, apply]);

  const scope = data?.scope ?? null, ledger = data?.ledger ?? null, deposit = data?.deposit ?? null, timeZone = data?.time_zone ?? 'UTC';
  const identity = data?.identity_check ?? null, cosign = data?.cosign ?? null, linkExpires = data?.link_expires ?? null, brand = data?.brand ?? null;
  const ro: ReadonlyInfo = readonlyOf(data);
  const check = useVerification(scope, ledger, timeZone, t);
  // UX-C05: the owner's colour is drawn on this page's own background, which follows the visitor's light or dark
  // scheme. Text gets a shade that reaches 4.5:1 there and the accent rule one that reaches 3:1 (same hue).
  const themeKey = useSyncExternalStore(subscribeTheme, themeSnapshot, serverThemeSnapshot);
  const brandInk = useMemo(() => {
    const color = brand?.color ?? null, textColor = brand?.text_color ?? null;
    // N5: until the background is known (server render) no owner colour is applied unchecked; the name uses --ink.
    if ((!color && !textColor) || typeof document === 'undefined') return {text: null, rule: color};
    const bg = themeKey && getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    return {text: brandNameInk(textColor, color, bg), rule: color ? readableOn(color, bg, 3) ?? color : null};
  }, [brand?.color, brand?.text_color, themeKey]);
  // AGR-03: an approved version is replaced only by a newer approved one, never by a draft or a refused version.
  const inForce = !!scope && scope.status === 'approved' && scope.version === (scope.in_force ?? scope.latest);
  const replaced = !!scope && scope.version < scope.latest && !inForce;
  const waitingVersion = inForce ? data?.ledger?.waiting_version ?? null : null;
  const servedNewer = Number(data?.newer_version), newerVersion = newer?.version ?? (Number.isInteger(servedNewer) && servedNewer > (scope?.version ?? 0) ? servedNewer : null) ?? (replaced ? scope!.latest : null);
  const evidence = data?.evidence ?? null, linkExpiresText = data?.link_expires_text ?? null;

  /** Press first, code second: without a code yet, the pressed answer waits in `asking` until the code is typed. */
  async function decide(decision: string, otpSession = '') {
    if (cooldown > 0) return;
    setDecideError(''); setUnavailable(false);
    if (ro.readonly) { setDecideError(t('closed.noActions')); return; }
    if (name.trim().length < 2) { setDecideError(t('decide.errName')); document.getElementById('signer-name')?.focus(); return; }
    if (!checked && decision === 'approved') { setDecideError(t('decide.errConsent')); document.getElementById('decide-consent')?.focus(); return; }
    if (decision === 'changes_requested' && !comment.trim()) { setDecideError(t('decide.errComment')); document.getElementById('decision-comment')?.focus(); return; }
    if (identity && !otpSession) { setAsking(decision); return; }
    setAsking(null); setBusy(true); setDeciding(decision);
    try {
      // SF-15: the server checks the acknowledgement and that this is exactly the content shown.
      const content_sha256 = await sha256(JSON.stringify(scope!.content));
      const r = await api('/api/review/' + token, post({decision, signer: name, comment, version: scope!.version, acknowledged: checked, content_sha256, ...(otpSession ? {otp_session: otpSession} : {})}));
      setReceipt(r.receipt ?? null); setJustApproved(decision === 'approved'); focusOutcome.current = true;
      try { localStorage.removeItem(draftKey(token)); } catch { /* storage blocked */ }
      await load();
    } catch (e) {
      const err = e as ApiError;
      // L12: a newer version replaced this one while the reader was deciding; keep what they typed.
      const v = Number(err.data?.newer_version);
      if (err.status === 409 && Number.isInteger(v) && v > 0) setNewer({version: v, url: typeof err.data?.newer_url === 'string' ? err.data.newer_url : null});
      // No answer at all (a dropped connection): nobody's fault and no wait. It may even have arrived, so look once connected.
      if (err.code === 'no_answer') { setDecideError(sayError(err, t)); addEventListener('online', () => { load().catch(() => { /* the button is still there */ }); }, {once: true}); }
      else if (decisionUnavailable(err) && !(err.status === 409)) { setUnavailable(true); setCooldown(DECISION_COOLDOWN_S); setDecideError(t('decide.unavailable')); }
      else setDecideError(sayError(err, t));
      if (err.status === 409) load().catch(() => { /* the banner and the kept comment are enough */ });
    } finally { setBusy(false); }
  }
  /** Starts an online payment (the deposit, or an open invoice): Razorpay's widget, or a redirect to Stripe Checkout. */
  // U3: the reload timer after a Razorpay payment is cleared on unmount and replaced (not stacked) by the next payment.
  const reloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (reloadTimer.current) clearTimeout(reloadTimer.current); }, []);
  /** Resolves once the Razorpay widget settles (paid, failed or dismissed), so the button stays busy until then. */
  async function pay(path: string, label: string, done: (note: string) => void) {
    const o = await api(path, post({}));
    if (o.provider === 'stripe') { try { sessionStorage.setItem('scopeflow:payment-return', token); } catch { /* the return page then explains how to come back */ } location.assign(o.url); return; }
    await loadCheckout();
    const Razorpay = (window as unknown as {Razorpay: new (options: Record<string, unknown>) => RazorpayInstance}).Razorpay;
    await new Promise<void>(resolve => {
      let settled = false;
      const finish = (note: string) => { if (settled) return; settled = true; done(note); resolve(); };
      const rzp = new Razorpay({key: o.key_id, order_id: o.order_id, amount: o.amount_minor, currency: o.currency, name: o.name, description: o.description,
        handler: () => { finish(t('deposit.submitted', {label})); if (reloadTimer.current) clearTimeout(reloadTimer.current); reloadTimer.current = setTimeout(() => { reloadTimer.current = null; void load(); }, 4000); },
        // U3: closing the widget without paying says so instead of leaving the page silent.
        modal: {ondismiss: () => finish(t('deposit.returnCancel'))}});
      // U3: a declined or failed payment shows the provider's reason (the widget stays open so the client can retry there).
      rzp.on('payment.failed', r => { done(r?.error?.description || t('deposit.returnCancel')); });
      rzp.open();
    });
  }
  async function payDeposit() { setDepositNote(''); setPaying(true); try { await pay(`/api/review/${token}/deposit`, t('deposit.title'), setDepositNote); } catch (e) { setDepositNote(sayError(e, t)); } finally { setPaying(false); } }
  async function payInvoice(seq: number, number: string) { setInvoiceNote(''); setPayingInvoice(seq); try { await pay(`/api/review/${token}/invoices/${seq}/pay`, number, setInvoiceNote); } catch (e) { setInvoiceNote(sayError(e, t)); } finally { setPayingInvoice(null); } }
  // Back from Stripe Checkout: say what happened while the webhook catches up.
  useEffect(() => { const p = new URLSearchParams(location.search).get('payment'); if (!p) return; queueMicrotask(() => setReturned(p === 'success' ? 'ok' : 'cancel')); const url = new URL(location.href); url.searchParams.delete('payment'); history.replaceState(null, '', url.pathname + url.search); const tm = setTimeout(() => { void load(); }, 5000); return () => clearTimeout(tm); }, [load]);

  // Payments the creator recorded (bank transfer, UPI…) count toward the deposit too, not only Razorpay.
  // Money belongs to the project (AGR-01): what was paid under an earlier version counts toward this one's deposit.
  const recordedPaid = ledger ? paymentsOf(ledger.entries, scope?.content.currency).paid : 0;
  const ownEntries = ledger && scope ? ledger.entries.filter(e => e.baseline_version === scope.version) : [];
  const agreementNowOf = ledger && scope ? computeAgreement(scope.content, scope.version, ownEntries, ledger.earlier) : null;
  const depositDue = !!deposit && !deposit.paid && recordedPaid < deposit.amount;
  const openInvoice = ledger?.invoices?.find(i => i.open > 0) ?? null;
  // The sheet on top is the agreement as it stands; what was first approved is one fold further down.
  const sheet = scope && agreementNowOf ? sheetNow(scope.content, agreementNowOf) : null;
  const sentToMe = scope && inForce && senderPays(scope.content) && ledger ? ledger.entries : null;

  // Everything still waiting for this client, most binding first: a change or a delivery to answer, then money.
  const steps = !scope || !ledger ? [] : [
    ...(waitingVersion === null ? agreementNowOf!.change_orders.filter(c => c.status === 'proposed').map(c => ({href: '#co-' + c.seq, label: t('success.answerCo', {seq: c.seq, title: c.title})})) : []),
    ...deliveriesOf(ownEntries).filter(d => d.state === 'open').map(d => ({href: '#delivery-' + d.seq, label: t('success.answerDelivery', {date: formatDay(d.delivered, t.lang)})})),
    ...(sentToMe ? paymentAnswers(sentToMe).filter(p => p.state === 'open').map(p => ({href: '#sent-' + p.seq, label: t('success.answerPayment', {amount: formatMoney(p.amount, scope.content.currency)})})) : []),
    ...(depositDue ? [{href: '#pay-deposit', label: t('success.payDeposit', {amount: formatMoney(deposit!.amount, deposit!.currency)})}]
      : openInvoice ? [{href: payFilled ? '#pay' : '#h-invoices', label: t('success.payInvoice', {number: openInvoice.number, amount: formatMoney(openInvoice.open, openInvoice.currency)})}] : []),
  ];
  // The whole project accepted and nothing left to pay: the job is over, so nobody "will be in touch about the work".
  const finished = !!agreementNowOf && deliveriesOf(ownEntries).findLast(d => !d.milestone_id)?.state === 'accepted' && !agreementNowOf.months && recordedPaid >= totals(scope!.content, agreementNowOf.fee).total && !openInvoice;
  const toSign = cosign?.roles.filter(r => !r.cosign).map(r => r.role) ?? [];
  // What was decided and the one next step come first: a client who opens the link again is here for that,
  // not to scroll past a sheet they already approved.
  const outcomeCard = !scope || replaced || scope.status === 'pending' ? null : scope.status === 'approved' ? <div className={styles.success} data-testid="approval-success">
              <h2 ref={outcome} tabIndex={-1}>{justApproved ? t('success.title') : t('status.approved')}</h2>
              <p>{t('decided.recordedFor', {signer: scope.signer ?? '', date: formatInZone(scope.decided, timeZone, t.lang)})}</p>
              {justApproved && <p>{t('success.body', {version: scope.version})}</p>}
              {!ro.readonly && <div className={styles.next} data-testid="next-step">
                <strong>{t('success.next')}</strong>
                {steps.length > 0 ? <div className="actions">{steps.map((s, i) => <a key={s.href} className={i ? 'secondary' : 'primary'} href={s.href}>{s.label}</a>)}</div>
                  : waitingVersion !== null ? <p>{t('success.answerNew', {version: waitingVersion})}</p>
                    : <p>{t(finished ? 'success.done' : toSign.length ? 'success.toSign' : senderPays(scope.content) ? 'success.senderPays' : 'success.nothing', {roles: toSign.join(', ')})}</p>}
              </div>}
            </div> : <>
              <h2 ref={outcome} tabIndex={-1}>{t('changes.title')}</h2>
              <p className="section-gap">{t('decided.recordedFor', {signer: scope.signer ?? '', date: formatInZone(scope.decided, timeZone, t.lang)})}</p>
              <p className="quiet">{t('changes.body')}</p>
            </>;

  // Before the decision this is the form, right under the sheet; afterwards it is the evidence of it, last on the page.
  const decision = scope && <section className="editor decide no-print">
      {replaced ? <>
        <h2 ref={outcome} tabIndex={-1}>{t('replaced.heading')}</h2>
        <p className="quiet section-gap">{t('replaced.body', {version: scope.version})}</p>
        {scope.signer && <p className="section-gap">{t('replaced.decided', {status: t('status.' + scope.status), signer: scope.signer, date: formatInZone(scope.decided, timeZone, t.lang)})}</p>}
        {scope.status === 'pending' && comment.trim() && <label>{t('decide.comment')}<textarea id="decision-comment" rows={3} readOnly value={comment} /></label>}
      </> : scope.status !== 'pending' ? <>
        {evidence && <EvidenceBlock evidence={evidence} t={t} decision={scope?.status} sealShown={!!ledger} />}
        {scope.comment && <p className="line-list section-gap" data-testid="decision-comment-shown">{scope.comment}</p>}
        {receipt && <div className="muted-box"><strong>{t('receipt.title')}</strong><p className="fine">{t('receipt.body')}</p><p className="fine">{t('receipt.version', {version: String(receipt.version), date: formatInZone(String(receipt.decided), timeZone, t.lang)})}</p><details><summary>{t('evidence.technical')}</summary><p className="mono fine">{String(receipt.decided)}<br />{t('receipt.code', {code: String(receipt.anchor)})}<br />{t('receipt.seal', {seal: receipt.signature ? String(receipt.signature) : t('receipt.notSealed')})}</p></details></div>}
        <p className="fine">{t('decided.baselineNote', {version: scope.version})}</p>
      </> : ro.readonly ? <p className="fine" role="note">{t('closed.noActions')}</p> : <>
        <h2>{t('decide.heading')} <em>{t('decide.headingEm')}</em></h2>
        {(linkExpiresText || linkExpires) && <p className="fine" role="note">{t('decide.linkOpenUntil', {date: linkExpiresText ?? formatInZone(linkExpires!, timeZone, t.lang)})}</p>}
        <p className="quiet section-gap">{t('decide.intro')}</p>
        {data?.replaces && <p data-testid="replaces-note"><strong>{t('decide.replaces', {version: data.replaces.version})}</strong> {t('decide.keepsOld', {version: data.replaces.version})}{data.replaces.paid > 0 && <> {t(senderPays(scope.content) ? 'decide.paidToYouCarries' : 'decide.paidCarries', {amount: formatMoney(data.replaces.paid, data.replaces.currency)})}</>}</p>}
        {data?.paused ? <p className="muted-box warn-box" role="alert" data-testid="approvals-paused">{t('decide.paused')} <a className="help-link" href={tellSenderHref(t, scope.version, typeof location === 'undefined' ? '' : location.href)}>{t('decide.tellSender')}</a></p> : <>
        <label>{t('decide.name')}<input id="signer-name" autoComplete="name" aria-required="true" maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label>
        <label>{t('decide.comment')} <span className="quiet">{t('decide.commentHint')}</span><textarea id="decision-comment" rows={3} maxLength={3000} value={comment} onChange={e => setComment(e.target.value)} aria-describedby="comment-kept" /></label>
        <p className="fine" id="comment-kept">{t('decide.commentKept')}</p>
        <label className="consent"><Checkbox id="decide-consent" aria-required="true" aria-invalid={(!!decideError && !checked) || undefined} checked={checked} onCheckedChange={v => { setChecked(v === true); setDecideError(e => afterConsent(e, t('decide.errConsent'), v === true)); }} />{t('decide.consent', {version: scope.version})}</label>
        {decideError && <div className="error" role="alert" id="decide-error"><p className="flush">{decideError}</p>{unavailable && <p className="flush">{resting && <span data-testid="decide-cooldown">{t(cooldown === 1 ? 'decide.retryInOne' : 'decide.retryIn', {seconds: cooldown})} </span>}<a className="help-link" href={tellSenderHref(t, scope.version, typeof location === 'undefined' ? '' : location.href, comment)} data-testid="tell-sender">{t('decide.tellSender')}</a></p>}</div>}
        {asking && identity ? <OtpGate t={t} token={token} check={identity} onVerified={s => void decide(asking, s)} onCancel={() => setAsking(null)} /> : <><CodeNote check={identity} t={t} />
        <div className="actions"><button className="primary" disabled={resting} aria-disabled={busy || resting || undefined} aria-describedby={decideError ? 'decide-error' : undefined} aria-busy={(busy && deciding === 'approved') || undefined} onClick={() => { if (busy) return; void decide('approved'); }}>{busy && deciding === 'approved' ? t('decide.saving') : t('decide.approve')}</button><button className="secondary" disabled={resting} aria-disabled={busy || resting || undefined} aria-describedby={decideError ? 'decide-error' : undefined} aria-busy={(busy && deciding === 'changes_requested') || undefined} onClick={() => { if (busy) return; void decide('changes_requested'); }}>{busy && deciding === 'changes_requested' ? t('decide.saving') : t('decide.requestChanges')}</button></div></>}
        </>}
      </>}
      {replaced && decideError && <p className="error" role="alert">{decideError}</p>}
      {scope.status === 'pending' && !replaced && <p className="fine">{t(identity ? 'decide.fineCode' : 'decide.fineNoCode')} {t(senderPays(scope.content) ? 'decide.fineToYou' : 'decide.fineMoney')}</p>}
      <DataNotice lang={lang} retentionDays={data?.retention_days ?? notice?.retention_days ?? null} dataNotice={data?.data_notice ?? null} />{/* integration: the notice endpoint's data_notice is WS-08's English summary of the retention DataNotice already states (translated) from retention_days; showing both repeated it */}
      {/* The identity fine print stays visible next to the money line above (LT-13 copy snapshot); the glossary stays folded. */}
      {!ledger && <details className={styles.glossary}><summary>{t('glossary.title')}</summary><ul><li>{t('glossary.recordCheck')}</li><li>{t('glossary.seal')}</li><li>{t('glossary.co')}</li></ul></details>}
    </section>;

  // What waits for the reader comes before the document; what is only for reading comes after it.
  const side = replaced ? null : data?.side ?? null, sideFirst = !ro.readonly && sideWaits(side);
  const sideParts = scope && side && <>
    <Points token={token} side={side} currency={scope.content.currency} canAsk={scope.status === 'pending'} signer={scope.signer ?? ''} name={name || (scope.signer ?? '')} setName={setName} readonly={ro.readonly} t={t} onChanged={load} />
    <KeptHere token={token} side={side} check={data?.kept_check ?? null} signer={scope.signer ?? ''} name={name || (scope.signer ?? '')} setName={setName} readonly={ro.readonly} t={t} onChanged={load} /></>;
  return <>
    <ClientHeader lang={lang} onLang={chooseLang} />
    <main id="content" tabIndex={-1} lang={lang} data-client-page="" className={'review-shell ' + styles.shell} aria-busy={!scope && !problem} style={brandInk.rule ? {['--brand-accent' as string]: brandInk.rule} : undefined}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the owner logo is small, fixed-height and content-addressed; next/image adds nothing */}
      {brand && (brand.logo_url || brand.name) && <div className={'client-brand no-print' + (brand.color ? ' has-accent' : '')}>{brand.logo_url ? <img src={brand.logo_url} alt={brand.name || 'Logo'} height={40} /> : <strong style={brandInk.text ? {color: brandInk.text} : undefined}>{brand.name}</strong>}{brand.logo_url && brand.name && <span className="quiet">{brand.name}</span>}</div>}
      {!scope && !problem && (early ? <>
        <p className="eyebrow no-print">{t('page.eyebrow', {version: early.version})}</p>
        <p className="quiet asked no-print">{early.sender ? t('page.askedBy', {name: early.sender}) : t('page.asked')}</p>
        <ScopeDocument scope={early.content} version={early.version} t={t} />
        <div className="editor no-print"><Skeleton lines={3} label={t('page.loading')} /></div>
      </> : <div className="paper"><Skeleton lines={7} label={t('page.loading')} /></div>)}
      {problem && <LinkProblem problem={problem} t={t} timeZone={timeZone} onRetry={() => { setProblem(null); load().catch(e => setProblem(problemOf(e))); }} />}
      {scope && !problem && <>
        <ClosedBanner info={ro} t={t} timeZone={timeZone} />
        {data?.own && !ro.readonly && <OwnBanner t={t} />}
        {newerVersion && !inForce && <NewerBanner version={newerVersion} url={newer?.url ?? data?.newer_url ?? null} t={t} hasDraft={!!comment.trim()} />}
        {waitingVersion !== null && !ro.readonly && <WaitingBanner version={waitingVersion} url={data?.newer_url ?? null} t={t} />}
        {outcomeCard && <div className={'no-print ' + styles.outcome}>{outcomeCard}</div>}
        {ledger && inForce && <ClientChanges token={token} scope={scope} ledger={ledger} check={check} onChanged={load} identity={identity} t={t} readonly={ro.readonly} />}
        {sentToMe && <PaymentsSent token={token} scope={scope.content} entries={sentToMe} identity={data?.answer_check ?? null} signer={scope.signer ?? ''} readonly={ro.readonly} t={t} onChanged={load} />}
        {scope.status === 'pending' && <><p className="eyebrow no-print">{t('page.eyebrow', {version: scope.version})}</p>
        {!replaced && !ro.readonly && !data?.replaces && <p className="quiet asked no-print" data-testid="asked-to-agree">{data?.sender ? t('page.askedBy', {name: data.sender}) : t('page.asked')}</p>}</>}
        {scope.status !== 'pending' && sideFirst && sideParts}
        <ScopeDocument scope={sheet?.scope ?? scope.content} now={sheet?.now} version={scope.version} status={scope.status} t={t} />
        {data?.previous && <ScopeDiff previous={data.previous} current={scope.content} title={t('page.changesFrom', {version: data.previous_version ?? scope.version - 1})} t={t} />}
        {scope.status === 'pending' && sideParts}
        {(replaced || scope.status === 'pending') && decision}
        {/* P3: deposit and invoices side by side when both are shown (two-col stacks on phones). */}
        <div className={deposit && ledger?.invoices?.length ? 'two-col money-cols' : undefined}>
        {deposit && <section className="editor no-print deposit-box" id="pay-deposit" tabIndex={-1} aria-labelledby="h-deposit"><h2 id="h-deposit">{t('deposit.title')}</h2>
          {deposit.paid ? <p className="chain ok" role="status">{t('deposit.received', {amount: formatMoney(deposit.paid.amount, deposit.paid.currency)})}{deposit.paid.paid_on ? t('deposit.receivedOn', {date: formatDay(deposit.paid.paid_on, t.lang)}) : deposit.paid.paid_at ? t('deposit.receivedOn', {date: formatInZone(deposit.paid.paid_at, timeZone, t.lang)}) : ''}</p>
            : recordedPaid >= deposit.amount ? <p className="chain ok" role="status">{t('deposit.covered', {amount: formatMoney(recordedPaid, deposit.currency)})}</p>
              : <><p className="quiet section-gap">{t('deposit.asks', {pct: deposit.pct})} <strong>{formatMoney(deposit.amount, deposit.currency)}</strong></p>
                {!ro.readonly && !payFilled && (deposit.enabled ? <button className="primary" disabled={paying} aria-busy={paying || undefined} aria-describedby="deposit-help" onClick={payDeposit}>{paying ? t('deposit.opening') : t('deposit.pay', {amount: formatMoney(deposit.amount, deposit.currency)})}</button> : <p className="fine" role="note">{t('deposit.offline')}</p>)}
              </>}
          <p className="fine sr-only" id="deposit-help">{t('deposit.help')}</p><p className="fine" role="status" aria-live="polite">{depositNote || (returned ? t(returned === 'ok' ? 'deposit.returnOk' : 'deposit.returnCancel') : '')}</p></section>}
        {!!ledger?.invoices?.length && <section className="editor no-print" aria-labelledby="h-invoices" id="h-invoices"><h2>{t('invoices.title')}</h2>
          <ul className="receipt-list payment-list">{ledger.invoices.map(i => <li key={i.seq}><span><strong>{i.number}</strong> · {formatMoney(i.amount, i.currency)} · {t('invoices.due', {date: formatDay(i.due, t.lang)})} · <span className={i.overdue ? 'warn-text' : i.status === 'paid' ? 'ok-text' : ''}>{i.status === 'paid' ? t('invoices.paid') : i.overdue ? t('invoices.overdue') : i.status === 'part' ? t('invoices.partOpen', {amount: formatMoney(i.open, i.currency)}) : t('invoices.open')}</span>{(i as InvoiceShown).tds?.net_receivable !== undefined && <> · <span data-testid="invoice-net-tds">{t('invoices.netTds', {amount: formatMoney((i as InvoiceShown).tds?.net_receivable ?? 0, i.currency)})}</span></>}{i.open > 0 && (i.billed_open ?? 0) > i.open + 0.05 && <span className="fine block" data-testid="invoice-lowered">{t('invoices.lowered', {amount: formatMoney(i.open, i.currency)})}</span>}</span>
            <span className="pay-actions">{!ro.readonly && !payFilled && i.open > 0 && ledger.online_payments && <button className="secondary" disabled={payingInvoice !== null} aria-busy={payingInvoice === i.seq || undefined} onClick={() => void payInvoice(i.seq, i.number)}>{payingInvoice === i.seq ? t('deposit.opening') : t('invoices.pay', {amount: formatMoney(i.open, i.currency)})}<span className="sr-only">{t('invoices.payFor', {number: i.number})}</span></button>}<a className="help-link" href={`/api/review/${token}/invoices/${i.seq}`} download>{t('invoices.pdf')}<span className="sr-only">{t('invoices.pdfOf', {number: i.number})}</span></a></span></li>)}</ul>
          <p className="fine" role="status" aria-live="polite">{invoiceNote}</p><p className="fine">{t('invoices.note')}</p></section>}
        </div>
        {/* WS-04 PayBlock: one mount; it lists every open target itself (deposit, invoices, balance) and preselects the most urgent. */}
        {!ro.readonly && inForce && !senderPays(scope.content) && <SlotOr name="pay-block" onFilled={setPayFilled}><PayBlock token={token} lang={lang} signer={scope.signer ?? ''} {...(depositDue ? {purpose: 'deposit' as const} : openInvoice ? {purpose: 'invoice' as const, seq: openInvoice.seq} : {})} onPaid={load} /></SlotOr>}
        {!ro.readonly && cosign && inForce && <Countersign t={t} state={cosign} timeZone={timeZone} />}
        {ledger && <Deliveries token={token} scope={scope.content} entries={ledger.entries.filter(e => e.baseline_version === scope.version)} identity={data?.answer_check ?? null} signer={scope.signer ?? ''} readonly={ro.readonly} t={t} onChanged={load} />}
        {scope.status !== 'pending' && !sideFirst && sideParts}
        {ledger && <AgreementView token={token} scope={scope} ledger={ledger} check={check} timeZone={timeZone} t={t} />}
        {sheet && <details className="more no-print" data-testid="first-approved"><summary>{t('page.firstApproved', {version: scope.version})}</summary><ScopeDocument scope={scope.content} version={scope.version} status={scope.status} t={t} heading="h2" /></details>}
        {!replaced && scope.status !== 'pending' && decision}
        <div className="actions section-gap no-print">
          {scope.status !== 'pending' && scope.decided && <a className="primary" href={`/api/review/${token}/receipt?tz=${encodeURIComponent(timeZone)}`} download>{t('actions.receipt')}</a>}
          {scope.status !== 'pending' && scope.decided && <a className="secondary" href={`/api/review/${token}/record`} download aria-describedby="record-file-help">{t('actions.record')}</a>}
          {ledger && inForce && <a className="secondary" href={`/api/review/${token}/statement?tz=${encodeURIComponent(timeZone)}`} download>{t('actions.statement')}</a>}
          <button className="secondary" onClick={() => window.print()}>{t('actions.print')}</button>
          <Link prefetch={false} className="help-link" href="/">{t('actions.create')}</Link>
        </div>
        {scope.status !== 'pending' && scope.decided && <p className="fine no-print" id="record-file-help">{t('actions.recordHelp')}</p>}
      </>}
    </main>
    <ClientFooter t={t} />
  </>;
}
