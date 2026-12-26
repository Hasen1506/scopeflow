/* eslint-disable @next/next/no-img-element -- decorative art is pre-optimised WebP with fixed dimensions; next/image adds nothing here */
import Link from 'next/link';
import {Brand} from '@/app/ui-core';
import type {Translate} from '@/lib/i18n';

/** The end of every page a client opens from a link: what ContractLock is, how to check a record, help and the legal pages. */
export function ClientFooter({t}: {t: Translate}) {
  return (
    <footer className="site-footer is-client no-print" lang={t.lang}>
      <div className="footer-band">
        <div className="footer-inner">
          <div className="footer-brand"><Brand prefetch={false} beta={false} /><p className="tagline">{t('foot.tagline')}</p></div>
          <nav aria-label={t('foot.nav')}>
            <Link prefetch={false} href="/verify">{t('foot.verify')}</Link><Link prefetch={false} href="/reviewer-guide">{t('foot.how')}</Link><Link prefetch={false} href="/support">{t('foot.help')}</Link><Link prefetch={false} href="/privacy">{t('foot.privacy')}</Link><Link prefetch={false} href="/terms">{t('foot.terms')}</Link>
          </nav>
        </div>
      </div>
      <img className="footer-art" src="/art/survey-valley-1600.webp" srcSet="/art/survey-valley-800.webp 800w, /art/survey-valley-1600.webp 1600w" sizes="100vw" alt="" width={1600} height={522} loading="lazy" decoding="async" />
    </footer>
  );
}
