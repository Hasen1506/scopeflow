'use client';
import {handedOut} from './handed-out';
import {ArrowUpRight,Copy,RefreshCw,BellRing} from 'lucide-react';
import {label} from '@/lib/scope';
import {formatInZone,daysAgo} from '@/lib/time';
import {ScopeCheck} from '../scope-check';
import {TrustSettings} from '../trust-settings';
import WhatsAppShare from '../components/slots/whatsapp-share';
import {revokedNote,decidedStatus} from '@/lib/review-link-copy';
import type {Ws} from './state';
import {stepState} from './step-state';

/** Who can answer on this link: said as it is, with the one thing that makes the answer worth more a field away. */
function linkNote({active,trust,otpChannels,clientEmail,savedEmail,setClientEmail,saveEmail,busy}:Ws){
  if(!active||active.status!=='pending')return <p className="fine">Anyone with this link can read this agreement.</p>;
  const to=trust?(trust.otp_channel==='email'?trust.client_email||savedEmail:trust.client_phone):'';
  if(trust?.require_otp&&to)return <p className="fine" data-testid="link-note">Anyone with this link can read it. To answer, they need the 6-digit code we send to {to}.</p>;
  const canAsk=!!trust&&!savedEmail&&trust.otp_channel==='email'&&otpChannels.includes('email');
  return <div data-testid="link-note"><p className="fine">Anyone with this link can read this version and decide on it.{canAsk?' Add your client’s email and they confirm with a 6-digit code, so the record shows it was them.':''}</p>
    {canAsk&&<label>Client email<span className="inline-field"><input type="email" autoComplete="off" maxLength={254} value={clientEmail} onChange={e=>setClientEmail(e.target.value)}/><button type="button" className="secondary" disabled={busy||!clientEmail.trim()} onClick={()=>void saveEmail()}>Save</button></span></label>}</div>;
}

export function approvalStep(w:Ws){const {refreshDecision,active,activeOv,ai,archived,busy,copy,cosigns,history,link,linkExpiresAt,next,otpChannels,receiptUrl,remind,savedEmail,sendFallback,setLinkAction,setReviseOpen,setTrust,timeZone,trust}=w;
  // Visual #16: the current version's review link stays visible (with Open and Copy) after the editor session, not only right after saving or copying.
  const reviewLink=link||(active&&!active.revoked&&typeof location!=='undefined'?location.origin+'/review/'+active.token:'');
  return (active&&<section id="step-approval" className="editor flow-step" data-state={stepState(w,'approval')} aria-labelledby="h-approval">
      <div className="step-head"><span className="step-num" aria-hidden="true">2</span><h3 id="h-approval">Approval</h3><span className={'tag status-'+active.status}>{label(active.status)}</span>{archived&&<span className="tag status-archived">Archived</span>}</div>
      {active.signer&&active.decided&&<p className="decision-line">{active.status==='approved'?'Approved':'Changes requested'} by {active.signer} · {formatInZone(active.decided,timeZone)}</p>}{active.comment&&<p className="line-list quote">{active.comment}</p>}
      <div className="actions section-gap">{active.status==='pending'&&<button className="secondary" disabled={busy} onClick={()=>void refreshDecision()}><RefreshCw size={15}/>Refresh decision</button>}{active.status==='pending'&&!archived&&!active.revoked&&next.kind==='send'&&!activeOv?.last_sent&&daysAgo(active.created).days>=1&&<button className="secondary" disabled={busy} onClick={()=>void remind(active)}><BellRing size={15}/>Send a reminder</button>}</div>
      {active.status==='pending'&&activeOv&&<p className="fine" role="note">{activeOv.viewed?<>The review link was opened {activeOv.viewed.count===1?'once':`${activeOv.viewed.count} times`}, most recently {formatInZone(activeOv.viewed.last,timeZone)}. Your own visits while signed in are not counted.</>:'The review link has not been opened yet. Your own visits while signed in are not counted.'}</p>}
      {active.status==='pending'&&activeOv?.last_sent&&<p className="fine">Last emailed {daysAgo(activeOv.last_sent).text}{activeOv.reminders?` · ${activeOv.reminders} reminder${activeOv.reminders>1?'s':''} sent${activeOv.reminders>=3?' (the most ContractLock sends for one version)':''}`:''}. Reminders go at most once a day.</p>}
      {reviewLink&&<div className="link-box"><label>Review link<input readOnly value={reviewLink} onFocus={e=>e.target.select()} onCopy={()=>handedOut(active)}/></label><div className="actions"><button className="secondary" onClick={()=>{handedOut(active);void copy(reviewLink);}}><Copy size={16}/>Copy link</button><a className="secondary" href={reviewLink} target="_blank" rel="noreferrer">Open review <ArrowUpRight size={16}/></a><WhatsAppShare kind="scope" values={{client:active.content.client,title:active.content.title,link:reviewLink}} phone={trust?.client_phone||null} projectId={active.project_id} onShare={()=>handedOut(active,'whatsapp')}/></div>{linkNote(w)}</div>}
      {sendFallback&&<div className="send-box" role="status"><p className="fine">Send this review link to {sendFallback.to}:</p><label>Review link<input readOnly value={sendFallback.review_url} onFocus={e=>e.target.select()}/></label><div className="actions"><button className="secondary" onClick={()=>copy(sendFallback.review_url)}><Copy size={16}/>Copy link</button><a className="secondary" href={sendFallback.mailto}>Open in mail app</a></div></div>}
     <details className="more link-options"><summary>Link and signing options</summary>
     {trust&&<TrustSettings projectId={active.project_id} settings={{...trust,client_email:savedEmail}} channels={otpChannels} pending={active.status==='pending'} expires={linkExpiresAt} cosigns={cosigns} approved={active.status==='approved'} timeZone={timeZone} onChange={p=>setTrust(t=>({...t,...p}))}/>}
      <div className="actions section-gap"><button className="secondary" disabled={busy} onClick={()=>setLinkAction('rotate')}>Replace review link</button><button className="secondary" disabled={busy||!!active.revoked} onClick={()=>setLinkAction('revoke')}>Revoke review link</button></div></details>
      {!!active.revoked&&<p className="fine">{revokedNote(decidedStatus(active.status))}</p>}
      {active.status!=='approved'&&!archived&&<ScopeCheck projectId={active.project_id} busy={busy} ai={ai} onRevise={()=>{setReviseOpen(true);document.getElementById('step-scope')?.scrollIntoView({behavior:'smooth',block:'start'});}}/>}
      {(history.length>1||!!history[0]?.decided)&&<div className="section-gap"><h4 className="h-sub">Decision history</h4>{history.map(v=><div className="history" key={v.id}><strong>Version {v.version} · {label(v.status)}</strong><span>{formatInZone(v.created,timeZone)}</span>{v.signer&&<p>{v.signer} · {formatInZone(v.decided,timeZone)}</p>}{v.comment&&<p className="line-list">{v.comment}</p>}{!v.revoked?<a className="help-link" href={'/review/'+v.token} target="_blank" rel="noreferrer">View fixed scope</a>:<span className="fine">Review link revoked</span>}{v.status!=='pending'&&v.decided&&<> · <a className="help-link" href={receiptUrl(v)} download>PDF receipt</a></>}</div>)}</div>}
     </section>
  );
}
