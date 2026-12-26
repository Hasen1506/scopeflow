import Link from 'next/link';
import type {Dispatch,SetStateAction} from 'react';
import {BellRing,Copy,Download,FilePlus2} from 'lucide-react';
import type {Version} from '@/lib/scope';
import WhatsAppShare from '../components/slots/whatsapp-share';
import {handedOut} from './handed-out';
import type {nextStep} from '@/lib/stage';
import type {CosignLink,OvProject} from './types';

/** Scroll to a section of the open project (the top when id is null), honouring reduced motion. */
export function toTop(id:string|null){const el=document.getElementById(id??'project-top');el?.scrollIntoView?.({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}

type NextCtx={toSign:CosignLink[];copy:(value:string,what?:string)=>Promise<void>;phone?:string|null;active:Version|null;next:ReturnType<typeof nextStep>;archived:string|null;activeOv:OvProject|undefined;busy:boolean;mailOn:boolean;
 remind:(s:Version)=>Promise<void>;sendForSignature:()=>Promise<void>;copyLinkToSend:()=>Promise<void>;copyReviewLink:()=>Promise<string|null>;setReviseOpen:(open:boolean)=>void;receiptUrl:(v:Version)=>string;
 setCoSignal:Dispatch<SetStateAction<number>>;setActionError:(m:string)=>void;setProjectAction:(a:'archive'|'restore'|'delete'|null)=>void};
/** The buttons in the open project's "next step" callout. */
export function nextActionsFor({toSign,copy,phone,active,next,archived,activeOv,busy,mailOn,remind,sendForSignature,copyLinkToSend,copyReviewLink,setReviseOpen,receiptUrl,setCoSignal,setActionError,setProjectAction}:NextCtx){
 return !active?null
  :next.kind==='confirm_payment'?<Link className="primary" href="/payments#claims-h">Check and confirm</Link>
  :next.kind==='countersign'?<>{toSign.map((l,i)=><button key={l.cosign_path} className={i?'secondary':'primary'} onClick={()=>void copy(location.origin+l.cosign_path,`Link for ${l.role}`)}><Copy size={15}/>Copy link for {l.role}</button>)}</>
  :next.kind==='pay_details'?<><Link className="primary" href="/payments">Add payment details</Link><a className="secondary" href={receiptUrl(active)} download><Download size={15}/>Download receipt</a></>
  :next.kind==='fix_delivery'?<a className="primary" href="#step-changes">Read what is missing</a>
  :next.kind==='check_payment'?<a className="primary" href="#step-payment">Read what they said</a>
  :next.kind==='answer_request'?<a className="primary" href="#step-changes">Answer it</a>
  :next.kind==='send'?<>{!archived&&(activeOv?.last_sent?<button className="primary" disabled={busy||activeOv.reminders>=3} onClick={()=>void remind(active)}><BellRing size={15}/>Send a reminder</button>:(mailOn?<button className="primary" disabled={busy} onClick={sendForSignature} title="Email the review link to the client">Send for signature</button>:<button className="primary" disabled={busy||!!active.revoked} onClick={()=>void copyLinkToSend()} aria-describedby="send-off-note"><Copy size={15}/>Copy link to send</button>))}{!archived&&!active.revoked&&!activeOv?.last_sent&&<WhatsAppShare kind="scope" editable={false} values={{client:active.content.client,title:active.content.title,link:location.origin+'/review/'+active.token}} phone={phone||null} projectId={active.project_id} onShare={()=>handedOut(active,'whatsapp')}/>}{(mailOn||archived||activeOv?.last_sent)&&<button className="secondary" disabled={!!active.revoked} onClick={copyReviewLink}><Copy size={15}/>Copy review link</button>}{!mailOn&&!archived&&!activeOv?.last_sent&&<p id="send-off-note" className="fine">Email isn’t set up here yet, so ContractLock can’t send it for you. This copies the review link to paste into your own email or chat.</p>}</>
  :next.kind==='copy_link'?<button className="primary" disabled={!!active.revoked} onClick={copyReviewLink}><Copy size={15}/>Copy review link</button>
  :next.kind==='revise'?<button className="primary" onClick={()=>{setReviseOpen(true);requestAnimationFrame(()=>toTop('step-scope'));}}>Revise scope</button>
  :next.kind==='change_order'?<><a className="primary" href={receiptUrl(active)} download><Download size={15}/>Download receipt</a><button className="secondary" disabled={busy} onClick={()=>setCoSignal(n=>n+1)}><FilePlus2 size={15}/>Record change order</button></>
  :next.kind==='restore'?<button className="primary" disabled={busy} onClick={()=>{setActionError('');setProjectAction('restore');}}>Restore project</button>
  :<a className="secondary" href="#step-approval">Go to approval</a>;
}
