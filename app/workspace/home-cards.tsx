import Link from 'next/link';
import {BellRing,Copy,FilePlus2} from 'lucide-react';
import {money,formatMoney,type Version} from '@/lib/scope';
import {tidy} from '@/lib/minor';
import {stageOf,trackerSteps,nextStep,type StageId} from '@/lib/stage';
import {daysAgo} from '@/lib/time';
import {Say} from './next-actions';
import {Word} from '../use-work';
import type {WorkKey} from '@/lib/i18n/work';
import {STALE_DAYS,type OvProject,type Overview} from './types';

// Projects home: one card per project, its stage and next step, filtered and ordered by what needs the owner first.
export const PRIORITY:Record<StageId,number>={changes_requested:0,change_pending:1,awaiting:2,draft:3,approved:4,archived:5};
/** What the client did that waits for the owner (lib/stage.ts nextStep), from the overview row. */
export const clientDid=(ov:OvProject|undefined)=>({claimed:ov?.claims?[ov.claims,...ov.claims.more??[]].map(c=>formatMoney(c.amount,c.currency)).join(' + '):null,deliveryObjected:!!ov?.delivery_objected,openRequests:ov?.open_requests??0,paymentMissing:!!ov?.payment_missing,noPayDetails:!!ov?.no_pay_details,youPay:!!ov?.sender_pays,paidInFull:ov?.in_force!=null&&ov.balance===0&&!ov.sender_pays&&(ov.agreed_total??0)>0});
const rank=(c:Card)=>c.next.kind==='confirm_payment'||c.next.kind==='fix_delivery'||c.next.kind==='answer_request'||c.next.kind==='check_payment'?-1:PRIORITY[c.stage];
const L=(k:WorkKey,vars?:Record<string,string>)=><Word k={k} vars={vars}/>;
export type Card={s:Version;ov:OvProject|undefined;stage:StageId;steps:ReturnType<typeof trackerSteps>;next:ReturnType<typeof nextStep>};
export function homeCards(scopes:Version[],ovById:Map<string,OvProject>,overview:Overview|null,statusFilter:string,query:string){
 const cards=scopes.map(s=>{const ov=ovById.get(s.project_id);const input={saved:true,status:s.status,revoked:s.revoked,archived:s.archived,pendingChanges:ov?.pending_changes??0,inForce:s.status==='approved'?null:ov?.in_force??null,client:s.content.client,said:s.comment,...clientDid(ov)};return {s,ov,stage:stageOf(input),steps:trackerSteps(input),next:nextStep(input)};});
 const filtered=cards.filter(c=>(statusFilter==='archived'?c.stage==='archived':c.stage!=='archived'&&(statusFilter==='all'||c.stage===statusFilter))&&[c.s.content.title,c.s.content.client].some(x=>x.toLowerCase().includes(query.toLowerCase()))).sort((x,y)=>rank(x)-rank(y));
 // Money still owed on approved agreements (agreed total with tax, less every payment on the record), per currency.
 const owed=(overview?.projects??[]).filter(p=>!p.sender_pays&&(p.balance??0)>0&&cards.some(c=>c.s.project_id===p.project_id&&c.stage!=='archived'));
 const dueByCurrency=owed.reduce<Record<string,number>>((m,p)=>({...m,[p.currency]:tidy((m[p.currency]??0)+(p.balance??0))}),{}),dueCount=owed.length;
 return {cards,filtered,dueByCurrency,dueCount};
}
 /** How long an awaiting scope has waited since it was saved or last emailed, and whether a reminder is due. */
export const waiting=(c:Card)=>{const age=daysAgo(c.ov?.last_sent??c.s.created),reminders=c.ov?.reminders??0;return {age,reminders,due:c.stage==='awaiting'&&!c.s.revoked&&age.days>=STALE_DAYS&&reminders<3};};
type CardActions={busy:boolean;remind:(s:Version)=>Promise<void>;copy:(value:string,what?:string)=>Promise<void>;select:(s:Version,then?:'revise'|'change_order')=>Promise<void>};
export function cardActionFor(c:Card,{busy,remind,copy,select}:CardActions){
  const k=c.next.kind;
  if(k==='pay_details')return <Link className="secondary" href="/payments"><Say en="Add payment details"/></Link>;
  if(k==='confirm_payment')return <Link className="secondary" href="/payments"><Say en="Check and confirm"/></Link>;
  if(k==='send'&&waiting(c).due)return <button className="secondary" disabled={busy} onClick={()=>void remind(c.s)}><BellRing size={15}/><Say en="Send a reminder"/></button>;
  if((k==='send'||k==='copy_link')&&!c.s.revoked)return <button className="secondary" onClick={()=>void copy(location.origin+'/review/'+c.s.token,'Review link')}><Copy size={15}/><Say en="Copy review link"/></button>;
  if(k==='revise')return <button className="secondary" disabled={busy} onClick={()=>void select(c.s,'revise')}><Say en="Revise scope"/></button>;
  if(k==='change_order')return <button className="secondary" disabled={busy} onClick={()=>void select(c.s,'change_order')}><FilePlus2 size={15}/><Say en="Record change order"/></button>;
  return <button className="secondary" disabled={busy} onClick={()=>void select(c.s)}>{L('Open project')}</button>;
 }
/** What the project is worth now: the figure, then the one fact about it that matters (owed, paid, change waiting). */
export const amountLine=(c:Card)=>{const o=c.ov,cur=c.s.content.currency;if(!o)return <b>{money(c.s.content)}</b>;
  if(o.agreed_fee===null)return <b>{formatMoney(o.quoted_fee,cur)}</b>;
  const total=o.agreed_total??o.agreed_fee;
  return <><b>{formatMoney(total,cur)}</b>{o.pending_changes>0?<span className="warn-ink">{o.pending_value?L('{amount} waiting',{amount:`${o.pending_value>0?'+':''}${formatMoney(o.pending_value,cur)}`}):L('change waiting')}</span>:o.balance===0?<span>{L('Paid in full')}</span>:o.paid>0?<span>{L(o.sender_pays?'{amount} still to pay':'{amount} still due',{amount:formatMoney(o.balance??0,cur)})}</span>:o.deposit_due!==null?<span>{L(o.sender_pays?'{amount} deposit to pay':'{amount} deposit due',{amount:formatMoney(o.deposit_due,cur)})}</span>:null}</>;};
