'use client';
import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {linkDialogCopy,decidedStatus} from '@/lib/review-link-copy';
import Link from 'next/link';
import {ArrowLeft,Columns2,Eye,FileText,PanelLeft,Plus,Printer,Keyboard,X,MessageSquareText} from 'lucide-react';
import {Tabs,TabsList,TabsTrigger,TabsContent} from '@/components/ui/tabs';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {formatMoney,hasDepositScheduleConflict,DEPOSIT_SCHEDULE_CONFLICT} from '@/lib/scope';
import {bannerAfterFix} from '@/lib/editor';
import {computable} from '@/lib/money';
import {StageChip,StageTracker,NextStep} from '../workflow';
import {Header,Paper,Skeleton} from '../ui';
import Landing from '../landing';
import {daysAgo} from '@/lib/time';
import {localCurrency} from '@/lib/profile';
import {BACK_LABELS,editorCameFrom} from '@/lib/deal-draft';
import {sheetNow} from '../scope-sheet';
import {useWorkspace} from './state';
import {projectList} from './project-list';
import {scopeStep} from './editor';
import {approvalStep} from './approval';
import {changesStep} from './changes';
import {paymentStep} from './money';
import {settingsStep} from './settings';
import {SideStep} from '../side/side-record';
import {Upkeep} from './upkeep';
import ClientPreviewModal from '../components/client-preview-modal';
import GuidedBuilder from '../components/guided-builder';
import {FromChat} from '../from-chat';
import {useAppLang} from '../components/app-lang-provider';

/** Mirrors <html data-auth="in"> (set before first paint for returning signed-in owners) so signed-out try-editor renders immediately while signed-in owners never flash "Sign in". */
const subscribeAuthHint=(cb:()=>void)=>{const obs=new MutationObserver(cb);obs.observe(document.documentElement,{attributes:true,attributeFilter:['data-auth']});return()=>obs.disconnect();};
function useAuthHint(){return useSyncExternalStore(subscribeAuthHint,()=>document.documentElement.dataset.auth==='in',()=>false);}

/** The signed-in workspace and the try-without-account editor (split from app/workspace.tsx, L8: no behaviour change). */
export default function Workspace(){
  const authHint=useAuthHint();
  const {strings}=useAppLang();
  const E=strings.editor,C=strings.chat;
  /* The page this unsaved draft came from (/hub, /check, /events), for the way back. */
  const cameFrom=useSyncExternalStore(()=>()=>{},editorCameFrom,()=>null);
  const [layoutMode,setLayoutMode]=useState<'split'|'edit'|'preview'>('split');
  const w=useWorkspace();const {leaveGuided,fbUser,authLoading,confirmDialog,shortcutsOn,setShortcutsOn,cards,actionError,active,activeOv,applyGuidedScope,busy,changed,deleteText,draft,error,goHome,guidedOpen,importDraft,importError,importOpen,importText,isSample,keysOpen,linkAction,loading,manageLink,openWorkspace,parkAndNewScope,parkedDrafts,next,nextActions,notice,opening,preview,previewModalOpen,projectAction,runProjectAction,setDeleteText,setGuidedOpen,setImportOpen,setImportText,setKeysOpen,setLinkAction,setNotice,setPreviewModalOpen,setProjectAction,setTab,setTrying,setUndo,showLanding,shownAction,shownLink,signedIn,stage,steps,tab,tryEditor,trying,undo,undoReplace}=w;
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
  // H4 (WS-02 semantics, WS-09 copy): a decided version's client keeps a read-only copy after revoke/replace.
  const linkCopy=linkDialogCopy(shownLink,decidedStatus(active?.status));
  // X2: a save error that lands outside the viewport is scrolled into view (the dock is sticky, but only inside its column).
  const dock=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(!shownError)return;const el=dock.current?.querySelector('.error');if(!el)return;const r=el.getBoundingClientRect();if(r.top<0||r.bottom>window.innerHeight)el.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});},[shownError]);
 const sideStep=active&&<SideStep key={active.project_id} w={w}/>;
 return <><Header/><main className={'shell'+(wideShell?' shell-wide':'')} id="content" tabIndex={-1}>
  {showLanding||(!hasSessionUser&&!trying)?<>{!showLanding&&(loading||authLoading)&&authHint&&<div className="boot-skeleton" aria-hidden="true"><Skeleton cards={2} lines={2}/></div>}<div className={!showLanding&&(loading||authLoading)&&authHint?'boot-guard':undefined}><Landing signedIn={hasSessionUser} onTry={tryEditor} onStart={(scope,message)=>applyGuidedScope(scope,message??'Your draft is ready. Check each line, then save to get the link.')} onOpenWorkspace={openWorkspace}/></div></>:<>
  {!hasSessionUser&&(!authHint||(!loading&&!authPending))&&<div className="try-banner" role="note"><p><b>{E.tryBannerBold}</b> {E.tryBannerBody}</p><div className="actions"><button className="help-link" onClick={()=>{setTrying(false);window.scrollTo({top:0});}}>{E.backOverview}</button></div></div>}
  {hasSessionUser&&!loading&&<Upkeep/>}
  {hasSessionUser&&!loading&&fbUser&&!fbUser.emailVerified&&<div className="try-banner" role="note"><p><b>Confirm your email.</b> Until then ContractLock can’t email clients for you; you can still copy the review link and send it yourself.</p><div className="actions"><Link className="secondary" href="/auth/confirm-email">Send the link again</Link></div></div>}
  <Tabs value={tab} onValueChange={v=>v==='home'?goHome():setTab('project')} className="ws-tabs">
   <div className="ws-bar"><TabsList variant="line" aria-label="Workspace"><TabsTrigger value="home">{strings.nav.projects} ({cards.filter(c=>c.stage!=='archived').length}){totalDraftCount>0?` · ${totalDraftCount} ${totalDraftCount===1?'draft':'drafts'}`:''}</TabsTrigger>{(tab==='project'||active||!isSample||cards.length===0)&&<TabsTrigger value="project" className="tab-project"><span className="tab-ellipsis">{active?active.content.title:isSample?'Example scope':draft.title.trim()||E.newScopeBtn}</span></TabsTrigger>}</TabsList><div className="actions no-print"><button className="secondary quick-start" onClick={()=>setGuidedOpen('chat')}><MessageSquareText size={15}/><span className="ws-new">{C.button}</span></button><button className="secondary kbd-hint" onClick={()=>setKeysOpen(true)} aria-label="Keyboard shortcuts" title={shortcutsOn?'Keyboard shortcuts (?)':'Keyboard shortcuts'} aria-keyshortcuts={shortcutsOn?'?':undefined}><Keyboard size={16}/></button><button className="primary" onClick={()=>void parkAndNewScope()} aria-keyshortcuts={shortcutsOn?'N':undefined}><Plus size={16}/><span className="ws-new">{E.newScopeBtn}</span></button></div></div>
   <TabsContent value="home" className="home">
    <h1 className="sr-only">{strings.nav.projects}</h1>
    {/* What went wrong is said where the reader is; the project's own messages sit beside its form. */}
    {(shownError||w.linkProblem)&&<p className="error" role="alert">{shownError||w.linkProblem}</p>}
    {projectList(w)}
   </TabsContent>
   <TabsContent value="project" className="project-view">
    {holdForSignedIn&&<div className="boot-skeleton" aria-hidden="true"><Skeleton cards={2} lines={2}/></div>}
    <div className={holdForSignedIn?'boot-guard':undefined}>
    <div id="project-top" className="project-head">
     {cameFrom&&!active&&<Link className="back-link" href={cameFrom} onClick={leaveGuided}><ArrowLeft size={15} aria-hidden="true"/>{BACK_LABELS[cameFrom]}</Link>}
     <div className="ph-title"><div><h1>{(active?active.content.title:draft.title.trim())||(isSample?'Example scope':E.newScopeBtn)}</h1>{active&&<p className="quiet">{active.content.client} · Version {active.version}</p>}</div>{active&&<StageChip stage={stage}/>}</div>
     {opening?<Skeleton lines={2} label="Opening project…"/>:<StageTracker steps={steps}/>}
     {active&&<NextStep tone={stage==='changes_requested'||stage==='change_pending'||stage==='archived'?'attention':stage==='approved'?'ok':'info'} title={next.title} actions={nextActions}>{next.kind==='send'&&activeOv?.last_sent?<>{/* X7: a status line, then the fine print */}<span className="block">Emailed {daysAgo(activeOv.last_sent).text}{activeOv.reminders?` (${activeOv.reminders} reminder${activeOv.reminders>1?'s':''} so far)`:''}. The decision appears here as soon as it is made.</span><span className="block fine flush">{activeOv.reminders>=3?'That is the most reminders ContractLock sends for one version, so contact your client directly.':'A reminder resends the same link with a short note, at most once a day.'}</span></>:next.detail}{stage==='approved'&&activeOv&&(activeOv.balance??0)>0&&<> <strong>{formatMoney(activeOv.balance??0,activeOv.currency)} is still to collect</strong>: record payments under Payment as they arrive.</>}</NextStep>}
    </div>
    <div className="ws-layout-bar no-print">
      <div className="ws-layout-tabs" role="group" aria-label="Workspace layout">
        <button type="button" className={'hs-tab'+(layoutMode==='edit'?' is-active':'')} aria-pressed={layoutMode==='edit'} onClick={()=>setLayoutMode('edit')}><PanelLeft size={14} aria-hidden="true"/><span>{E.fullWidthEdit}</span></button>
        <button type="button" className={'hs-tab'+(layoutMode==='split'?' is-active':'')} aria-pressed={layoutMode==='split'} onClick={()=>setLayoutMode('split')}><Columns2 size={14} aria-hidden="true"/><span>{E.splitView}</span></button>
        <button type="button" className={'hs-tab'+(layoutMode==='preview'?' is-active':'')} aria-pressed={layoutMode==='preview'} onClick={()=>setLayoutMode('preview')}><FileText size={14} aria-hidden="true"/><span>{E.fullSheet}</span></button>
      </div>
      {layoutMode==='edit'&&<div className="actions"><button type="button" className="secondary events-compact-btn" title="See the exact zero-signup page your vendor or client opens" onClick={()=>setPreviewModalOpen(true)}><Eye size={14} aria-hidden="true"/><span>{E.testReviewLink}</span></button><button type="button" className="secondary events-compact-btn" onClick={()=>window.print()}><Printer size={14} aria-hidden="true"/><span>{E.printPdf}</span></button></div>}
    </div>
    <div className={'work-grid is-'+layoutMode}><div className={'flow-col'+(!active?' editing':'')+(agreed?' is-agreed':'')}>
     {/* Once it is agreed, what happens next is changes and money; the text and its approval are the reference below. */}
     {agreed?<>{changesStep(w)}{paymentStep(w)}{sideStep}{scopeStep(w)}{approvalStep(w)}</>:<>{scopeStep(w)}{approvalStep(w)}{sideStep}{changesStep(w)}{paymentStep(w)}</>}
     {settingsStep(w)}
     <div className="notice-dock" ref={dock}>{shownError&&<p className="error" role="alert">{shownError}</p>}{notice&&<p className="muted-box" role="status"><span>{notice}</span><button type="button" className="dismiss" aria-label="Dismiss message" onClick={()=>setNotice('')}><X size={14}/></button></p>}{undo&&<p className="muted-box" role="status"><span>Your previous draft was replaced. <button className="help-link" onClick={undoReplace}>Undo</button> <button className="help-link" onClick={()=>setUndo(null)}>Dismiss</button></span></p>}</div>
    </div>
    <div className="preview-col"><div className="preview-bar no-print"><p className="eyebrow">{sheet?E.todaySheet:active&&!changed?E.lockedSheet:E.liveSheet}</p><div className="actions"><button className="secondary events-compact-btn" title="See the exact zero-signup page your vendor or client opens" onClick={()=>setPreviewModalOpen(true)}><Eye size={14}/>{E.testReviewLink}</button><button className="secondary events-compact-btn" onClick={()=>window.print()}><Printer size={14}/>{E.printPdf}</button></div></div>{sheet?<Paper scope={sheet.scope} now={sheet.now} version={active!.version} status={active!.status}/>:<Paper scope={computable(preview)} version={active?active.version+(changed?1:0):1} status={active&&!changed?active.status:'draft'}/>}<p className="fine no-print">A workflow approval record. Reviewer names are self-reported; this is not a verified electronic signature.</p></div></div>
    </div>
   </TabsContent>
  </Tabs></>}</main>
 <ClientPreviewModal open={previewModalOpen} onOpenChange={setPreviewModalOpen} scope={preview} version={active?active.version+(changed?1:0):1}/>
 <Dialog open={!!guidedOpen} onOpenChange={o=>{if(!o)setGuidedOpen(false);}}><DialogContent className={guidedOpen==='form'?'guided-dialog':'guided-dialog is-chat'}><DialogTitle>{C.startTitle}</DialogTitle><DialogDescription>{C.startBody}</DialogDescription><div className="lp-ways" role="group" aria-label={C.startTitle}><button type="button" aria-pressed={guidedOpen==='chat'} onClick={()=>setGuidedOpen('chat')}>{C.pasteIt}</button><button type="button" aria-pressed={guidedOpen==='form'} onClick={()=>setGuidedOpen('form')}>{E.quickFillBtn}</button></div>{guidedOpen==='form'?<GuidedBuilder compact onBuild={scope=>{applyGuidedScope(scope);setGuidedOpen(false);}}/>:<FromChat currency={w.defaults.currency??localCurrency(navigator.language,Intl.DateTimeFormat().resolvedOptions().timeZone)} defaults={w.defaults} ai={signedIn&&w.ai.enabled?w.ai:null} onStart={(scope,message)=>{applyGuidedScope(scope,message);setGuidedOpen(false);}}/>}</DialogContent></Dialog>
 <Dialog open={keysOpen} onOpenChange={setKeysOpen}><DialogContent><DialogTitle>Keyboard shortcuts</DialogTitle><DialogDescription>Shortcuts work when you are not typing in a field, except saving, which works everywhere in the editor.</DialogDescription><label className="check-row"><input type="checkbox" checked={shortcutsOn} onChange={e=>setShortcutsOn(e.target.checked)}/>Single-key shortcuts (N, P, /, ?, 1–4) <span className="quiet">· turn off if you use speech input or press keys by accident; Ctrl S / ⌘ S and Esc always work</span></label><dl className="verify-details"><dt><span className="kbd">Ctrl</span> <span className="kbd">S</span> / <span className="kbd">⌘</span> <span className="kbd">S</span></dt><dd>Save the scope (same as the save button)</dd><dt><span className="kbd">N</span></dt><dd>New scope</dd><dt><span className="kbd">P</span></dt><dd>Projects home</dd><dt><span className="kbd">/</span></dt><dd>Search your projects</dd><dt><span className="kbd">1</span>–<span className="kbd">4</span></dt><dd>In a project: jump to Scope, Approval, Changes, Payment</dd><dt><span className="kbd">?</span></dt><dd>Show this list</dd><dt><span className="kbd">Esc</span></dt><dd>Close a dialog or menu</dd></dl></DialogContent></Dialog>
 <Dialog open={!!linkAction} onOpenChange={open=>{if(!open&&!busy)setLinkAction(null);}}><DialogContent><DialogTitle>{linkCopy.title}</DialogTitle><DialogDescription>{linkCopy.body}</DialogDescription><div className="actions"><button className="secondary" disabled={busy} onClick={()=>setLinkAction(null)}>Cancel</button><button className="primary" disabled={busy} onClick={manageLink}>{linkCopy.confirm}</button></div></DialogContent></Dialog><Dialog open={importOpen} onOpenChange={setImportOpen}><DialogContent><DialogTitle>Import a draft from JSON</DialogTitle><DialogDescription>Paste the JSON produced using the prompt on the Connect &amp; API page. Importing fills a new draft; it does not save or share it.</DialogDescription><label>Scope JSON<textarea rows={10} value={importText} onChange={e=>setImportText(e.target.value)}/></label>{importError&&<p className="error" role="alert">{importError}</p>}<div className="actions"><button className="secondary" onClick={()=>setImportOpen(false)}>Cancel</button><button className="primary" onClick={importDraft}>Import draft</button></div></DialogContent></Dialog><Dialog open={!!projectAction} onOpenChange={open=>{if(!open&&!busy){setProjectAction(null);setDeleteText('');}}}><DialogContent><DialogTitle>{shownAction==='delete'?'Delete this project permanently?':shownAction==='archive'?'Archive this project?':'Restore this project?'}</DialogTitle><DialogDescription>{shownAction==='delete'?'This removes every version of this project and its review links. It is only possible because no client has made a decision on it yet. This cannot be undone.':shownAction==='archive'?'The project is hidden from your list and locked against new versions and ledger entries. Signed decisions, change orders and review links stay exactly as they are, and you can restore it at any time.':'The project returns to your list and can be edited again.'}</DialogDescription>{shownAction==='delete'&&<label>Type DELETE to confirm<input autoFocus value={deleteText} onChange={e=>setDeleteText(e.target.value)} autoComplete="off"/></label>}{actionError&&<p className="error" role="alert">{actionError}</p>}<div className="actions"><button className="secondary" disabled={busy} onClick={()=>{setProjectAction(null);setDeleteText('');}}>Cancel</button><button className={shownAction==='delete'?'primary danger':'primary'} disabled={busy||!projectAction||(shownAction==='delete'&&deleteText!=='DELETE')} onClick={runProjectAction}>{shownAction==='delete'?'Delete project':shownAction==='archive'?'Archive project':'Restore project'}</button></div></DialogContent></Dialog>{confirmDialog}</>;
}
