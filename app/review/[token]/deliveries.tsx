'use client';
import {useState} from 'react';
import {deliveredAgain, deliveriesOf, paymentAnswers, type DeliveryView, type LedgerEntry, type PaymentAnswerView} from '@/lib/ledger';
import {afterConsent} from '@/lib/a11y';
import {formatDay} from '@/lib/time';
import {formatMoney, type Scope} from '@/lib/scope';
import {sayError, type Translate} from '@/lib/i18n';
import {Checkbox} from '@/components/ui/checkbox';
import {api, post} from '@/app/ui-core';
import {CodeNote, OtpGate, type CodeCheck} from './otp-gate';

type Shared = {token: string; /** Whoever approved the agreement: the name starts filled in. */ signer: string; scope: Scope; identity: CodeCheck; readonly: boolean; t: Translate; onChanged: () => Promise<void>};

/** AGR-05: what the creator says was delivered, and the client's own answer to it. Nothing when no delivery is recorded. */
export function Deliveries({entries, ...shared}: Shared & {entries: LedgerEntry[]}) {
  const all = deliveriesOf(entries);
  if (!all.length) return null;
  return (
    <section className="editor" aria-labelledby="h-delivery" id="delivery" data-testid="deliveries">
      <h2 id="h-delivery">{shared.t('delivery.title')}</h2>
      {[...all].reverse().map(d => <DeliveryCard key={d.seq + d.state} d={d} replaced={deliveredAgain(d, all)} {...shared} />)}
    </section>
  );
}

function DeliveryCard({d, token, signer, scope, identity, readonly, t, onChanged, replaced}: Shared & {d: DeliveryView; /** A later delivery took its place: this one keeps what was said, and asks nothing. */ replaced: boolean}) {
  const [name, setName] = useState(signer);
  const [comment, setComment] = useState('');
  const [checked, setChecked] = useState(false);
  // Press first, code second: the answer that was pressed waits here for its code.
  const [asking, setAsking] = useState<'accepted' | 'objected' | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const what = scope.milestones?.find(m => m.id === d.milestone_id)?.title ?? t('delivery.whole');
  async function answer(value: 'accepted' | 'objected', session = '') {
    setError('');
    if (name.trim().length < 2) return setError(t('co.errName'));
    if (value === 'accepted' && !checked) return setError(t('delivery.errConsent'));
    if (value === 'objected' && comment.trim().length < 3) return setError(t('delivery.errWhy'));
    if (identity && !session) return setAsking(value);
    setAsking(null); setBusy(true);
    try {
      await api(`/api/review/${token}/delivery`, post({delivery_seq: d.seq, answer: value, signer: name.trim(), comment: comment.trim(), delivered: d.delivered, ...(session ? {otp_session: session} : {})}));
      await onChanged();
    } catch (e) { setError(sayError(e, t)); } finally { setBusy(false); }
  }
  const errorId = `delivery-error-${d.seq}`;
  return (
    <div className="change-order" id={'delivery-' + d.seq}>
      <h3>{t('delivery.on', {what, date: formatDay(d.delivered, t.lang)})}</h3>
      {d.note && <p className="quiet">{d.note}</p>}
      {d.state === 'accepted' && <p className="chain ok" role="status">{t('delivery.accepted', {signer: d.by, date: formatDay(d.on, t.lang)})}</p>}
      {d.state === 'objected' && <p className="section-gap"><strong>{t('delivery.objected', {signer: d.by, date: formatDay(d.on, t.lang), reason: d.reason})}</strong></p>}
      {d.state !== 'accepted' && !(replaced && d.state === 'objected') && !readonly && <div className="no-print">
        <p className="section-gap">{d.state === 'objected' ? t('delivery.fixed') : d.state === 'recorded' ? t('delivery.recorded', {date: formatDay(d.on, t.lang)}) : t('delivery.ask')}</p>
        <label>{t('delivery.name')}<input autoComplete="name" maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label>
        <label>{t('delivery.comment')} <span className="quiet">{t('delivery.commentHint')}</span><textarea rows={2} maxLength={3000} value={comment} onChange={e => setComment(e.target.value)} /></label>
        <label className="consent"><Checkbox checked={checked} onCheckedChange={v => { setChecked(v === true); setError(e => afterConsent(e, t('delivery.errConsent'), v === true)); }} />{t('delivery.consent', {date: formatDay(d.delivered, t.lang)})}</label>
        {error && <p className="error" role="alert" id={errorId}>{error}</p>}
        {asking && identity ? <OtpGate t={t} token={token} check={identity} step="delivery" target={d.seq} onVerified={s => void answer(asking, s)} onCancel={() => setAsking(null)} /> : <><CodeNote check={identity} t={t} /><div className="actions">
          <button className="primary" disabled={busy} aria-describedby={error ? errorId : undefined} onClick={() => void answer('accepted')}>{busy ? t('decide.saving') : t('delivery.accept')}</button>
          <button className="secondary" disabled={busy} aria-describedby={error ? errorId : undefined} onClick={() => void answer('objected')}>{t('delivery.object')}</button>
        </div></>}
      </div>}
    </div>
  );
}

/** When the sender pays: every payment they recorded, and whether the reader says it arrived. */
export function PaymentsSent({entries, ...shared}: Shared & {entries: LedgerEntry[]}) {
  const all = paymentAnswers(entries), {t} = shared;
  if (!all.length) return null;
  return (
    <section className="editor" aria-labelledby="h-sent" id="sent" data-testid="payments-sent">
      <h2 id="h-sent">{t('sent.title')}</h2>
      <p className="quiet">{t('sent.intro')}</p>
      {[...all].reverse().map(p => <PaymentCard key={p.seq + p.state} p={p} {...shared} />)}
    </section>
  );
}

function PaymentCard({p, token, signer, scope, identity, readonly, t, onChanged}: Shared & {p: PaymentAnswerView}) {
  const [name, setName] = useState(p.by || signer), [note, setNote] = useState(''), [denying, setDenying] = useState(false);
  const [asking, setAsking] = useState<'arrived' | 'missing' | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  async function answer(value: 'arrived' | 'missing', session = '') {
    setError('');
    if (name.trim().length < 2) return setError(t('co.errName'));
    if (identity && !session) return setAsking(value);
    setAsking(null); setBusy(true);
    try {
      await api(`/api/review/${token}/payment-answer`, post({payment_seq: p.seq, answer: value, signer: name.trim(), note: value === 'missing' ? note.trim() : '', amount: p.amount, ...(session ? {otp_session: session} : {})}));
      await onChanged();
    } catch (e) { setError(sayError(e, t)); } finally { setBusy(false); }
  }
  return (
    <div className="change-order" id={'sent-' + p.seq}>
      <h3>{t('sent.line', {amount: formatMoney(p.amount, scope.currency), method: p.method, date: formatDay(p.received, t.lang)})}</h3>
      {p.reference && <p className="quiet">{t('sent.ref', {reference: p.reference})}</p>}
      {p.state === 'arrived' && <p className="chain ok" role="status">{t('sent.saidArrived', {signer: p.by, date: formatDay(p.on, t.lang)})}</p>}
      {p.state === 'missing' && <p className="section-gap"><strong>{t('sent.saidMissing', {signer: p.by, date: formatDay(p.on, t.lang)})}</strong>{p.note && <span className="quiet block">“{p.note}”</span>}</p>}
      {p.state !== 'arrived' && !readonly && <div className="no-print">
        {p.state === 'missing' && <p className="quiet">{t('sent.later')}</p>}
        <label>{t('delivery.name')}<input autoComplete="name" maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label>
        {denying && <label>{t('sent.note')}<textarea rows={2} maxLength={1000} value={note} autoFocus onChange={e => setNote(e.target.value)} /></label>}
        {error && <p className="error" role="alert">{error}</p>}
        {asking && identity ? <OtpGate t={t} token={token} check={identity} step="payment" target={p.seq} onVerified={s => void answer(asking, s)} onCancel={() => setAsking(null)} /> : <><CodeNote check={identity} t={t} /><div className="actions">{denying
          ? <><button className="primary" disabled={busy} onClick={() => void answer('missing')}>{busy ? t('decide.saving') : t('sent.missingSend')}</button><button type="button" className="secondary" onClick={() => { setDenying(false); setError(''); }}>{t('ask.cancel')}</button></>
          : <><button className="primary" disabled={busy} onClick={() => void answer('arrived')}>{busy ? t('decide.saving') : t('sent.arrived')}</button>{p.state !== 'missing' && <button className="secondary" disabled={busy} onClick={() => setDenying(true)}>{t('sent.missing')}</button>}</>}</div></>}
      </div>}
    </div>
  );
}
