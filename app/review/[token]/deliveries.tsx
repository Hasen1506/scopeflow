'use client';
import {useState} from 'react';
import {deliveriesOf, type DeliveryView, type LedgerEntry} from '@/lib/ledger';
import {afterConsent} from '@/lib/a11y';
import {formatDay} from '@/lib/time';
import type {Scope} from '@/lib/scope';
import type {Translate} from '@/lib/i18n';
import {Checkbox} from '@/components/ui/checkbox';
import {api, post} from '@/app/ui-core';
import {OtpGate} from './otp-gate';

type Identity = {method: string; to: string | null; channel?: 'email' | 'sms' | 'whatsapp'} | null;
type Shared = {token: string; /** Whoever approved the agreement: the name starts filled in. */ signer: string; scope: Scope; identity: Identity; readonly: boolean; t: Translate; onChanged: () => Promise<void>};

/** AGR-05: what the creator says was delivered, and the client's own answer to it. Nothing when no delivery is recorded. */
export function Deliveries({entries, ...shared}: Shared & {entries: LedgerEntry[]}) {
  const all = deliveriesOf(entries);
  if (!all.length) return null;
  return (
    <section className="editor" aria-labelledby="h-delivery" id="delivery" data-testid="deliveries">
      <h2 id="h-delivery">{shared.t('delivery.title')}</h2>
      {[...all].reverse().map(d => <DeliveryCard key={d.seq + d.state} d={d} {...shared} />)}
    </section>
  );
}

function DeliveryCard({d, token, signer, scope, identity, readonly, t, onChanged}: Shared & {d: DeliveryView}) {
  const [name, setName] = useState(signer);
  const [comment, setComment] = useState('');
  const [checked, setChecked] = useState(false);
  const [session, setSession] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const what = scope.milestones?.find(m => m.id === d.milestone_id)?.title ?? t('delivery.whole');
  async function answer(value: 'accepted' | 'objected') {
    setError('');
    if (name.trim().length < 2) return setError(t('co.errName'));
    if (value === 'accepted' && !checked) return setError(t('delivery.errConsent'));
    if (value === 'objected' && comment.trim().length < 3) return setError(t('delivery.errWhy'));
    if (identity && !session) return setError(t('co.errCode'));
    setBusy(true);
    try {
      await api(`/api/review/${token}/delivery`, post({delivery_seq: d.seq, answer: value, signer: name.trim(), comment: comment.trim(), delivered: d.delivered, ...(session ? {otp_session: session} : {})}));
      await onChanged();
    } catch (e) { setError((e as Error).message); setSession(''); } finally { setBusy(false); }
  }
  const errorId = `delivery-error-${d.seq}`;
  return (
    <div className="change-order" id={'delivery-' + d.seq}>
      <h3>{t('delivery.on', {what, date: formatDay(d.delivered)})}</h3>
      {d.note && <p className="quiet">{d.note}</p>}
      {d.state === 'accepted' && <p className="chain ok" role="status">{t('delivery.accepted', {signer: d.by, date: formatDay(d.on)})}</p>}
      {d.state === 'objected' && <p className="section-gap"><strong>{t('delivery.objected', {signer: d.by, date: formatDay(d.on), reason: d.reason})}</strong></p>}
      {d.state !== 'accepted' && !readonly && <div className="no-print">
        <p className="section-gap">{d.state === 'objected' ? t('delivery.fixed') : d.state === 'recorded' ? t('delivery.recorded', {date: formatDay(d.on)}) : t('delivery.ask')}</p>
        {identity && <OtpGate t={t} token={token} to={identity.to} channel={identity.channel} session={session} onVerified={setSession} purpose={t('delivery.otp')} step="delivery" />}
        <label>{t('delivery.name')}<input autoComplete="name" maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label>
        <label>{t('delivery.comment')} <span className="quiet">{t('delivery.commentHint')}</span><textarea rows={2} maxLength={3000} value={comment} onChange={e => setComment(e.target.value)} /></label>
        <label className="consent"><Checkbox checked={checked} onCheckedChange={v => { setChecked(v === true); setError(e => afterConsent(e, t('delivery.errConsent'), v === true)); }} />{t('delivery.consent', {date: formatDay(d.delivered)})}</label>
        {error && <p className="error" role="alert" id={errorId}>{error}</p>}
        <div className="actions">
          <button className="primary" disabled={busy || (!!identity && !session)} aria-describedby={error ? errorId : undefined} onClick={() => void answer('accepted')}>{busy ? t('decide.saving') : t('delivery.accept')}</button>
          <button className="secondary" disabled={busy || (!!identity && !session)} aria-describedby={error ? errorId : undefined} onClick={() => void answer('objected')}>{t('delivery.object')}</button>
        </div>
      </div>}
    </div>
  );
}
