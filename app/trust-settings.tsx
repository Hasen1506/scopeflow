'use client';
import {phoneExample} from '@/lib/places';
import {usePlace} from '@/app/use-place';
import {useState} from 'react';
import {PenLine, Plus, ShieldCheck, Timer, X} from 'lucide-react';
import {LINK_EXPIRY_CHOICES} from '@/lib/link';
import {useWork} from './use-work';
import {api, post} from './ui';
import {SavedNote, useSavedFlash} from './saved-status';

export type OtpChannel = 'email' | 'sms' | 'whatsapp';
export type ProjectSettings = {
  require_otp: boolean; client_email: string; client_phone: string; otp_channel: OtpChannel;
  link_expiry_days: number | null; link_issued: string | null;
  cosigners: {id: string; role: string}[];
  retention_days?: number | null; legal_hold?: boolean; legal_hold_reason?: string; legal_hold_set?: string | null;
  /** MON-02: the currency every new version keeps, once money is on the record. */
  currency_fixed?: string | null;
};
export type CosignView = {cosigner_id: string; role: string; signer: string; signed: string};

const CHANNEL_LABEL: Record<OtpChannel, string> = {email: 'Email', sms: 'SMS', whatsapp: 'WhatsApp'};
const slug = (role: string) => role.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'role';

/**
 * Trust settings for one project, in the Approval step: an identity check before the client signs
 * (email, SMS or WhatsApp code), when the review link of an undecided version expires, and roles
 * that must countersign after approval.
 */
export function TrustSettings({projectId, settings, channels, pending, expires, cosigns, approved, timeZone, onChange}: {
  projectId: string; settings: ProjectSettings; channels: OtpChannel[]; pending: boolean; expires: string | null;
  cosigns: CosignView[]; approved: boolean; timeZone: string | null; onChange: (s: ProjectSettings) => void;
}) {
  const place = usePlace(), {w, say, at} = useWork();
  const [now] = useState(() => Date.now()), [busy, setBusy] = useState(false), [error, setError] = useState(''), [phone, setPhone] = useState(settings.client_phone), [role, setRole] = useState('');
  const {saved, flash, clear} = useSavedFlash();
  async function patch(change: Partial<ProjectSettings>) {
    setBusy(true); setError(''); clear();
    try { const r = await api(`/api/scopes/${projectId}`, {...post(change), method: 'PATCH'}); onChange(r.project); flash(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const channel = settings.otp_channel, needsPhone = channel !== 'email';
  const destinationMissing = needsPhone ? !settings.client_phone : !settings.client_email;
  const canDeliver = channels.includes(channel);
  const signedBy = new Map(cosigns.map(c => [c.cosigner_id, c]));
  return (
    <div className="trust-settings section-gap">
      <h4 className="h-sub"><ShieldCheck size={15} aria-hidden="true" /> {w('Identity and signing')}</h4>
      <label className="check-row">
        <input type="checkbox" checked={settings.require_otp} disabled={busy || (!settings.require_otp && (destinationMissing || !canDeliver))} onChange={e => patch({require_otp: e.target.checked})} />
        <span>{w('Confirm it’s your client with a one-time code')}
          <span className="fine block">{!canDeliver ? w('Unavailable: {how} delivery is not configured on this server.', {how: say(CHANNEL_LABEL[channel])}) : destinationMissing ? (needsPhone ? w('Save the client’s phone number and this turns on by itself: the code goes there.') : w('Save the client’s email and this turns on by itself: the code goes there.')) : w('They press Approve, type the 6 digits we send them, and it is done. The address the code went to is part of the signed record.')}</span>
        </span>
      </label>
      {channels.length > 1 || channel !== 'email' ? (
        <div className="two-col">
          <label>{w('Send the code by')}
            <select value={channel} disabled={busy} onChange={e => patch({otp_channel: e.target.value as OtpChannel})}>
              {(['email', 'sms', 'whatsapp'] as const).filter(c => channels.includes(c) || c === channel).map(c => <option key={c} value={c}>{say(CHANNEL_LABEL[c])}{channels.includes(c) ? '' : ` (${w('not configured')})`}</option>)}
            </select>
          </label>
          {needsPhone && <label>{w('Client phone')} <span className="quiet">· {w('international form')}</span>
            <span className="inline-field"><input inputMode="tel" autoComplete="off" placeholder={phoneExample(place.code)} value={phone} maxLength={16} onChange={e => setPhone(e.target.value.replace(/[^\d+]/g, ''))} />
              <button type="button" className="secondary" disabled={busy || phone === settings.client_phone} onClick={() => patch({client_phone: phone})}>{w('Save')}</button></span>
          </label>}
        </div>
      ) : null}
      <label className="section-gap"><span className="icon-label"><Timer size={14} aria-hidden="true" /> {w('Review link expiry')} <span className="quiet">· {w('only while the client has not decided')}</span></span>
        <select value={settings.link_expiry_days ?? ''} disabled={busy} onChange={e => patch({link_expiry_days: e.target.value ? Number(e.target.value) : null})}>
          <option value="">{w('Never expires')}</option>
          {LINK_EXPIRY_CHOICES.map(d => <option key={d} value={d}>{w('{n} days after it is shared', {n: d})}</option>)}
        </select>
      </label>
      {pending && expires && <p className="fine" role="note">{Date.parse(expires) <= now ? w('This link expired on {date}. Replace the review link to share a fresh one.', {date: at(expires, timeZone)}) : w('This link stops working on {date} unless the client decides first. Replacing the link starts a new period.', {date: at(expires, timeZone)})}</p>}
      <div className="section-gap">
        <span className="action-label icon-label"><PenLine size={14} aria-hidden="true" /> {w('Countersignatures')}</span>
        <p className="fine">{w('Roles that sign after the client approves, such as a finance approver. They sign on the same review link; the approval itself does not change.')}</p>
        {settings.cosigners.length > 0 && <ul className="cosign-list">
          {settings.cosigners.map(c => {
            const s = signedBy.get(c.id);
            return <li key={c.id}><strong>{c.role}</strong>{approved ? (s ? <span className="tag status-approved">{w('Signed by {who}', {who: s.signer})} · {at(s.signed, timeZone)}</span> : <span className="tag status-pending">{w('Waiting')}</span>) : null}
              {!s && <button type="button" className="link-button" disabled={busy} aria-label={w('Remove {item}', {item: c.role})} onClick={() => patch({cosigners: settings.cosigners.filter(x => x.id !== c.id)})}><X size={14} /></button>}</li>;
          })}
        </ul>}
        {settings.cosigners.length < 3 && <div className="inline-field">
          <input aria-label={w('Countersigning role')} placeholder={w('e.g. Finance approver')} maxLength={60} value={role} onChange={e => setRole(e.target.value)} />
          <button type="button" className="secondary" disabled={busy || role.trim().length < 2} onClick={() => { const base = slug(role); let id = base, n = 2; while (settings.cosigners.some(c => c.id === id)) id = `${base.slice(0, 21)}-${n++}`; void patch({cosigners: [...settings.cosigners, {id, role: role.trim()}]}).then(() => setRole('')); }}><Plus size={15} />{w('Add role')}</button>
        </div>}
      </div>
      <SavedNote saved={saved} label={w('Saved')} />
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
