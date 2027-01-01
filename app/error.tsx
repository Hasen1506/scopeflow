'use client';
import Link from 'next/link';
import {useEffect, useSyncExternalStore} from 'react';
import {LOOK_STRINGS} from '@/lib/i18n/look-strings';
import {isClientPath} from '@/lib/theme';
import {useAppLang} from './components/app-lang-provider';

const noop = () => () => {};
/** A11Y-05: a page that broke says so and offers to try again. The header may be what broke, so it is not here. */
export default function PageError({error}: {error: Error & {digest?: string}}) {
  const t = LOOK_STRINGS[useAppLang().lang];
  const pathname = useSyncExternalStore(noop, () => location.pathname, () => '');
  useEffect(() => { console.error(error); }, [error]);
  // A fresh load also mends a page left open while a new version went out.
  return <main id="content" tabIndex={-1} className="review-shell"><section className="editor" role="alert">
    <h1>{t.errTitle}</h1>
    <p className="section-gap">{t.errBody}</p>
    {error.digest && <p className="fine">{t.errCode.replace('{code}', error.digest)}</p>}
    <div className="actions section-gap"><button type="button" className="primary" onClick={() => location.reload()}>{t.errAgain}</button>{pathname && !isClientPath(pathname) && <Link className="secondary" href="/">{t.errHome}</Link>}<Link className="help-link" href="/support">{t.footHelp}</Link></div>
  </section></main>;
}
