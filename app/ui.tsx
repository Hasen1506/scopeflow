'use client';
import {plural} from '@/lib/plural';
import {Menu,X} from 'lucide-react';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {toast} from 'sonner';
import ThemeSwitcher from './components/slots/theme-switcher';
import {LangSwitcher, useAppLang} from './components/app-lang-provider';
import {clearOnlyInThisBrowser,forgetOnSignOut,onlyInThisBrowser} from '@/lib/private-storage';
import {Dialog,DialogContent,DialogDescription,DialogTitle} from '@/components/ui/dialog';
import {leaveTo} from '@/lib/navigate';
import {useAuth} from '@/lib/auth/client';
import {Brand} from './ui-core';
import {NavMenu} from './nav-menu';
import {ScopeDocument} from './scope-document';
export * from './ui-core';
/** The agreement is the app; these stand beside it. Their names and hints are in lib/i18n/app-strings.ts, in this order. */
const TOOLS=['/hub','/check','/vault','/events','/msme-interest','/verify'],ACCOUNT=['/account','/connect','/plans'];
export function Header(){const path=usePathname();const {strings}=useAppLang();const {user,signOutUser}=useAuth();const signedEmail=user?.email??'';const isSignedIn=!!user;const menu=(hrefs:string[],names:{title:string;hint:string}[])=>hrefs.map((href,i)=>({href,...names[i]}));
 // Below ~720px the nav, Account menu and theme controls collapse behind one Menu button (aria-expanded;
 // Escape or a click outside closes it and returns focus to the button; a route change closes it).
 const [open,setOpen]=useState(false);const toggle=useRef<HTMLButtonElement>(null);const wrap=useRef<HTMLDivElement>(null);
 const [openedOn,setOpenedOn]=useState(path);if(open&&openedOn!==path){setOpen(false);setOpenedOn(path);}
 useEffect(()=>{if(!open)return;
  const close=(focus:boolean)=>{setOpen(false);if(focus)toggle.current?.focus();};
  const onKey=(e:KeyboardEvent)=>{if(e.key!=='Escape')return;const t=e.target as Element|null;if(t?.closest?.('[role=menu]')||document.querySelector('.account-menu'))return;close(true);};
  const onDown=(e:PointerEvent)=>{const t=e.target as Node;if(wrap.current?.contains(t)||toggle.current?.contains(t)||(t instanceof Element&&t.closest('.account-menu')))return;close(false);};
  document.addEventListener('keydown',onKey);document.addEventListener('pointerdown',onDown);
  return()=>{document.removeEventListener('keydown',onKey);document.removeEventListener('pointerdown',onDown);};},[open]);
 // On the workspace itself, "Projects" switches to the Projects home without a reload.
 // U4: one sign-out at a time; a failure says so instead of doing nothing.
 const [signingOut,setSigningOut]=useState(false);
 // TRU-05: drafts set aside and private notes exist only in this browser, so the person decides whether they stay.
 const [leaving,setLeaving]=useState<{drafts:number;notes:number}|null>(null);
 const askSignOut=()=>{let kept={drafts:0,notes:0};try{kept=onlyInThisBrowser(localStorage,user?.uid??null);}catch{/* storage unavailable */}if(kept.drafts||kept.notes)setLeaving(kept);else void signOut(false);};
 const signOut=async(clear:boolean)=>{if(signingOut)return;setSigningOut(true);try{const pending:Promise<unknown>[]=[];window.dispatchEvent(new CustomEvent('scopeflow:flush',{detail:pending}));await Promise.allSettled(pending);await signOutUser();forgetOnSignOut(user?.uid??null);if(clear)await clearOnlyInThisBrowser(user?.uid??null);/* A full page load, so nothing of this account stays in memory. */leaveTo('/auth/sign-in');}catch(e){toast.error(`Couldn’t sign out: ${(e as Error).message||'please try again.'}`);}finally{setSigningOut(false);}};
 const home=(e:React.MouseEvent)=>{if(path==='/'&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey){e.preventDefault();window.dispatchEvent(new Event('scopeflow:home'));}};
 const goLanding=(e:React.MouseEvent)=>{if(path==='/'&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey){e.preventDefault();window.dispatchEvent(new Event('scopeflow:landing'));}};
 return <header className={'topbar'+(open?' menu-open':'')}><Brand href="/?view=landing" onClick={goLanding}/><div className="order-2 ml-auto flex shrink-0 items-center gap-1.5 min-[1280px]:hidden"><span className="hidden min-[400px]:block"><LangSwitcher compact/></span><button ref={toggle} type="button" className="menu-toggle" aria-label={strings.nav.menu} aria-expanded={open} aria-controls="site-menu" onClick={()=>{setOpenedOn(path);setOpen(o=>!o);}}>{open?<X size={18} aria-hidden="true"/>:<Menu size={18} aria-hidden="true"/>}<span className="hidden sm:inline">{strings.nav.menu}</span></button></div><div className="nav-wrap" id="site-menu" ref={wrap} onClick={e=>{if(open&&(e.target as Element).closest?.('a'))setOpen(false);}}><nav className="navlinks" aria-label="Main">{isSignedIn&&<Link href="/" onClick={home} aria-current={path==='/'?'page':undefined}>{strings.nav.projects}</Link>}<Link href="/templates" aria-current={path?.startsWith('/templates')?'page':undefined}>{strings.nav.templates}</Link>
  <NavMenu name={strings.nav.tools} links={menu(TOOLS,strings.nav.toolLinks)} path={path}/>
  {isSignedIn&&<NavMenu name={strings.nav.account} links={menu(ACCOUNT,strings.nav.accountLinks)} path={path}>{signedEmail&&<div className="menu-who" role="presentation">{strings.nav.signedInAs}<b>{signedEmail}</b></div>}</NavMenu>}
  {isSignedIn?<button className="help-link" disabled={signingOut} aria-busy={signingOut||undefined} onClick={askSignOut}>{signingOut?strings.nav.signingOut:strings.nav.signOut}</button>:<Link href="/auth/sign-in" aria-current={path?.startsWith('/auth/')?'page':undefined}>{strings.nav.signIn}</Link>}</nav><div className="flex min-[400px]:hidden min-[1280px]:flex items-center gap-2"><LangSwitcher/></div><ThemeSwitcher/></div>
  <Dialog open={!!leaving} onOpenChange={o=>{if(!o&&!signingOut)setLeaving(null);}}><DialogContent>{leaving&&<><DialogTitle>Leave anything on this device?</DialogTitle><DialogDescription>{[leaving.drafts?plural('unsent draft',leaving.drafts):'',leaving.notes?plural('private record',leaving.notes):''].filter(Boolean).join(' and ')} {leaving.drafts+leaving.notes===1?'is':'are'} kept only in this browser, not in your account. On a shared computer, remove {leaving.drafts+leaving.notes===1?'it':'them'}: someone else could read {leaving.drafts+leaving.notes===1?'it':'them'}.</DialogDescription><div className="actions"><button type="button" className="primary" disabled={signingOut} onClick={()=>void signOut(false)}>Keep and sign out</button><button type="button" className="secondary danger" disabled={signingOut} onClick={()=>void signOut(true)}>Remove and sign out</button></div></>}</DialogContent></Dialog></header>;}
/** The owner's sheet: the same component the client reads, with its title below the page's own heading. */
export function Paper(p:Omit<React.ComponentProps<typeof ScopeDocument>,'heading'>){return <ScopeDocument status="draft" {...p} heading="h2"/>;}
