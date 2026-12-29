'use client';
import {handedOut} from './handed-out';
import {ArrowUpRight,Copy,RefreshCw,BellRing} from 'lucide-react';
import {label} from '@/lib/scope';
import {daysAgo} from '@/lib/time';
import {useWork,type Work} from '../use-work';
import {ScopeCheck} from '../scope-check';
import {TrustSettings} from '../trust-settings';
import WhatsAppShare from '../components/slots/whatsapp-share';
import {revokedNote,decidedStatus} from '@/lib/review-link-copy';
import type {Ws} from './state';
import {stepState} from './step-state';

/** Who can answer on this link: said as it is, with the one thing that makes the answer worth more a field away. */
function linkNote({active,trust,otpChannels,clientEmail,savedEmail,setClientEmail,saveEmail,busy}:Ws,w:Work['w']){
  if(!active||active.status!=='pending')return <p className="fine">{w('Anyone with this link can read this agreement.')}</p>;
  const to=trust?(trust.otp_channel==='email'?trust.client_email||savedEmail:trust.client_phone):'';
  if(trust?.require_otp&&to)return <p className="fine" data-testid="link-note">{w('Anyone with this link can read it. To answer, they need the 6-digit code we send to {to}.',{to})}</p>;
  const canAsk=!!trust&&!savedEmail&&trust.otp_channel==='email'&&otpChannels.includes('email');
  return <div data-testid="link-note"><p className="fine">{w('Anyone with this link can read this version and decide on it.')}{canAsk?' '+w('Add your client’s email and they confirm with a 6-digit code, so the record shows it was them.'):''}</p>
    {canAsk&&<label>{w('Client email')}<span className="inline-field"><input type="email" autoComplete="off" maxLength={254} value={clientEmail} onChange={e=>setClientEmail(e.target.value)}/><button type="button" className="secondary" disabled={busy||!clientEmail.trim()} onClick={()=>void saveEmail()}>{w('Save')}</button></span></label>}</div>;
}

export const approvalStep=(w:Ws)=><ApprovalStep ws={w}/>;
function ApprovalStep({ws}:{ws:Ws}){const {w,say,at,ago}=useWork(),{refreshDecision,active,activeOv,ai,archived,busy,copy,cosigns,history,link,linkExpiresAt,next,otpChannels,receiptUrl,remind,savedEmail,sendFallback,setLinkAction,setReviseOpen,setTrust,timeZone,trust}=ws;
  // Visual #16: the current version's review link stays visible (with Open and Copy) after the editor session, not only right after saving or copying.
  const reviewLink=link||(active&&!active.revoked&&typeof location!=='undefined'?location.origin+'/review/'+active.token:'');
  return (active&&<section id="step-approval" className="editor flow-step" data-state={stepState(ws,'approval')} aria-labelledby="h-approval">
      <div className="step-head"><span className="step-num" aria-hidden="true">2</span><h3 id="h-approval">{w('Approval')}</h3><span className={'tag status-'+active.status}>{say(label(active.status))}</span>{archived&&<span className="tag status-archived">{w('Archived')}</span>}</div>
      {active.signer&&active.decided&&<p className="decision-line">{active.status==='approved'?w('Approved by {who}',{who:active.signer}):w('Changes requested by {who}',{who:active.signer})} · {at(active.decided,timeZone)}</p>}{active.comment&&<p className="line-list quote">{active.comment}</p>}
      <div className="actions section-gap">{active.status==='pending'&&<button className="secondary" disabled={busy} onClick={()=>void refreshDecision()}><RefreshCw size={15}/>{w('Refresh decision')}</button>}{active.status==='pending'&&!archived&&!active.revoked&&next.kind==='send'&&!activeOv?.last_sent&&daysAgo(active.created).days>=1&&<button className="secondary" disabled={busy} onClick={()=>void remind(active)}><BellRing size={15}/>{w('Send a reminder')}</button>}</div>
      {active.status==='pending'&&trust?.currency_fixed&&trust.currency_fixed!==active.content.currency&&<p className="muted-box warn-box" data-testid="other-currency">{w('Your client can’t approve this version: it is in {other}, and money is already recorded in {code}. Save it again in {code}.',{other:active.content.currency,code:trust.currency_fixed})}</p>}
      {active.status==='pending'&&activeOv&&<p className="fine" role="note">{activeOv.viewed?activeOv.viewed.count===1?w('The review link was opened once, most recently {date}. Your own visits while signed in are not counted.',{date:at(activeOv.viewed.last,timeZone)}):w('The review link was opened {n} times, most recently {date}. Your own visits while signed in are not counted.',{n:activeOv.viewed.count,date:at(activeOv.viewed.last,timeZone)}):w('The review link has not been opened yet. Your own visits while signed in are not counted.')}</p>}
      {active.status==='pending'&&activeOv?.last_sent&&<p className="fine">{w('Last emailed {when}',{when:ago(activeOv.last_sent)})}{activeOv.reminders?` · ${w(activeOv.reminders>1?'{n} reminders sent':'{n} reminder sent',{n:activeOv.reminders})}${activeOv.reminders>=3?` ${w('(the most ContractLock sends for one version)')}`:''}`:''}. {w('Reminders go at most once a day.')}</p>}
      {reviewLink&&<div className="link-box"><label>{w('Review link')}<input readOnly value={reviewLink} onFocus={e=>e.target.select()} onCopy={()=>handedOut(active)}/></label><div className="actions"><button className="secondary" onClick={()=>{handedOut(active);void copy(reviewLink);}}><Copy size={16}/>{w('Copy link')}</button><a className="secondary" href={reviewLink} target="_blank" rel="noreferrer">{w('Open review')} <ArrowUpRight size={16}/></a><WhatsAppShare kind="scope" values={{client:active.content.client,title:active.content.title,link:reviewLink}} phone={trust?.client_phone||null} projectId={active.project_id} onShare={()=>handedOut(active,'whatsapp')}/></div>{linkNote(ws,w)}</div>}
      {sendFallback&&<div className="send-box" role="status"><p className="fine">{w('Send this review link to {to}:',{to:sendFallback.to})}</p><label>{w('Review link')}<input readOnly value={sendFallback.review_url} onFocus={e=>e.target.select()}/></label><div className="actions"><button className="secondary" onClick={()=>copy(sendFallback.review_url)}><Copy size={16}/>{w('Copy link')}</button><a className="secondary" href={sendFallback.mailto}>{w('Open in mail app')}</a></div></div>}
     <details className="more link-options"><summary>{w('Link and signing options')}</summary>
     {trust&&<TrustSettings projectId={active.project_id} settings={{...trust,client_email:savedEmail}} channels={otpChannels} pending={active.status==='pending'} expires={linkExpiresAt} cosigns={cosigns} approved={active.status==='approved'} timeZone={timeZone} onChange={p=>setTrust(t=>({...t,...p}))}/>}
      <div className="actions section-gap"><button className="secondary" disabled={busy} onClick={()=>setLinkAction('rotate')}>{w('Replace review link')}</button><button className="secondary" disabled={busy||!!active.revoked} onClick={()=>setLinkAction('revoke')}>{w('Revoke review link')}</button></div></details>
      {!!active.revoked&&<p className="fine">{say(revokedNote(decidedStatus(active.status)))}</p>}
      {active.status!=='approved'&&!archived&&<ScopeCheck projectId={active.project_id} busy={busy} ai={ai} onRevise={()=>{setReviseOpen(true);document.getElementById('step-scope')?.scrollIntoView({behavior:'smooth',block:'start'});}}/>}
      {(history.length>1||!!history[0]?.decided)&&<div className="section-gap"><h4 className="h-sub">{w('Decision history')}</h4>{history.map(v=><div className="history" key={v.id}><strong>{w('Version {n}',{n:v.version})} · {say(label(v.status))}</strong><span>{at(v.created,timeZone)}</span>{v.signer&&<p>{v.signer} · {at(v.decided,timeZone)}</p>}{v.comment&&<p className="line-list">{v.comment}</p>}{!v.revoked?<a className="help-link" href={'/review/'+v.token} target="_blank" rel="noreferrer">{w('View fixed scope')}</a>:<span className="fine">{w('Review link revoked')}</span>}{v.status!=='pending'&&v.decided&&<> · <a className="help-link" href={receiptUrl(v)} download>{w('PDF receipt')}</a></>}</div>)}</div>}
     </section>
  );
}
