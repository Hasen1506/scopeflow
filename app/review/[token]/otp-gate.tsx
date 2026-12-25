'use client';
import {useEffect, useId, useRef, useState} from 'react';
import {api, post} from '@/app/ui-core';
import {tEn, type Translate} from '@/lib/i18n';

/**
 * PR B + M14: the one-time code the creator can require before a decision, a change order or a
 * countersignature. A verified code yields a short-lived otp_session that backs exactly one record
 * (it is bound to that step and used once); the next step asks for a fresh code inline.
 *
 * `endpoint` defaults to the client link's /api/review/<token>/otp; a countersigner's own link
 * passes /api/cosign/<token>/otp. `target` binds a change-order code to one change order.
 */
const WORDS = {email: {where: 'otp.whereEmail', send: 'otp.sendEmail'}, sms: {where: 'otp.whereSms', send: 'otp.sendSms'}, whatsapp: {where: 'otp.whereWhatsapp', send: 'otp.sendWhatsapp'}} as const;
export function OtpGate({token, to, channel = 'email', session, onVerified, purpose, endpoint, target, step, t: tr = tEn}: {/** Binds the code to an answer about a delivery (the review link's other steps are inferred by the server). */ step?: 'delivery'; /** The reader's language; English when unset. */ t?: Translate; token: string; to: string | null; channel?: 'email' | 'sms' | 'whatsapp'; session: string; onVerified: (session: string, email: string) => void; purpose?: string; endpoint?: string; target?: number | null}) {
  const w = WORDS[channel] ?? WORDS.email, where = tr(w.where), what = purpose ?? tr('otp.decision');
  const path = endpoint ?? `/api/review/${token}/otp`;
  const [sent, setSent] = useState(''), [code, setCode] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [email, setEmail] = useState(''), [wait, setWait] = useState(0);
  // Accessibility: focus the code field as soon as a code is sent, and announce where it went.
  const input = useRef<HTMLInputElement>(null);
  // A2: more than one gate can be on a page (decision, change order, countersign): ids are unique per instance.
  const uid = useId(), titleId = `otp-title-${uid}`, errorElId = `otp-error-${uid}`;
  useEffect(() => { if (sent) input.current?.focus(); }, [sent]);
  // M15: a cooldown between codes; the button says how long.
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(s => s - 1), 1000); return () => clearTimeout(t); }, [wait]);
  async function send() {
    setError(''); setBusy(true);
    try { const r = await api(path, post({action: 'send', ...(step ? {purpose: step} : {}), ...(target != null ? {target} : {})})); setSent(r.to || where); setCode(''); }
    catch (e) { const err = e as Error & {data?: {retry_after?: number}}; setError(err.message); if (err.data?.retry_after) setWait(Math.min(900, Number(err.data.retry_after) || 0)); }
    finally { setBusy(false); }
  }
  async function verify() {
    setError(''); setBusy(true);
    try { const r = await api(path, post({action: 'verify', code})); setEmail(r.email || sent); onVerified(r.otp_session, r.email || sent); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  if (session) return <p className="chain ok" role="status">{tr(channel === 'email' ? 'otp.okEmail' : 'otp.okPhone', {purpose: what, to: email || sent || where})}</p>;
  const sendLabel = wait > 0 ? tr('otp.wait', {seconds: wait}) : null;
  return (
    <div className="muted-box otp-step" role="group" aria-labelledby={titleId}>
      <strong id={titleId}>{tr('otp.title')}</strong>
      <p className="fine">{tr('otp.body', {to: to ?? where, purpose: what})}</p>
      {!sent
        ? <button className="secondary" disabled={busy || wait > 0} aria-busy={busy || undefined} onClick={send}>{busy ? tr('otp.sending') : sendLabel ?? tr(w.send)}</button>
        : <>
          <p className="fine" role="status">{tr('otp.sent', {to: sent})}</p>
          <label>{tr('otp.code')}<input ref={input} inputMode="numeric" pattern="[0-9]*" autoComplete="one-time-code" maxLength={6} value={code} aria-invalid={error ? true : undefined} aria-describedby={error ? errorElId : undefined} onChange={e => { setCode(e.target.value.replace(/\D/g, '')); if (error) setError(''); /* A5: the error clears once the reader types again */ }} onKeyDown={e => { if (e.key === 'Enter' && code.length === 6 && !busy) void verify(); }} /></label>
          <div className="actions"><button className="primary" disabled={busy || code.length !== 6} onClick={verify}>{tr(busy ? 'otp.checking' : 'otp.verify')}</button><button className="secondary" disabled={busy || wait > 0} onClick={send}>{sendLabel ?? tr('otp.again')}</button></div>
        </>}
      {error && <p className="error" role="alert" id={errorElId}>{error}</p>}
    </div>
  );
}
