'use client';
import Link from 'next/link';
import {useSearchParams} from 'next/navigation';
import {useCallback, useEffect, useRef, useState} from 'react';
import {Skeleton} from '../ui-core';
import {Upkeep} from '../workspace/upkeep';
import type {Ws} from '../workspace/state';
import type {Card} from '../workspace/home-cards';
import {useClaims} from './claims';
import {Project, tabOf, type TabId} from './project';
import {Start} from './start';
import {Today} from './today';
import {Word} from '../use-work';
import {useWords} from './words';
import s from './look.module.css';

/** What the address asks for. The first look opens ?project= too, so a link kept anywhere works in both. */
const read = (q: Pick<URLSearchParams, 'get' | 'has'> = new URLSearchParams(location.search)) => ({project: q.get('project'), tab: tabOf(q.get('tab')), start: q.get('new') === '1', busy: ['template', 'guided', 'draft', 'view'].some(k => q.has(k))});

/** The new look of the workspace: the same state (useWorkspace) and the same forms, arranged by whose turn it is. */
export default function LookShell({w, waiting, error}: {w: Ws; waiting: boolean; error: string | null}) {
  const {t, strings} = useWords(), signedIn = w.signedIn || !!w.fbUser, ready = !waiting && !w.loading;
  // From another page the address bar is one step behind the first render; the router's own copy is not.
  const asked = read(useSearchParams()), [start, setStart] = useState(asked.start), [tab, setTab] = useState<TabId>(asked.tab);
  // NL-31: a tap on New while this was still loading goes through the router, and can arrive after this is on the screen.
  const [seen, setSeen] = useState(asked.start);
  if (asked.start !== seen) { setSeen(asked.start); if (asked.start) setStart(true); }
  const {claims, load} = useClaims(w.signedIn);
  const {goHome, select, scopes, active, loadOverview, setLedgerReload} = w;
  const inProject = w.tab === 'project' && !start;

  // The address follows what is open, so Back, a reload and a copied link do what people expect.
  const settled = useRef(false);
  const want = start ? '/?new=1' : inProject && active ? `/?project=${active.project_id}${tab === 'agreement' ? '' : '&tab=' + tab}` : '/';
  useEffect(() => {
    if (!ready) return;
    const now = read();
    if (!settled.current && (now.busy || (now.project && now.project !== active?.project_id && !w.linkProblem))) return;
    settled.current = true;
    if (location.pathname + location.search === want) return;
    const same = active && now.project === active.project_id && inProject;
    window.history[same ? 'replaceState' : 'pushState'](null, '', want);
  }, [ready, want, active, inProject, w.linkProblem]);
  const back = useRef(() => {});
  useEffect(() => { back.current = () => { const to = read(); if (to.busy) return; setStart(to.start); setTab(to.tab); if (to.start) return; if (!to.project) goHome(); else if (to.project !== active?.project_id || !inProject) { const found = scopes.find(x => x.project_id === to.project); if (found) void select(found); } }; });
  useEffect(() => {
    const home = (e: Event) => { e.preventDefault(); setStart(false); }, fresh = (e: Event) => { e.preventDefault(); setStart(true); window.scrollTo({top: 0}); }, pop = () => back.current();
    window.addEventListener('scopeflow:home', home); window.addEventListener('scopeflow:landing', home); window.addEventListener('scopeflow:new', fresh); window.addEventListener('popstate', pop);
    return () => { window.removeEventListener('scopeflow:home', home); window.removeEventListener('scopeflow:landing', home); window.removeEventListener('scopeflow:new', fresh); window.removeEventListener('popstate', pop); };
  }, []);

  const open = (c: Card, to: string = 'agreement', then?: 'revise' | 'change_order') => { setTab(tabOf(to)); void select(c.s, then); };
  const answered = useCallback(() => { void load(); void loadOverview(); setLedgerReload(n => n + 1); }, [load, loadOverview, setLedgerReload]);
  const notes = <>
    {!signedIn && ready && <div className={s.note} role="note"><p><b>{strings.editor.tryBannerBold}</b> {strings.editor.tryBannerBody}</p></div>}
    {signedIn && ready && <Upkeep />}
    {signedIn && ready && w.fbUser && !w.fbUser.emailVerified && <div className={s.note} role="note"><p><b><Word k="Confirm your email." /></b> <Word k="Until then ContractLock can’t email clients for you; you can still copy the review link and send it yourself." /> <Link className="help-link" href="/auth/confirm-email"><Word k="Send the link again" /></Link></p></div>}
  </>;
  if (!ready) return <main className={s.page + ' ' + s.loading} id="content" tabIndex={-1}><h1 className="sr-only">{t.today}</h1><Skeleton cards={2} lines={3} /></main>;
  return <>
    {notes}
    {start ? <Start w={w} close={() => setStart(false)} />
      : w.tab === 'home' ? <Today w={w} claims={claims} onClaim={answered} open={open} start={() => setStart(true)} error={error || w.linkProblem} />
        : <Project key={active?.project_id ?? 'draft'} w={w} tab={tab} setTab={setTab} claims={claims.filter(c => c.project_id === active?.project_id)} onClaim={answered} error={error ?? ''} />}
  </>;
}
