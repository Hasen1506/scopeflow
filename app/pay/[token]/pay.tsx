'use client';
// The "how to pay" page on its own link. It is the client's page, so it has the client's header (no
// owner navigation) and speaks the client's language, chosen the same way as on the review page.
import {useEffect, useMemo, useState} from 'react';
import PayBlock from '../../components/slots/pay-block';
import {ClientHeader} from '../../review/[token]/client-header';
import {LANG_STORAGE_KEY, isLang, pickLang, translator, type Lang} from '@/lib/i18n';

export default function Pay({token, queryLang, acceptLang}: {token: string; queryLang: Lang | null; acceptLang: Lang | null}) {
  const [chosen, setChosen] = useState<Lang | null>(queryLang);
  useEffect(() => { if (queryLang) return; try { const s = localStorage.getItem(LANG_STORAGE_KEY); if (isLang(s)) queueMicrotask(() => setChosen(s)); } catch { /* storage blocked */ } }, [queryLang]);
  const lang = pickLang({query: chosen, accept: acceptLang ?? undefined}), t = useMemo(() => translator(lang), [lang]);
  const choose = (next: Lang) => { setChosen(next); try { localStorage.setItem(LANG_STORAGE_KEY, next); } catch { /* storage blocked */ } };
  return <>
    <ClientHeader lang={lang} onLang={choose} />
    <main id="content" tabIndex={-1} className="review-shell" lang={lang}>
      <PayBlock token={token} lang={lang} />
      <p className="fine section-gap"><a className="help-link" href={`/review/${token}?lang=${lang}`}>{t('pay.seeAgreement')}</a></p>
    </main>
  </>;
}
