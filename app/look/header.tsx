'use client';
import Link from 'next/link';
import {usePathname, useSearchParams} from 'next/navigation';
import {Plus} from 'lucide-react';
import {useAuth} from '@/lib/auth/client';
import ThemeSwitcher from '../components/slots/theme-switcher';
import {LangSwitcher} from '../components/app-lang-provider';
import {useAuthHint} from '../use-auth-hint';
import {TwoSlips} from './mark';
import {useWords} from './words';
import s from './look.module.css';

const PLACES = [['/', 'today'], ['/money', 'money'], ['/you', 'you']] as const;
/** On the workspace itself these switch without a new page. Until the workspace is there to answer (NL-31: a tap while it loads), and from anywhere else, they are ordinary links. */
const here = (path: string | null, event: string) => (e: React.MouseEvent) => { if (path === '/' && !e.metaKey && !e.ctrlKey && !e.shiftKey && !window.dispatchEvent(new Event(event, {cancelable: true}))) e.preventDefault(); };

/** Three places and one button. On a phone they sit at the thumb. */
export default function LookHeader() {
  const path = usePathname(), landing = useSearchParams().get('view') === 'landing', {t, strings} = useWords(), {user, loading} = useAuth(), hint = useAuthHint(), inside = !!user || (loading && hint);
  const at = (href: string) => (href === '/' ? path === '/' && !landing : path === href || !!path?.startsWith(href + '/')) ? 'page' as const : undefined;
  const places = PLACES.map(([href, key]) => <Link key={href} href={href} aria-current={at(href)} onClick={href === '/' ? here(path, 'scopeflow:home') : undefined}>{t[key]}</Link>);
  const add = (short = false) => <Link className={s.fill} href="/?new=1" onClick={here(path, 'scopeflow:new')}>{short ? <><Plus size={18} aria-hidden="true" />{t.addShort}</> : t.add}</Link>;
  return (
    <>
      <header className={s.top}>
        <Link className={s.brand + (inside ? '' : ' ' + s.tight)} href="/?view=landing" onClick={here(path, 'scopeflow:landing')} aria-label={t.homeName}><TwoSlips /><span>ContractLock</span></Link>
        {inside ? <><nav className={s.places} aria-label={t.main}>{places}</nav><span className={s.wide}>{add()}</span></>
          : <><nav className={s.places} aria-label={t.main}><Link href="/hub" aria-current={at('/hub')}>{strings.nav.toolLinks[0].title}</Link><Link href="/templates" aria-current={at('/templates')}>{strings.nav.templates}</Link></nav><span className={s.guest}><span className={s.longList}><LangSwitcher /></span><span className={s.shortList}><LangSwitcher compact /></span><span className={s.longList}><ThemeSwitcher /></span><Link className={s.line} href="/auth/sign-in">{t.signIn}</Link></span></>}
      </header>
      {inside && <nav className={s.thumb} aria-label={t.main}>{places}{add(true)}</nav>}
    </>
  );
}
