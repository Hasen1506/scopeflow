'use client';
import {useState} from 'react';
import {PenLine} from 'lucide-react';
import type {Scope} from '@/lib/scope';
import {contentFingerprint} from '@/lib/evidence';
import {formatInZone} from '@/lib/time';
import {afterConsent} from '@/lib/a11y';
import {Checkbox} from '@/components/ui/checkbox';
import {api, post} from '@/app/ui-core';
import {sayError, tEn, type Translate} from '@/lib/i18n';
import {CodeNote, OtpGate, type CodeCheck} from './otp-gate';

export type CosignRole = {id: string; role: string; /** A countersignature is stored but its seal does not hold (LED-07). */ unverified?: boolean; cosign: null | {signer: string; signed: string; signature: string | null; seal?: string; verified_to?: string | null}};
export type CosignState = {roles: CosignRole[]; waiting: number; complete: boolean};

/** One role's state, in the reader's language. */
const signedLine = (r: CosignRole, timeZone: string, t: Translate) => r.role + ': ' + (r.cosign
  ? `${t('cosign.signed', {signer: r.cosign.signer})}${r.cosign.verified_to ? ` (${t('cosign.codeTo', {to: r.cosign.verified_to})})` : ''} · ${formatInZone(r.cosign.signed, timeZone, t.lang)}${r.cosign.seal === 'unsigned' ? ` · ${t('cosign.unsealed')}` : ''}`
  : t(r.unverified ? 'cosign.bad' : 'cosign.wait'));

/**
 * Countersignatures on the client's page (WS-07 mounts it). H1: roles never sign through the
 * client link; each role signs on its own link with a code to its own address. The client page
 * only shows who signed and where their code went.
 */
export function Countersign({state, timeZone, t = tEn}: {
  t?: Translate; state: CosignState; timeZone: string;
}) {
  return (
    <section className="editor no-print cosign-box" aria-labelledby="h-cosign">
      <h2 id="h-cosign"><PenLine size={18} aria-hidden="true" /> {t('cosign.title')}</h2>
      <p className="quiet section-gap">{t(state.complete ? 'cosign.complete' : 'cosign.waiting')}</p>
      <ul className="cosign-list">
        {state.roles.map(r => <li key={r.id} data-role={r.id}><span className={'tag ' + (r.cosign ? 'status-approved' : r.unverified ? 'status-changes_requested' : 'status-pending')}>{signedLine(r, timeZone, t)}</span></li>)}
      </ul>
    </section>
  );
}

/** One role signing on its own link (/cosign/<token>). */
export function CosignForm({token, content, version, role, approvedBy, timeZone, identity, onSigned, t}: {
  token: string; content: Scope; version: number; role: {id: string; role: string; name: string | null}; approvedBy: string; timeZone: string;
  identity: CodeCheck; onSigned: (result: {signer: string; signed: string; verified_to?: string | null}) => void; t: Translate;
}) {
  const [name, setName] = useState(role.name ?? ''), [checked, setChecked] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [asking, setAsking] = useState(false);
  async function sign(session = '') {
    setError('');
    if (name.trim().length < 2) return setError(t('cosign.errName'));
    if (!checked) return setError(t('cosign.errConsent'));
    if (identity && !session) return setAsking(true);
    setAsking(false); setBusy(true);
    try {
      const r = await api(`/api/cosign/${token}`, post({signer: name, acknowledged: true, content_sha256: await contentFingerprint(content), ...(session ? {otp_session: session} : {})}));
      onSigned(r.cosign);
    } catch (e) { setError(sayError(e, t)); } finally { setBusy(false); }
  }
  return (
    <section className="editor cosign-box" aria-labelledby="h-cosign-form">
      <h2 id="h-cosign-form"><PenLine size={18} aria-hidden="true" /> {t('cosign.as', {role: role.role})}</h2>
      <p className="quiet section-gap">{t('cosign.asked', {version, signer: approvedBy, zone: timeZone})}</p>
      <label>{t('decide.name')}<input autoComplete="name" maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label>
      <label className="consent"><Checkbox checked={checked} onCheckedChange={v => { setChecked(v === true); setError(e => afterConsent(e, t('cosign.errConsent'), v === true)); }} />{t('cosign.consent', {version, role: role.role})}</label>
      {error && <p className="error" role="alert">{error}</p>}
      {asking && identity ? <OtpGate t={t} token={token} check={identity} endpoint={`/api/cosign/${token}/otp`} onVerified={s => void sign(s)} onCancel={() => setAsking(false)} />
        : <><CodeNote check={identity} t={t} /><div className="actions"><button className="primary" disabled={busy} onClick={() => void sign()}>{busy ? t('cosign.signing') : t('cosign.press')}</button></div></>}
    </section>
  );
}
