'use client';
// Slot: ContactChange. Owner: WS-02 (implements it). Mounted by: WS-09 (workspace project settings).
// C5 (§6.2.3): once a version was sent the client contact is locked; this is the explicit two-step
// change. The old address is told, the change is a signed record in the client's timeline, and it
// needs a fresh sign-in (M16).
import {phoneExample} from '@/lib/places';
import {usePlace} from '@/app/use-place';
import {useState} from 'react';
import {api, post} from '@/app/ui';
import {useWork} from '@/app/use-work';
import styles from '../evidence/identity-slots.module.css';

export type ContactChangeProps = {
  projectId: string;
  /** Current contact, as GET /api/scopes/<id> returns it (owner view). */
  clientEmail: string; clientPhone: string;
  /** project.contact_locked from GET /api/scopes/<id>. */
  locked: boolean;
  onChanged?: () => void | Promise<void>;
};

export default function ContactChange({projectId, clientEmail, clientPhone, locked, onChanged}: ContactChangeProps) {
  const place = usePlace(), {w, rich} = useWork();
  const [field, setField] = useState<'email' | 'phone'>('email');
  const [value, setValue] = useState(''), [reason, setReason] = useState(''), [step, setStep] = useState<'edit' | 'confirm'>('edit');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [done, setDone] = useState('');
  const current = field === 'email' ? clientEmail : clientPhone;
  async function confirm() {
    setError(''); setBusy(true);
    try {
      const r = await api(`/api/scopes/${projectId}/contact-change`, post({[field]: value.trim(), reason: reason.trim(), confirm: true}));
      setDone([w('Changed.'), r.notice?.to && w('A notice went to the old address ({to}).', {to: r.notice.to}), w('The change is recorded and shown to your client.')].filter(Boolean).join(' '));
      setStep('edit'); setValue(''); setReason('');
      await onChanged?.();
    } catch (e) {
      const err = e as Error & {code?: string};
      setError(err.code === 'reauth_required' ? w('For your security, sign out and sign in again, then confirm within 10 minutes.') : err.message);
    } finally { setBusy(false); }
  }
  return (
    <section className={styles.panel} aria-labelledby="h-contact-change">
      <h3 id="h-contact-change">{w('Change client contact')}</h3>
      <p className={styles.locked}>{locked ? w('This project was already sent, so the address that codes and notices go to can only change here. The old address is told about the change.') : w('Not sent yet: you can still edit the contact in the scope, or change it here with a recorded notice.')}</p>
      {done && <p className="chain ok" role="status">{done}</p>}
      {step === 'edit' ? <>
        <label>{w('Change')}<select value={field} onChange={e => setField(e.target.value as 'email' | 'phone')}><option value="email">{w('Email')}</option><option value="phone">{w('Phone')}</option></select></label>
        <p className="fine">{current ? w('Now: {value}', {value: current}) : field === 'email' ? w('No client email yet.') : w('No client phone number yet.')}</p>
        <label>{field === 'email' ? w('New email') : w('New phone number')}<input value={value} onChange={e => setValue(e.target.value)} inputMode={field === 'phone' ? 'tel' : 'email'} placeholder={field === 'phone' ? phoneExample(place.code) : 'client@example.com'} /></label>
        <label>{w('Reason (the old address sees it)')}<input value={reason} maxLength={300} onChange={e => setReason(e.target.value)} /></label>
        <div className="actions"><button className="secondary" disabled={!value.trim() || reason.trim().length < 3} onClick={() => { setError(''); setStep('confirm'); }}>{w('Review change')}</button></div>
      </> : <>
        <p>{current ? rich('Change it from {old} to {new}?', {old: <strong>{current}</strong>, new: <strong>{value.trim()}</strong>}) : rich('Set it to {new}?', {new: <strong>{value.trim()}</strong>})} {current ? w('A notice goes to the old address now.') + ' ' : ''}{w('Later receipts show the new address as on file since today.')}</p>
        <div className="actions"><button className="primary" disabled={busy} onClick={confirm}>{busy ? w('Changing…') : w('Confirm change')}</button><button className="secondary" disabled={busy} onClick={() => setStep('edit')}>{w('Back')}</button></div>
      </>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
