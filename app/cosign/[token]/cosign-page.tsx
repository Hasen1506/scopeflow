'use client';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {api, Skeleton} from '@/app/ui-core';
import type {Scope} from '@/lib/scope';
import {formatInZone} from '@/lib/time';
import {LANG_STORAGE_KEY, isLang, pickLang, translator, type Lang} from '@/lib/i18n';
import {ScopeDocument} from '@/app/scope-document';
import {ClientHeader} from '@/app/review/[token]/client-header';
import {CosignForm} from '@/app/review/[token]/countersign';
import {EvidenceBlock, type RecordEvidence} from '@/app/review/[token]/evidence';

type Data = {
  role: {id: string; role: string; name: string | null};
  scope: {project_id: string; version: number; latest: number; in_force: number | null; content: Scope; status: string; signer: string | null; decided: string | null};
  cosign: null | {signer: string; signed: string; signature: string | null; verified_to: string | null};
  unverified?: boolean;
  identity_check: null | {method: string; channel: 'email' | 'sms' | 'whatsapp'; to: string};
  readonly: boolean; evidence: RecordEvidence | null; time_zone: string;
};

/** H1: a countersigning role's own page: the approved record, its evidence, and this role's signature, in the reader's language. */
export function CosignPage({token, queryLang = null, acceptLang = null}: {token: string; queryLang?: Lang | null; acceptLang?: Lang | null}) {
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState(''), [chosen, setChosen] = useState<Lang | null>(queryLang);
  const load = useCallback(async () => { setData(await api('/api/cosign/' + token)); }, [token]);
  useEffect(() => { let live = true; api('/api/cosign/' + token).then(d => { if (live) setData(d); }, e => { if (live) setError((e as Error).message); }); return () => { live = false; }; }, [token]);
  useEffect(() => { if (queryLang) return; try { const s = localStorage.getItem(LANG_STORAGE_KEY); if (isLang(s)) queueMicrotask(() => setChosen(s)); } catch { /* storage blocked */ } }, [queryLang]);
  const lang = pickLang({query: chosen, scope: data?.scope.content.language, accept: acceptLang ?? undefined}), t = useMemo(() => translator(lang), [lang]);
  const choose = (next: Lang) => { setChosen(next); try { localStorage.setItem(LANG_STORAGE_KEY, next); } catch { /* storage blocked */ } };
  const tz = data?.time_zone ?? 'UTC', role = data?.role.role ?? '';
  return <><ClientHeader lang={lang} onLang={choose} /><main id="content" tabIndex={-1} lang={lang} className="review-shell" aria-busy={!data && !error}>
    {error && <div className="error" role="alert">{error}</div>}
    {!data && !error && <div className="paper"><Skeleton lines={7} label={t('page.loading')} /></div>}
    {data && <>
      <p className="eyebrow">{t('cosign.eyebrow', {role: role.toUpperCase(), version: data.scope.version})}</p>
      <ScopeDocument scope={data.scope.content} version={data.scope.version} status={data.scope.status} t={t} />
      {data.cosign
        ? <section className="editor" aria-live="polite"><h2>{t('cosign.done')}</h2><p className="chain ok" role="status" data-testid="cosign-done">{role}: {t('cosign.signed', {signer: data.cosign.signer})}{data.cosign.verified_to ? ` (${t('cosign.codeTo', {to: data.cosign.verified_to})})` : ''} · {formatInZone(data.cosign.signed, tz)}</p></section>
        : data.unverified
          ? <section className="editor"><h2>{t('cosign.badTitle')}</h2><p className="error" role="alert">{role}: {t('cosign.bad')} {t('cosign.badTell')}</p></section>
          : data.readonly || data.scope.status !== 'approved' || data.scope.version !== data.scope.in_force
          ? <section className="editor"><p className="quiet">{t('cosign.closed')}</p></section>
          : <CosignForm token={token} content={data.scope.content} version={data.scope.version} role={data.role} approvedBy={data.scope.signer ?? t('doc.yourClient')} timeZone={tz} identity={data.identity_check} onSigned={() => { void load(); }} t={t} />}
      {data.evidence && <EvidenceBlock evidence={data.evidence} t={t} />}
    </>}
  </main></>;
}
