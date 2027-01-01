import {toast} from '../toast';
import type {Dispatch,SetStateAction} from 'react';
import type {Version} from '@/lib/scope';
import {saveFile} from '@/lib/download';
import {afterLinkChange,decidedStatus,linkDialogCopy,type LinkAction} from '@/lib/review-link-copy';
import {api,post,type ApiError} from '../ui';
import {EMAIL} from './types';
import type {ProjectSettings} from '../trust-settings';

type Fallback={to:string;review_url:string;mailto:string}|null;
 type Ctx={active:Version|null;busy:boolean;clientEmail:string;setBusy:(b:boolean)=>void;setError:Dispatch<SetStateAction<string>>;setNotice:Dispatch<SetStateAction<string>>;
  setSavedEmail:(e:string)=>void;setTrust:Dispatch<SetStateAction<ProjectSettings|null>>;setClientEmail:(e:string)=>void;setSendFallback:(f:Fallback)=>void;setTimeZone:(tz:string|null)=>void;loadOverview:()=>Promise<void>;
  history:Version[];linkAction:LinkAction|null;setLinkAction:(a:null)=>void;setActionError:(e:string)=>void;setActive:(v:Version)=>void;setHistory:(h:Version[])=>void;setScopes:Dispatch<SetStateAction<Version[]>>;setLink:(l:string)=>void;
  select:(s:Version,then?:'revise'|'change_order')=>Promise<void>;reread?:()=>()=>boolean};

 /** The open project's private metadata and mail actions, for the current render (moved verbatim from useWorkspace, L8). */
 export function projectActions({history,linkAction,setLinkAction,setActionError,setActive,setHistory,setScopes,setLink,active,busy,clientEmail,setBusy,setError,setNotice,setSavedEmail,setTrust,setClientEmail,setSendFallback,setTimeZone,loadOverview,select,reread}:Ctx){
  async function exportProject(){if(!active||busy)return;setBusy(true);setError('');try{const data=await api(`/api/scopes/${active.project_id}/export`);const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});saveFile(blob,'scopeflow-project-'+active.project_id+'.json');setNotice('Project exported with every version and ledger entry. Store this private file securely.');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  async function saveEmail(){if(!active||busy)return;const email=clientEmail.trim().toLowerCase();if(email&&!EMAIL.test(email)){setError('Client email: enter a valid email address, or leave it empty.');return;}setBusy(true);setError('');try{const m=await api(`/api/scopes/${active.project_id}`,{...post({client_email:email}),method:'PATCH'});setSavedEmail(m.project.client_email);setClientEmail(m.project.client_email);setTrust(t=>({...t,...m.project}));setNotice(email?'Client email saved. It is private to you and not part of the signed scope.':'Client email removed.');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  // Send for signature: emails the review link when a provider is configured, else offers copy link / mailto.
  async function sendForSignature(){if(!active||busy)return;const email=clientEmail.trim().toLowerCase();setError('');setNotice('');setSendFallback(null);if(!email){setError('Add the client’s email in the editor (Client email), then send.');return;}if(!EMAIL.test(email)){setError('Client email: enter a valid email address.');return;}setBusy(true);try{const r=await api(`/api/scopes/${active.project_id}/send`,post({version:active.version,email}));setSavedEmail(r.to);if(r.sent){setNotice(`Review link for version ${active.version} emailed to ${r.to}.`);void loadOverview();}else{setSendFallback({to:r.to,review_url:r.review_url,mailto:r.mailto});setNotice('Email delivery is not set up on this server. Copy the link or open it in your mail app below.');}}catch(e){const err=e as ApiError;if(err.data?.mailto)setSendFallback({to:String(err.data.to),review_url:String(err.data.review_url),mailto:String(err.data.mailto)});setError(err.message);}finally{setBusy(false);}}
  // Reminder for a scope still awaiting a decision: emailed when a provider is set up, else the owner's mail app opens with it filled in.
  async function remind(s:Version){if(busy)return;setBusy(true);setError('');try{const r=await api(`/api/scopes/${s.project_id}/send`,post({version:s.version,reminder:true}));if(r.sent){toast.success(`Reminder emailed to ${r.to}.`);void loadOverview();}else{location.href=r.mailto;toast.info('Your mail app opened with the reminder filled in. Email delivery is not set up on this server.');}}catch(e){const err=e as ApiError;if(err.code==='email_required'){toast.error('Add the client’s email to this project first.');if(active?.project_id!==s.project_id)void select(s);}else toast.error(err.message);}finally{setBusy(false);}}
  async function saveTimeZone(tz:string){if(!active||busy)return;setBusy(true);setError('');try{const m=await api(`/api/scopes/${active.project_id}`,{...post({timezone:tz}),method:'PATCH'});setTimeZone(m.project.timezone);setNotice('Project time zone saved. Times are shown in it for you and your client.');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  // Replace or revoke the review link of the open version.
  async function manageLink(){if(!active||!linkAction)return;const same=reread?reread():()=>true;setBusy(true);setError('');setActionError('');try{const result=await api(`/api/scopes/${active.project_id}/review-link`,post({version:active.version,action:linkAction}));
   // UX-02: the link is changed from here on, whatever the re-read below does: close the question and show the new link.
   const now=afterLinkChange(active,result),put=(v:Version,h:Version[])=>{setScopes(s=>s.map(x=>x.project_id===v.project_id?v:x));if(same()){setActive(v);setHistory(h);}};
   put(now,history.map(v=>v.version===now.version?now:v));if(same()){setLink(result.review_path?location.origin+result.review_path:'');setNotice(linkDialogCopy(linkAction,decidedStatus(active.status)).done);setLinkAction(null);}
   try{const d=await api(`/api/scopes/${active.project_id}`);put(d.versions[0],d.versions);}catch{/* the change itself is on screen */}}catch(e){if(same())setActionError((e as Error).message);}finally{if(same())setBusy(false);}}
  return {manageLink,exportProject,saveEmail,sendForSignature,remind,saveTimeZone};
}
