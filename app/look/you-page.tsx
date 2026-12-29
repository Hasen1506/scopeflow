'use client';
import Link from 'next/link';
import {useEffect, useState, type ReactNode} from 'react';
import {Header} from '../ui';
import {Skeleton, api} from '../ui-core';
import {useAuth} from '@/lib/auth/client';
import type {Profile} from '@/lib/profile';
import {LangSwitcher} from '../components/app-lang-provider';
import ThemeSwitcher, {switchLook, useNewLook} from '../components/slots/theme-switcher';
import {useSignOut} from '../sign-out';
import {useWords} from './words';
import s from './look.module.css';

type Account = {id: string; kind: string; status: string; public: {vpa?: string}};
/** What other people see from you, and the settings behind it. Each line leads to the form that changes it. */
export default function YouPage() {
  const {t, strings, fill} = useWords(), {user, loading} = useAuth(), newLook = useNewLook(), {ask, busy, dialog} = useSignOut();
  const [profile, setProfile] = useState<Profile | null>(null), [accounts, setAccounts] = useState<Account[]>([]), [error, setError] = useState('');
  useEffect(() => {
    if (!user) return;
    let live = true;
    // UX-14: when only the payment accounts cannot be read, the rest of the page still opens.
    const failed = (e: unknown) => { if (live) setError((e as Error).message); };
    api('/api/profile').then(p => { if (live) setProfile(p.profile); }, failed);
    api('/api/payment-accounts').then(a => { if (live) setAccounts(a.accounts.filter((x: Account) => x.status === 'active')); }, failed);
    return () => { live = false; };
  }, [user]);
  const ways = [profile?.payment_details?.trim(), ...accounts.map(a => a.kind === 'upi' ? 'UPI ' + (a.public.vpa ?? '') : a.kind.startsWith('stripe') ? 'Stripe' : 'Razorpay')].filter((x): x is string => !!x);
  const line = (title: string, body: ReactNode, href: string, act: string) => <li key={title}><div><h2>{title}</h2><div>{body}</div></div><Link className="secondary" href={href}>{act}<span className="sr-only">: {title}</span></Link></li>;
  return <><Header /><main className={s.page} id="content" tabIndex={-1}>
    <h1>{t.youTitle}</h1>
    {error && <p className="error" role="alert">{fill(t.cantLoad, {why: error})}</p>}
    {!user && !loading ? <div className={s.first}><p>{t.signInYou}</p><Link className={s.fill} href="/auth/sign-in?return_to=%2Fyou">{t.signIn}</Link></div>
      : !profile ? !error && <Skeleton lines={6} />
        : <>
          <p className={s.lead}>{t.youBody}</p>
          <ul className={s.settings}>
            {line(t.howPaid, <><p>{t.howPaidBody}</p>{ways.length ? ways.map((w, i) => <p key={i} className={s.value}>{w}</p>) : <p className={s.missing}>{t.noPaid}</p>}</>, '/payments', ways.length ? t.edit : t.set)}
            {line(t.nameOnIt, <><p>{t.nameOnItBody}</p><p className={profile.business_name ? s.value : s.missing}>{profile.business_name || t.noName}</p></>, '/account#h-business', profile.business_name ? t.edit : t.set)}
            {line(t.sure, <p>{t.sureBody}</p>, '/account#h-mode', t.edit)}
            {line(t.terms, <p>{t.termsBody}</p>, '/account#h-wording', t.edit)}
            <li><div><h2>{t.lookTitle}</h2><p>{newLook ? t.lookNow : t.lookNowOld}</p></div><div className={s.acts}><ThemeSwitcher /><button type="button" className="secondary" onClick={() => void switchLook()}>{newLook ? t.backOld : t.tryNew}</button></div></li>
            <li><div><h2>{t.language}</h2><p>{t.languageBody}</p></div><LangSwitcher /></li>
            {line(t.plan, <p>{t.planBody}</p>, '/plans', t.seePlans)}
            <li><div><h2>{t.account}</h2><p>{fill(t.accountBody, {email: user?.email ?? ''})}</p></div><div className={s.acts}><Link className="secondary" href="/account">{t.settings}</Link><button type="button" className="secondary" disabled={busy} onClick={ask}>{busy ? t.signingOut : t.signOut}</button></div></li>
          </ul>
          <section className={s.block}><h2>{t.tools}</h2><p className={s.lead}>{t.toolsBody}</p>
            <ul className={s.ways}>{['/hub', '/check', '/vault', '/events', '/msme-interest', '/verify'].map((href, i) => <li key={href}><Link href={href}><strong>{strings.nav.toolLinks[i].title}</strong><span>{strings.nav.toolLinks[i].hint}</span></Link></li>)}<li><Link href="/connect"><strong>{strings.nav.accountLinks[1].title}</strong><span>{strings.nav.accountLinks[1].hint}</span></Link></li><li><Link href="/support"><strong>{t.help}</strong></Link></li></ul>
          </section>
        </>}
  </main>{dialog}</>;
}
