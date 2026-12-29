'use client';
import {useCallback, useEffect, useState} from 'react';
import {toast} from '../toast';
import {api, post, type ApiError} from '../ui-core';
import {formatMoney} from '@/lib/scope';
import {fromMinor} from '@/lib/minor';
import {useWords} from './words';
import s from './look.module.css';

export type Claim = {id: string; project_id: string; amount_minor: number; currency: string; method: string; utr: string; payer_name: string | null; title: string; client: string; created: string};

export const claimAmount = (c: Claim) => formatMoney(fromMinor(c.amount_minor, c.currency), c.currency);

/** Payments people say they made, waiting for you to look in your bank. */
export function useClaims(on: boolean) {
  const [claims, setClaims] = useState<Claim[]>([]);
  const load = useCallback(async () => { try { setClaims((await api('/api/payments/claims')).claims); } catch { /* the figures of the agreement still say it */ } }, []);
  useEffect(() => { if (on) queueMicrotask(() => void load()); }, [on, load]);
  return {claims: on ? claims : [], load};
}

/**
 * One claim. Either answer asks once more and names the amount, because it goes on a record that neither
 * side can take back. A reference already on the record is asked about, so one transfer never counts twice.
 */
export function ClaimAnswer({claim: c, onDone}: {claim: Claim; onDone: () => void}) {
  const {t, fill} = useWords(), v = {who: c.client, amount: claimAmount(c)};
  const [ask, setAsk] = useState<'confirm' | 'reject' | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [twin, setTwin] = useState<{seq: number; text: string} | null>(null);
  const send = async (body: object, done: string) => {
    setBusy(true); setError('');
    try { await api('/api/payments/claims/' + c.id, post(body)); toast.success(done); onDone(); }
    catch (e) {
      const x = e as ApiError;
      if (x.code === 'duplicate_reference' && x.data?.seq) setTwin({seq: Number(x.data.seq), text: x.message}); else setError(x.message);
    } finally { setBusy(false); }
  };
  const recorded = fill(t.recorded, v);
  return (
    <div className={s.answer} data-testid="claim">
      {twin ? <><p role="status">{twin.text}</p><div className={s.acts}><button type="button" className={s.fill} disabled={busy} onClick={() => void send({action: 'confirm', same_as: twin.seq}, recorded)}>{t.same}</button><button type="button" className={s.line} disabled={busy} onClick={() => void send({action: 'confirm', confirm_duplicate: true}, recorded)}>{t.another}</button></div></>
        : ask ? <><p role="status">{fill(ask === 'confirm' ? t.arrivedSure : t.notSure, v)}</p><div className={s.acts}><button type="button" className={s.fill} disabled={busy} autoFocus onClick={() => void (ask === 'confirm' ? send({action: 'confirm'}, recorded) : send({action: 'reject'}, t.told))}>{fill(ask === 'confirm' ? t.arrivedDo : t.notDo, v)}</button><button type="button" className={s.line} disabled={busy} onClick={() => setAsk(null)}>{t.back}</button></div></>
          : <div className={s.acts}><button type="button" className={s.fill} onClick={() => setAsk('confirm')}>{t.arrived}</button><button type="button" className={s.line} onClick={() => setAsk('reject')}>{t.notArrived}</button></div>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
