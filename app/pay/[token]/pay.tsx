'use client';
// The "how to pay" page on its own link. It is the client's page, so it has the client's header (no
// owner navigation) and speaks the client's language, chosen the same way as on the review page.
import {dirOf} from '@/lib/i18n/core';
import {ClientFooter} from '@/app/review/[token]/client-footer';
import PayBlock from '../../components/slots/pay-block';
import {ClientHeader} from '../../review/[token]/client-header';
import {useClientLang} from '@/app/use-client-lang';
import type {FirstLang} from '@/lib/i18n/server';

export default function Pay({token, first}: {token: string; first: FirstLang}) {
  const {lang, t, choose} = useClientLang(first);
  return <>
    <ClientHeader lang={lang} onLang={choose} />
    <main id="content" tabIndex={-1} className="review-shell" lang={lang} dir={dirOf(lang)}>
      <PayBlock token={token} lang={lang} />
      <p className="fine section-gap"><a className="help-link" href={`/review/${token}?lang=${lang}`}>{t('pay.seeAgreement')}</a></p>
    </main>
    <ClientFooter t={t} />
  </>;
}
