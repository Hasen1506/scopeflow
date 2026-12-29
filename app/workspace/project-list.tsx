'use client';
import {StepTitle} from './next-actions';
import {useWork} from '../use-work';
import Link from 'next/link';
import {MessageSquareText,Plus} from 'lucide-react';
import dynamic from 'next/dynamic';
import {EmptyState,Skeleton} from '../ui';
import {moneyMap} from './state';
import type {Ws} from './state';
import type {Card} from './home-cards';

// SPD-01: fetched when someone opens the figures, not with every visit to the page.
const InsightsPanel = dynamic(() => import('../insights-panel').then(m => m.InsightsPanel), {ssr: false, loading: () => <Skeleton lines={3} />});

/** The unsaved draft kept with the account: shown on the Projects home so it is not lost. */
export function UnsavedCard({title,sync,onOpen}:{title:string;sync:'saving'|'saved'|'error'|null;onOpen:()=>void}){const {w:L}=useWork();return <li className="project-row unsaved-card"><div className="pr-main"><h3 className="pc-title"><button type="button" className="pc-open" onClick={onOpen}>{title.trim()||L('Untitled draft')}</button></h3><p className="pr-sub">{sync==='error'?L('Not saved. Your account could not be reached; kept on this page and retrying'):L('Unsaved draft')}</p></div><div className="pr-action"><button className="secondary" onClick={onOpen}>{L('Continue draft')}</button></div></li>;}

/** Who has to act decides the group, so no row needs a badge to say it. */
const GROUPS=[{id:'you',title:'Needs you'},{id:'drafts',title:'Not sent yet'},{id:'client',title:'Waiting for the client'},{id:'agreed',title:'Agreed'},{id:'archived',title:'Archived'}] as const;
export function groupOf(c:Pick<Card,'stage'|'next'>):typeof GROUPS[number]['id']{
  if(c.stage==='archived')return 'archived';
  if(c.next.kind==='confirm_payment'||c.next.kind==='fix_delivery'||c.next.kind==='answer_request'||c.next.kind==='check_payment'||c.stage==='changes_requested')return 'you';
  return c.stage==='draft'?'drafts':c.stage==='approved'?'agreed':'client';
}

export function ProjectList({w}:{w:Ws}){const {w:L,rich,ago}=useWork();const {amountLine,busy,cardAction,cards,discardParkedDraft,dueByCurrency,dueCount,filtered,ins,insightsOpen,loading,parkAndNewScope,parkedDrafts,query,resumeParkedDraft,scopes,searchRef,select,setInsightsOpen,setQuery,setStatusFilter,signedIn,statusFilter,unsavedCard,waiting}=w;
  const filtering=statusFilter!=='all'||!!query;
  const drafts=filtering?null:<>{unsavedCard}{parkedDrafts.map(p=><li key={p.id} className="project-row unsaved-card"><div className="pr-main"><h3 className="pc-title"><button type="button" className="pc-open" onClick={()=>void resumeParkedDraft(p.id)}>{p.draft.title.trim()||L('Untitled draft')}</button></h3><p className="pr-sub">{p.draft.client.trim()?`${p.draft.client.trim()} · `:''}{L('Draft set aside {when}',{when:ago(p.savedAt)||L('just now')})}</p></div><div className="pr-action"><button type="button" className="help-link" onClick={()=>discardParkedDraft(p.id)}>{L('Discard')}</button><button type="button" className="secondary" onClick={()=>void resumeParkedDraft(p.id)}>{L('Resume draft')}</button></div></li>)}</>;
  const hasDrafts=!filtering&&(!!unsavedCard||parkedDrafts.length>0);
  /** One line under the title: the client, then only what is worth knowing now. */
  const sub=(c:Card)=>{
    if(groupOf(c)==='you'||c.stage==='change_pending')return <>{c.s.content.client} · <span className="warn-ink"><StepTitle next={c.next}/></span></>;
    if(c.stage!=='awaiting')return <>{c.s.content.client}{c.s.version>1&&` · ${L('Version {n}',{n:c.s.version})}`}</>;
    const wait=waiting(c),when=ago(c.ov?.last_sent??c.s.created),what=wait.reminders?L('reminded {when}',{when}):c.ov?.last_sent?L('emailed {when}',{when}):L('link made {when}',{when});
    const seen=c.ov?(c.ov.viewed?L('opened {when}',{when:ago(c.ov.viewed.last)}):L('not opened yet')):'';
    return <>{c.s.content.client}{c.s.version>1&&` · ${L('Version {n}',{n:c.s.version})}`}{when&&<span className={wait.due?'warn-ink':undefined}> · {what}</span>}{seen&&` · ${seen}`}</>;
  };
  const row=(c:Card)=><li key={c.s.project_id} className="project-row"><div className="pr-main"><h3 className="pc-title"><button type="button" className="pc-open" onClick={()=>void select(c.s)} disabled={busy} aria-describedby={'pc-'+c.s.project_id}>{c.s.content.title}</button></h3><p id={'pc-'+c.s.project_id} className="pr-sub">{sub(c)}</p></div><p className="pr-money">{amountLine(c)}</p><div className="pr-action">{cardAction(c)}</div></li>;
  if(loading)return <Skeleton rows={4} label={L('Loading projects…')}/>;
  if(!signedIn)return <EmptyState title={L('Your projects live here')}>{L('Sign in to see your saved projects and what to do next.')} <Link className="help-link" href="/auth/sign-in?return_to=%2F">{L('Sign in')}</Link></EmptyState>;
  if(scopes.length===0&&!hasDrafts)return <EmptyState title={L('Start with your first scope')} action={<><button className="primary" onClick={()=>w.setGuidedOpen('chat')}><MessageSquareText size={16}/>{L('Paste the chat with your client')}</button><button className="secondary" onClick={()=>void parkAndNewScope()}><Plus size={16}/>{L('Write your first scope')}</button></>}>{L('Paste the conversation where you agreed the work and the price, or write it yourself. Saving makes a link your client can approve without an account.')}</EmptyState>;
  const owed=dueCount?moneyMap(dueByCurrency):null,youPay=cards.filter(c=>c.ov?.sender_pays&&c.ov.in_force).length;
  return <>
     {ins&&ins.projects>0&&<p className="home-money"><span>{rich('{amount} agreed',{amount:<strong>{moneyMap(ins.fee_now)}</strong>})}</span>{owed&&<span>{rich('{amount} still to collect',{amount:<strong>{owed}</strong>})}</span>}{youPay>0&&<span>{youPay===1?L('not counting one agreement where you pay'):L('not counting {n} agreements where you pay',{n:youPay})}</span>}</p>}
     {cards.length>2&&<div className="list-tools"><label><span className="sr-only">{L('Search projects')}</span><input ref={searchRef} type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={L('Search by project or client')} aria-keyshortcuts="/"/></label><label><span className="sr-only">{L('Stage')}</span><select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="all">{L('Active')}</option><option value="changes_requested">{L('Changes requested')}</option><option value="change_pending">{L('Change pending')}</option><option value="awaiting">{L('Awaiting review')}</option><option value="draft">{L('Draft (no live link)')}</option><option value="approved">{L('Approved')}</option><option value="archived">{L('Archived')}</option></select></label></div>}
     {filtering&&filtered.length===0?<div className="empty-filter"><p className="empty">{L('No projects match.')}</p><button className="secondary" onClick={()=>{setQuery('');setStatusFilter('all');}}>{L('Clear search')}</button></div>
     :GROUPS.map(g=>{const list=filtered.filter(c=>groupOf(c)===g.id),extra=g.id==='drafts'&&hasDrafts;return (list.length>0||extra)&&<section key={g.id} className="project-group" aria-labelledby={'group-'+g.id}><h2 id={'group-'+g.id}>{L(g.title)}</h2><ul className="project-rows" aria-labelledby={'group-'+g.id}>{extra&&drafts}{list.map(row)}</ul></section>;})}
     {cards.length<=2&&cards.some(c=>c.stage==='archived')&&!filtering&&<button type="button" className="help-link" onClick={()=>setStatusFilter('archived')}>{L('Show archived projects')}</button>}
     {cards.length<=2&&statusFilter==='archived'&&<button type="button" className="help-link" onClick={()=>setStatusFilter('all')}>{L('Show active projects')}</button>}
     {ins&&ins.projects>0&&<details className="disclosure insights-more" onToggle={e=>setInsightsOpen(e.currentTarget.open)}><summary>{L('All insights')} <span className="quiet">· {L('by client, revision rounds, goodwill')}</span></summary>{insightsOpen&&<InsightsPanel signedIn={signedIn}/>}</details>}
    </>;
}
