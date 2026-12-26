'use client';
import {useState} from 'react';
import {Archive, Lock} from 'lucide-react';
import {api, post} from './ui';
import {useWork} from './use-work';
import {SavedNote, useSavedFlash} from './saved-status';

export type RetentionView = {retention_days: number | null; legal_hold: boolean; legal_hold_reason: string; legal_hold_set: string | null};

/** Per-project retention: its own period for client network details, and a legal hold that freezes the project. */
export function RetentionSettings({projectId, settings, timeZone, onChange}: {projectId: string; settings: RetentionView; timeZone: string | null; onChange: (s: RetentionView) => void}) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [reason, setReason] = useState(settings.legal_hold_reason);
  const {saved, flash, clear} = useSavedFlash(), {w, at} = useWork();
  async function patch(change: Partial<RetentionView>) {
    setBusy(true); setError(''); clear();
    try { const r = await api(`/api/scopes/${projectId}`, {...post(change), method: 'PATCH'}); onChange(r.project); setReason(r.project.legal_hold_reason ?? ''); flash(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <div className="section-gap" role="group" aria-labelledby="h-retention-project">
      <h4 className="h-sub" id="h-retention-project"><Archive size={15} aria-hidden="true" /> {w('How long details are kept')}</h4>
      <label>{w('Keep client network details on this project')}
        <select value={settings.retention_days ?? ''} disabled={busy || settings.legal_hold} onChange={e => void patch({retention_days: e.target.value === '' ? null : Number(e.target.value)})}>
          <option value="">{w('Account setting (Settings)')}</option>
          {[30, 90, 180, 365, 730, 1825].map(d => <option key={d} value={d}>{w('{n} days', {n: d})}</option>)}
        </select>
      </label>
      {settings.legal_hold
        ? <div className="muted-box" role="status"><strong><Lock size={14} aria-hidden="true" /> {settings.legal_hold_set ? w('On legal hold since {date}', {date: at(settings.legal_hold_set, timeZone ?? 'UTC')}) : w('On legal hold')}</strong><p className="fine">{w('Nothing on this project is redacted or deleted, and the project (and your account) cannot be deleted, until you lift the hold.')}{settings.legal_hold_reason ? ' ' + w('Note: {text}', {text: settings.legal_hold_reason}) : ''}</p><button className="secondary" disabled={busy} onClick={() => void patch({legal_hold: false})}>{w('Lift legal hold')}</button></div>
        : <details className="disclosure"><summary>{w('Legal hold')} <span className="quiet">· {w('for a dispute or a legal request')}</span></summary>
            <p className="fine">{w('A hold keeps everything on this project exactly as it is: nothing is redacted, no draft expires and nothing is deleted until you lift it.')}</p>
            <label>{w('Reason')} <span className="quiet">· {w('optional, only you see it')}</span><input maxLength={300} value={reason} onChange={e => setReason(e.target.value)} placeholder={w('e.g. Dispute about a payment')} /></label>
            <div className="actions"><button className="secondary" disabled={busy} onClick={() => void patch({legal_hold: true, legal_hold_reason: reason})}>{w('Place legal hold')}</button></div>
          </details>}
      <SavedNote saved={saved} />
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
