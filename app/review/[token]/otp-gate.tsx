'use client';
import {useCallback, useEffect, useId, useRef, useState} from 'react';
import {api, post, type ApiError} from '@/app/ui-core';
import {sayError, type Translate} from '@/lib/i18n';

export type CodeCheck = {method: string; to: string | null; channel?: 'email' | 'sms' | 'whatsapp'} | null;
const TITLE = {email: 'otp.titleEmail', sms: 'otp.titleSms', whatsapp: 'otp.titleWhatsapp'} as const;
const WHERE = {email: 'otp.whereEmail', sms: 'otp.whereSms', whatsapp: 'otp.whereWhatsapp'} as const;

/** The line above the buttons: pressing one sends a code, and where to. Nothing when no code is asked for. */
export function CodeNote({check, t}: {check: CodeCheck; t: Translate}) {
  return check ? <p className="fine" data-testid="code-note">{t('otp.willSend', {to: check.to ?? t(WHERE[check.channel ?? 'email'])})}</p> : null;
}

/**
 * PR B + M14: press first, code second. The form shows this in place of its buttons once one was pressed: the
 * code goes out at once, the sixth digit checks it, and `onVerified` records the answer that was pressed. A
 * verified code gives a short-lived session that backs exactly one record (bound to that step, used once).
 *
 * `endpoint` defaults to the client link's /api/review/<token>/otp; a countersigner's own link passes
 * /api/cosign/<token>/otp. `step` and `target` bind the code to one delivery, payment or change order.
 */
export function OtpGate({token, check, onVerified, onCancel, endpoint, target, step, t}: {
  token: string; check: NonNullable<CodeCheck>; onVerified: (session: string) => void; onCancel: () => void;
  endpoint?: string; target?: number | null; step?: 'delivery' | 'payment' | 'kept'; t: Translate;
}) {
  const channel = check.channel ?? 'email', path = endpoint ?? `/api/review/${token}/otp`, where = check.to ?? t(WHERE[channel]);
  const [ready, setReady] = useState(false), [code, setCode] = useState(''), [busy, setBusy] = useState<'send' | 'verify' | null>('send'), [error, setError] = useState(''), [note, setNote] = useState(''), [wait, setWait] = useState(0);
  const input = useRef<HTMLInputElement>(null), started = useRef(false);
  const uid = useId(), titleId = `otp-title-${uid}`, errorId = `otp-error-${uid}`;
  // M15: a cooldown between codes; the button says how long.
  useEffect(() => { if (wait <= 0) return; const id = setTimeout(() => setWait(s => s - 1), 1000); return () => clearTimeout(id); }, [wait]);
  // The field gets focus as soon as there is a code to type.
  useEffect(() => { if (ready) input.current?.focus(); }, [ready]);
  const send = useCallback(async () => {
    setBusy('send'); setError(''); setNote('');
    try { await api(path, post({action: 'send', ...(step ? {purpose: step} : {}), ...(target != null ? {target} : {})})); setCode(''); setReady(true); }
    catch (e) {
      const err = e as ApiError, retry = Number(err.data?.retry_after) || 0;
      if (retry) setWait(Math.min(900, retry));
      // Pressed again while the last code is still good: that code works, so the field opens for it.
      if (err.code === 'otp_cooldown') { setReady(true); setNote(t('otp.prior')); } else setError(sayError(err, t));
    } finally { setBusy(null); }
  }, [path, step, target, t]);
  useEffect(() => { if (started.current) return; started.current = true; queueMicrotask(() => { void send(); }); }, [send]);
  async function verify(value: string) {
    setBusy('verify'); setError('');
    try { const r = await api(path, post({action: 'verify', code: value})); onVerified(r.otp_session); }
    catch (e) { setError(sayError(e, t)); setBusy(null); requestAnimationFrame(() => input.current?.select()); }
  }
  return (
    <div className="muted-box otp-step no-print" role="group" aria-labelledby={titleId}>
      <strong id={titleId}>{t(TITLE[channel])}</strong>
      <p className="fine" role="status">{busy === 'send' ? t('otp.sending', {to: where}) : ready ? note || t('otp.sent', {to: where}) : ''}</p>
      {ready && <label>{t('otp.code')}<input ref={input} className="otp-code" inputMode="numeric" pattern="[0-9]*" autoComplete="one-time-code" maxLength={6} value={code} disabled={busy === 'verify'} aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined}
        onChange={e => { const v = e.target.value.replace(/\D/g, ''); setCode(v); setError(''); if (v.length === 6) void verify(v); }} /></label>}
      {error && <p className="error" role="alert" id={errorId}>{error}</p>}
      <div className="actions">{busy === 'verify' ? <span className="quiet" role="status">{t('otp.checking')}</span> : <>
        <button type="button" className="secondary" disabled={!!busy || wait > 0} onClick={() => void send()}>{wait > 0 ? t('otp.wait', {seconds: wait}) : t('otp.again')}</button>
        <button type="button" className="link-button" onClick={onCancel}>{t('otp.back')}</button></>}</div>
    </div>
  );
}
