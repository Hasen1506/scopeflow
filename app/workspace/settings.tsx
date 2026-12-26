'use client';
import {Download} from 'lucide-react';
import TimezoneSelect from '../components/slots/timezone-select';
import {RetentionSettings} from '../retention-settings';
import {InboundPanel} from '../inbound-panel';
import ContactChange from '../components/slots/contact-change';
import CosignerEditor from '../components/slots/cosigner-editor';
import {NotifyToggle} from './client-notices';
import type {Ws} from './state';
import {useWork} from '@/app/use-work';

export function settingsStep(w:Ws){return <Settings w={w}/>;}
function Settings({w}:{w:Ws}){const {w:L}=useWork();const {accountZone,cosignLinks,reloadProject,savedEmail,active,archived,busy,duplicateDraft,exportProject,history,saveTimeZone,setActionError,setDeleteText,setProjectAction,setTrust,timeZone,trust}=w;
  return (active&&<section id="project-settings" className="editor flow-step" aria-labelledby="h-settings">
     {/* Rarely needed, so folded by default: the project page stays short, most of all on a phone. */}
     <details className="settings-fold">
      <summary className="step-head"><h3 id="h-settings">{L('Project settings')}</h3><span className="quiet">{L('time zone, client contact, countersigners, export, archive, retention, forwarded emails')}</span></summary>
     <div className="section-gap"><TimezoneSelect id="project-tz" label={L('Project time zone')} value={timeZone??'UTC'} accountZone={accountZone} disabled={busy} onChange={z=>{if(z!==timeZone)void saveTimeZone(z);}}/><p className="fine">{L('Every time is shown in this zone, for you and your client.')}</p></div>
     {/* WS-09 mounts (WS-02 / WS-06 slots): locked contact change with notice, countersigner roles, client notifications. They render nothing until those workstreams land. */}
     {trust&&<ContactChange projectId={active.project_id} clientEmail={trust.client_email||savedEmail} clientPhone={trust.client_phone??''} locked={!!(trust as {contact_locked?:boolean}).contact_locked} onChanged={reloadProject}/>}
     {trust&&<CosignerEditor projectId={active.project_id} cosigners={trust.cosigners??[]} frozen={!!(trust as {roles_frozen?:boolean}).roles_frozen} links={cosignLinks} onChanged={reloadProject}/>}
     <NotifyToggle projectId={active.project_id} disabled={busy||!!archived}/>
      <div className="action-group section-gap"><span className="action-label">{L('Project')}</span><button className="secondary" disabled={busy} onClick={duplicateDraft}>{L('Reuse as new draft')}</button><button className="secondary" onClick={exportProject}><Download size={15}/>{L('Export project JSON')}</button>{!archived&&<button className="secondary" disabled={busy} onClick={()=>{setActionError('');setProjectAction('archive');}}>{L('Archive project')}</button>}{history.every(v=>v.status==='pending')&&!trust?.legal_hold&&<button className="secondary danger" disabled={busy} onClick={()=>{setActionError('');setDeleteText('');setProjectAction('delete');}}>{L('Delete project')}</button>}</div>
      {trust&&<RetentionSettings projectId={active.project_id} settings={{retention_days:trust.retention_days??null,legal_hold:!!trust.legal_hold,legal_hold_reason:trust.legal_hold_reason??'',legal_hold_set:trust.legal_hold_set??null}} timeZone={timeZone} onChange={p=>setTrust(t=>t&&({...t,...p}))}/>}
      <InboundPanel projectId={active.project_id} timeZone={timeZone}/>
      {archived&&<p className="fine">{L('This project is archived: it is hidden from your list and nothing can be added to it until you restore it. Its signed record and review links are unchanged.')}</p>}{!history.every(v=>v.status==='pending')&&<p className="fine">{L('This project has a client decision on record, so it can be archived but not deleted. Deleting your whole account (Settings) removes everything.')}</p>}
     </details>
     </section>
  );
}
