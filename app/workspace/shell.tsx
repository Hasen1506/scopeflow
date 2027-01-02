'use client';
import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import Link from 'next/link';
import {ArrowLeft,Columns2,Eye,FileText,PanelLeft,Plus,Printer,Keyboard,X,MessageSquareText} from 'lucide-react';
import {Tabs,TabsList,TabsTrigger,TabsContent} from '@/components/ui/tabs';
import {formatMoney,hasDepositScheduleConflict,DEPOSIT_SCHEDULE_CONFLICT,sample} from '@/lib/scope';
import {bannerAfterFix,meaningfulDraft,sayExample} from '@/lib/editor';
import {computable} from '@/lib/money';
import {StageChip,StageTracker,NextStep} from '../workflow';
import {Header,Paper,Skeleton} from '../ui';
import Landing from '../landing';
import {daysAgo} from '@/lib/time';
import {BACK_LABELS,editorCameFrom} from '@/lib/deal-draft';
import {sheetNow} from '../scope-sheet';
import {useWorkspace} from './state';
import {ProjectList} from './project-list';
import {scopeStep} from './editor';
import {approvalStep} from './approval';
import {changesStep} from './changes';
import {paymentStep} from './money';
import {settingsStep} from './settings';
import {SideStep} from '../side/side-record';
import {Upkeep} from './upkeep';
import {WorkspaceDialogs} from './dialogs';
import dynamic from 'next/dynamic';
import {newLookNow,useNewLook} from '../components/slots/theme-switcher';
import {sayNext} from '@/lib/i18n/next-strings';
import {useAppLang} from '../components/app-lang-provider';
import {useAuthHint} from '../use-auth-hint';
import {useWork} from '../use-work';

/** The new look: the same workspace arranged by whose turn it is. A separate download, for those who use it. */
const lookShell=()=>import('../look/shell');
// Someone signed in goes straight to it, so it is fetched with this file instead of after the page has come to life.
if(newLookNow()&&document.documentElement.dataset.auth==='in')void lookShell().catch(()=>{/* asked for again when it is shown */});
const LookShell=dynamic(lookShell,{ssr:false,loading:()=><main className="shell" id="content"><Skeleton cards={2} lines={2}/></main>});

/** The signed-in workspace and the try-without-account editor (split from app/workspace.tsx, L8: no behaviour change). */
export default function Workspace(){
  const authHint=useAuthHint(),newLook=useNewLook();
  const {strings,lang}=useAppLang(),{w:L,say,rich,t}=useWork();
  const E=strings.editor,C=strings.chat;
  /* The page this unsaved draft came from (/hub, /check, /events), for the way back. */
  const cameFrom=useSyncExternalStore(()=>()=>{},editorCameFrom,()=>null);
  const [layoutMode,setLayoutMode]=useState<'split'|'edit'|'preview'>('split');
  const w=useWorkspace(),said=sayNext(w.next,lang);const {leaveGuided,fbUser,authLoading,shortcutsOn,cards,active,activeOv,applyGuidedScope,changed,draft,error,goHome,isSample,loading,openWorkspace,parkAndNewScope,parkedDrafts,next,nextActions,notice,opening,preview,setGuidedOpen,setKeysOpen,setNotice,setPreviewModalOpen,setTab,setTrying,setUndo,showLanding,signedIn,stage,steps,tab,tryEditor,trying,undo,undoReplace}=w;
  // The example is in the reader's language too, until it is changed.
  const {setDraft}=w;
  useEffect(()=>{if(!isSample||active||meaningfulDraft(draft,sample))return;const x=sayExample(sample,say);if(x.title!==draft.title)setDraft(x);},[isSample,active,draft,say,setDraft]);
  const totalDraftCount=(w.unsavedCard?1:0)+parkedDrafts.length;
  const hasSessionUser=signedIn||Boolean(fbUser);
  const authPending=authLoading||(Boolean(fbUser)&&loading);
  const holdForSignedIn=loading&&(authHint||hasSessionUser||!trying);
  const agreed=active?.status==='approved';
  // Once changes are approved, the sheet is the agreement as it stands: the same one the client reads.
  const lv=w.ledgerView,sheet=agreed&&!changed&&lv?.agreement&&lv.baseline?.version===active?.version?sheetNow(active!.content,lv.agreement):null;
  const wideShell=!showLanding&&(hasSessionUser||trying)&&tab==='project'&&layoutMode==='edit';
  // Visual re-audit #6: once the deposit/schedule conflict is fixed (Clear deposit), the banner stops naming it.
  const shownError=bannerAfterFix(error,DEPOSIT_SCHEDULE_CONFLICT,hasDepositScheduleConflict(draft));
  // X2: a save error that lands outside the viewport is scrolled into view (the dock is sticky, but only inside its column).
  const dock=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(!shownError)return;const el=dock.current?.querySelector('.error');if(!el)return;const r=el.getBoundingClientRect();if(r.top<0||r.bottom>window.innerHeight)el.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});},[shownError]);
 const sideStep=active&&<SideStep key={active.project_id} w={w}/>;
 if(newLook&&!showLanding&&(hasSessionUser||trying||(authHint&&(loading||authLoading))))return <><Header/><LookShell w={w} waiting={holdForSignedIn||(authPending&&!trying)} error={shownError}/><WorkspaceDialogs w={w}/></>;
 return <><Header/><main className={'shell'+(wideShell?' shell-wide':'')} id="content" tabIndex={-1}>
  {showLanding||(!hasSessionUser&&!trying)?<>{/* Both are in the page from the first byte: app/globals.css shows the one or the other, before any script of ours has arrived. */}{!showLanding&&(loading||authLoading)&&<div className="boot-skeleton" aria-hidden="true"><Skeleton cards={2} lines={2}/></div>}<div className={!showLanding&&(loading||authLoading)?'boot-guard':undefined}><Landing signedIn={hasSessionUser} onTry={tryEditor} onStart={(scope,message)=>applyGuidedScope(scope,message??'Your draft is ready. Check each line, then save to get the link.')} onOpenWorkspace={openWorkspace}/></div></>:<>
  {!hasSessionUser&&(!authHint||(!loading&&!authPending))&&<div className="try-banner" role="note"><p><b>{E.tryBannerBold}</b> {E.tryBannerBody}</p><div className="actions"><button className="help-link" onClick={()=>{setTrying(false);window.scrollTo({top:0});}}>{E.backOverview}</button></div></div>}
  {hasSessionUser&&!loading&&<Upkeep/>}
  {hasSessionUser&&!loading&&fbUser&&!fbUser.emailVerified&&<div className="try-banner" role="note"><p><b>{L('Confirm your email.')}</b> {L('Until then ContractLock can’t email clients for you; you can still copy the review link and send it yourself.')}</p><div className="actions"><Link className="secondary" href="/auth/confirm-email">{L('Send the link again')}</Link></div></div>}
  <Tabs value={tab} onValueChange={v=>v==='home'?goHome():setTab('project')} className="ws-tabs">
   <div className="ws-bar"><TabsList variant="line" aria-label={say('Workspace')}><TabsTrigger value="home">{strings.nav.projects} ({cards.filter(c=>c.stage!=='archived').length}){totalDraftCount>0?` · ${totalDraftCount===1?L('1 draft'):L('{n} drafts',{n:totalDraftCount})}`:''}</TabsTrigger>{(tab==='project'||active||!isSample||cards.length===0)&&<TabsTrigger value="project" className="tab-project"><span className="tab-ellipsis">{active?active.content.title:isSample?L('Example scope'):draft.title.trim()||E.newScopeBtn}</span></TabsTrigger>}</TabsList><div className="actions no-print"><button className="secondary quick-start" onClick={()=>setGuidedOpen('chat')}><MessageSquareText size={15}/><span className="ws-new">{C.button}</span></button><button className="secondary kbd-hint" onClick={()=>setKeysOpen(true)} aria-label={L('Keyboard shortcuts')} title={shortcutsOn?`${L('Keyboard shortcuts')} (?)`:L('Keyboard shortcuts')} aria-keyshortcuts={shortcutsOn?'?':undefined}><Keyboard size={16}/></button><button className="primary" onClick={()=>void parkAndNewScope()} aria-keyshortcuts={shortcutsOn?'N':undefined}><Plus size={16}/><span className="ws-new">{E.newScopeBtn}</span></button></div></div>
   <TabsContent value="home" className="home">
    <h1 className="sr-only">{strings.nav.projects}</h1>
    {/* What went wrong is said where the reader is; the project's own messages sit beside its form. */}
    {(shownError||w.linkProblem)&&<p className="error" role="alert">{say(shownError||w.linkProblem)}</p>}
    <ProjectList w={w}/>
   </TabsContent>
   <TabsContent value="project" className="project-view">
    {holdForSignedIn&&<div className="boot-skeleton" aria-hidden="true"><Skeleton cards={2} lines={2}/></div>}
    <div className={holdForSignedIn?'boot-guard':undefined}>
    <div id="project-top" className="project-head">
     {cameFrom&&!active&&<Link className="back-link" href={cameFrom} onClick={leaveGuided}><ArrowLeft size={15} aria-hidden="true"/>{say(BACK_LABELS[cameFrom])}</Link>}
     <div className="ph-title"><div><h1>{(active?active.content.title:draft.title.trim())||(isSample?L('Example'):E.newScopeBtn)}</h1>{active&&<p className="quiet">{active.content.client} · {L('version {n}',{n:active.version})}</p>}</div>{active&&<StageChip stage={stage}/>}</div>
     {opening?<Skeleton lines={2} label={L('Opening project…')}/>:<StageTracker steps={steps}/>}
     {active&&<NextStep tone={stage==='changes_requested'||stage==='change_pending'||stage==='archived'?'attention':stage==='approved'?'ok':'info'} title={said.title} actions={nextActions}>{next.kind==='send'&&activeOv?.last_sent?<>{/* X7: a status line, then the fine print */}<span className="block">{L('Emailed {when}.',{when:say(daysAgo(activeOv.last_sent).text)})} {activeOv.reminders?L('Reminders so far: {n}.',{n:activeOv.reminders})+' ':''}{L('The decision appears here as soon as it is made.')}</span><span className="block fine flush">{activeOv.reminders>=3?L('That is the most reminders ContractLock sends for one version, so contact your client directly.'):L('A reminder resends the same link with a short note, at most once a day.')}</span></>:said.detail}{stage==='approved'&&activeOv&&(activeOv.balance??0)>0&&<> {rich('{amount} is still to collect. Record payments under Payment as they arrive.',{amount:<strong>{formatMoney(activeOv.balance??0,activeOv.currency)}</strong>})}</>}</NextStep>}
    </div>
    <div className="ws-layout-bar no-print">
      <div className="ws-layout-tabs" role="group" aria-label={L('Workspace layout')}>
        <button type="button" className={'hs-tab'+(layoutMode==='edit'?' is-active':'')} aria-pressed={layoutMode==='edit'} onClick={()=>setLayoutMode('edit')}><PanelLeft size={14} aria-hidden="true"/><span>{E.fullWidthEdit}</span></button>
        <button type="button" className={'hs-tab'+(layoutMode==='split'?' is-active':'')} aria-pressed={layoutMode==='split'} onClick={()=>setLayoutMode('split')}><Columns2 size={14} aria-hidden="true"/><span>{E.splitView}</span></button>
        <button type="button" className={'hs-tab'+(layoutMode==='preview'?' is-active':'')} aria-pressed={layoutMode==='preview'} onClick={()=>setLayoutMode('preview')}><FileText size={14} aria-hidden="true"/><span>{E.fullSheet}</span></button>
      </div>
      {layoutMode==='edit'&&<div className="actions"><button type="button" className="secondary events-compact-btn" title={L('See the exact page your client opens')} onClick={()=>setPreviewModalOpen(true)}><Eye size={14} aria-hidden="true"/><span>{E.testReviewLink}</span></button><button type="button" className="secondary events-compact-btn" onClick={()=>window.print()}><Printer size={14} aria-hidden="true"/><span>{E.printPdf}</span></button></div>}
    </div>
    <div className={'work-grid is-'+layoutMode}><div className={'flow-col'+(!active?' editing':'')+(agreed?' is-agreed':'')}>
     {/* Once it is agreed, what happens next is changes and money; the text and its approval are the reference below. */}
     {agreed?<>{changesStep(w)}{paymentStep(w)}{sideStep}{scopeStep(w)}{approvalStep(w)}</>:<>{scopeStep(w)}{approvalStep(w)}{sideStep}{changesStep(w)}{paymentStep(w)}</>}
     {settingsStep(w)}
     <div className="notice-dock" ref={dock}>{shownError&&<p className="error" role="alert">{say(shownError)}</p>}{notice&&<p className="muted-box" role="status"><span>{say(notice)}</span><button type="button" className="dismiss" aria-label={L('Dismiss message')} onClick={()=>setNotice('')}><X size={14}/></button></p>}{undo&&<p className="muted-box" role="status"><span>{L('Your previous draft was replaced.')} <button className="help-link" onClick={undoReplace}>{L('Undo')}</button> <button className="help-link" onClick={()=>setUndo(null)}>{L('Dismiss')}</button></span></p>}</div>
    </div>
    <div className="preview-col"><div className="preview-bar no-print"><p className="eyebrow">{sheet?E.todaySheet:active&&!changed?E.lockedSheet:E.liveSheet}</p><div className="actions"><button className="secondary events-compact-btn" title={L('See the exact page your client opens')} onClick={()=>setPreviewModalOpen(true)}><Eye size={14}/>{E.testReviewLink}</button><button className="secondary events-compact-btn" onClick={()=>window.print()}><Printer size={14}/>{E.printPdf}</button></div></div>{sheet?<Paper scope={sheet.scope} now={sheet.now} version={active!.version} status={active!.status} t={t}/>:<Paper scope={computable(preview)} version={active?active.version+(changed?1:0):1} status={active&&!changed?active.status:'draft'} t={t}/>}<p className="fine no-print">{L('A record of what was agreed. People type their own names; this is not a verified electronic signature.')}</p></div></div>
    </div>
   </TabsContent>
  </Tabs></>}</main>
 <WorkspaceDialogs w={w}/></>;
}
