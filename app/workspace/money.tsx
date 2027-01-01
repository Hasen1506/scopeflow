'use client';
import {usePlace} from '@/app/use-place';
import Link from 'next/link';
import {useState} from 'react';
import {Download,Banknote,FolderArchive} from 'lucide-react';
import {toast} from '../toast';
import {Version,label,formatMoney,senderPays} from '@/lib/scope';
import {paymentAnswers,paymentsOf,paymentMethods,PAYMENT_METHOD_LABEL,refundableOf,paymentPanelState,feeToDate} from '@/lib/ledger';
import {InvoicePanel} from '../invoice-panel';
import {ClientNotices} from './client-notices';
import type {Agreement,LedgerEntry,PaymentLine} from '@/lib/ledger';
import {api,post,Skeleton,type ApiError} from '../ui';
import {amountStep,totals,totalsToDate} from '@/lib/money';
import {fromMinor,roundMajor,tidy,toMinor} from '@/lib/minor';
import {useWork} from '../use-work';
import type {Ws} from './state';
import {stepState} from './step-state';
import {PaidAhead} from '../look/paid-ahead';

/** Step 4: what the agreement says is owed, what has been received, what is still due, and the receipts. Real records only. */
export function PaymentPanel({version,agreement,entries,onlineDeposits,receiptUrl,history,archived,onRecorded,loaded=true,loadError='',onRetry}:{version:Version;agreement:Agreement|null;entries:LedgerEntry[];onlineDeposits:boolean|null;receiptUrl:(v:Version)=>string;history:Version[];archived:boolean;onRecorded:()=>void;loaded?:boolean;loadError?:string;onRetry?:()=>void}){
 const c=version.content,cur=c.currency,youPay=senderPays(c),decided=history.filter(v=>v.status!=='pending'&&v.decided);
 const {india}=usePlace(),{w,say,day}=useWork();
 const [formOpen,setFormOpen]=useState(false),[refundFor,setRefundFor]=useState<PaymentLine|'offline'|null>(null);
 const state=paymentPanelState({approved:version.status==='approved',loaded,agreement:!!agreement,error:loadError});
 if(state==='loading')return <Skeleton lines={3} cards={1} label={w('Loading payments…')}/>;
 if(state==='error')return <><p className="error" role="alert">{w('Couldn’t load the payment record ({why}).',{why:loadError})}{onRetry&&<> <button type="button" className="help-link" onClick={onRetry}>{w('Retry')}</button></>}</p>{decided.length>0&&<ReceiptList decided={decided} receiptUrl={receiptUrl}/>}</>;
 if(state==='quote'||!agreement){const q=totals(c);return <><p className="quiet">{w('Payment details are fixed when your client approves. Until then this is the quote on version {n}.',{n:version.version})}</p><dl className="pay-grid"><div><dt>{w('Quoted fee')}</dt><dd><span className="pay-fig">{formatMoney(c.fee,cur)}</span></dd></div>{q.tax_pct>0&&<div><dt>{w('Total with {tax}',{tax:q.tax_label})}</dt><dd><span className="pay-fig">{formatMoney(q.total,cur)}</span></dd></div>}{q.deposit_pct>0&&<div><dt>{w('Deposit on signature')}</dt><dd><span className="pay-fig">{formatMoney(q.deposit,cur)}</span></dd></div>}</dl>{decided.length>0&&<ReceiptList decided={decided} receiptUrl={receiptUrl}/>}</>;}
 const fee=feeToDate(agreement),now=totalsToDate(c,agreement),taxes=(now.taxes??[{label:now.tax_label,pct:now.tax_pct,fee}]).filter(x=>now.taxes||x.pct>0),taxLabel=now.tax_pct>0?now.tax_label:taxes.find(x=>x.pct>0)?.label??'',signed=totals(c),months=agreement.months;
 // C4/R1: money belongs to the project, so payments on an earlier (superseded) baseline still count towards
 // what is received, due and refundable, as on the statement.
 const {lines,paid}=paymentsOf(entries,cur);
 const balance=Math.max(0,roundMajor(now.total-paid,cur));const over=Math.max(0,roundMajor(paid-now.total,cur));
 const answers=new Map(youPay?paymentAnswers(entries).map(a=>[a.seq,a]):[]);
 const refundable=(l:PaymentLine)=>refundableOf(l,lines);
 const depositOpen=signed.deposit_pct>0&&paid<signed.deposit;
 return <>
  <dl className="pay-grid">
   <div><dt>{taxLabel?w(months?'Agreed so far with {tax}':'Agreed total with {tax}',{tax:taxLabel}):months?w('Agreed so far'):w('Agreed fee')}</dt><dd><span className="pay-fig">{formatMoney(now.total,cur)}</span><span className="pay-note">{months?`${[...agreement.earlier?.at??[],{months,fee_minor:toMinor(c.fee,cur)}].map(m=>w(m.months>1?'{n} months at {amount}':'{n} month at {amount}',{n:m.months,amount:formatMoney(fromMinor(m.fee_minor,cur),cur)})).join(' + ')}${taxLabel?' · ':''}`:''}{taxLabel?taxes.map(x=>x.pct>0?`${formatMoney(x.fee,cur)} + ${x.pct}% ${x.label}`:`${formatMoney(x.fee,cur)}, ${w('no tax')}`).join(' · '):''}{!months&&agreement.fee!==agreement.fee_base?`${now.tax_pct>0?' · ':''}${w('fee was {amount} at approval',{amount:formatMoney(agreement.fee_base,cur)})}`:''}</span></dd></div>
   {signed.deposit_pct>0&&<div><dt>{w('Deposit on signature')} ({signed.deposit_pct}%)</dt><dd><span className="pay-fig">{formatMoney(signed.deposit,cur)}</span><span className="pay-note">{!depositOpen?(youPay?w('Covered by what you paid'):w('Covered by payments received')):youPay?w('Pay it the way you agreed, then record it'):onlineDeposits?w('Your client can pay it on the review link'):w('Collect it the way you agreed, then record it')}</span></dd></div>}
   <div><dt>{youPay?w('You paid'):w('Received')}</dt><dd><span className="pay-fig">{formatMoney(paid,cur)}</span><span className="pay-note">{lines.length?w(lines.length>1?'{n} payments on the record':'{n} payment on the record',{n:lines.length}):w('Nothing recorded yet')}</span></dd></div>
   <div className={balance>0?'pay-due':'pay-clear'}><dt>{w('Balance due')}</dt><dd><span className="pay-fig">{formatMoney(balance,cur)}</span><span className="pay-note">{balance>0?(agreement.pending>0?w('Before pending change orders'):youPay?w('Still to pay'):w('Still to collect')):over>0?w('Paid in full, and {amount} more than agreed',{amount:formatMoney(over,cur)}):w('Paid in full')}</span></dd></div>
  </dl>
  {youPay&&!formOpen&&<PaidAhead content={c} agreement={agreement} entries={entries} today={today()}/>}
  {c.payment_terms&&<p className="line-list section-gap"><strong>{w('Payment terms')}</strong><br/>{c.payment_terms}</p>}
  {agreement.pending>0&&<p className="fine">{w(agreement.pending>1?'{n} change orders still awaiting the client: the agreed total changes only once they approve.':'{n} change order still awaiting the client: the agreed total changes only once they approve.',{n:agreement.pending})}</p>}
  <div className="section-gap"><div className="small-title"><h4 className="h-sub">{w('Payments')}</h4><div className="pay-actions"><a className="secondary" href={`/api/scopes/${version.project_id}/statement`} download><Download size={15}/>{w('Statement PDF')}</a><a className="secondary" href={`/api/scopes/${version.project_id}/dispute-pack`} download title={w('Every receipt, the statement, invoices, the signed record with its chain proof, timestamps and a BSA 2023 Section 63 certificate template, in one ZIP')}><FolderArchive size={15}/>{w('Dispute pack')}</a>{/* UX-C13: recording a payment is the main action here; the documents stay secondary. */}{!formOpen&&!archived&&<button className="primary" onClick={()=>setFormOpen(true)}><Banknote size={15}/>{w('Record a payment')}</button>}{!archived&&paid>0&&!refundFor&&<button className="secondary" onClick={()=>setRefundFor('offline')}>{w('Record a refund')}</button>}</div></div>
   {refundFor&&<RefundForm projectId={version.project_id} baseline={version.version} currency={(refundFor!=='offline'&&refundFor.currency)||cur} line={refundFor==='offline'?null:refundFor} max={refundFor==='offline'?paid:refundable(refundFor)} onDone={()=>{setRefundFor(null);onRecorded();}} onCancel={()=>setRefundFor(null)}/>}
   {formOpen&&<PaymentForm projectId={version.project_id} baseline={version.version} currency={cur} suggested={depositOpen?tidy(signed.deposit-paid):balance} balance={balance} youPay={youPay} ahead={youPay?value=><PaidAhead content={c} agreement={agreement} entries={entries} today={today()} adding={value}/>:undefined} onDone={()=>{setFormOpen(false);onRecorded();}} onCancel={()=>setFormOpen(false)}/>}
   {lines.length>0?<ul className="receipt-list payment-list">{lines.map(l=><li key={l.seq}><span><strong>{formatMoney(l.amount,l.currency??cur)}</strong> · {say(l.method)} · {day(l.received)}{l.reference&&<span className="quiet"> · {w('ref. {ref}',{ref:l.reference})}</span>}{l.note&&(l.source==='owner'||l.source==='refund')&&<span className="quiet"> · {l.note}</span>}</span><span className="fine">{l.source==='razorpay'||l.source==='stripe'?<>{w('Confirmed by {who}',{who:l.method})}{!archived&&refundable(l)>0&&<> · <button className="help-link" onClick={()=>setRefundFor(l)}>{w('Refund')}</button></>}</>:l.source==='refund'?(l.provider_refund_id?w('Refunded online'):w('Refund recorded by you')):answers.get(l.seq)?.state==='arrived'?<span className="ok-text">{w('{who} confirmed it arrived, {date}',{who:answers.get(l.seq)!.by,date:day(answers.get(l.seq)!.on)})}</span>:answers.get(l.seq)?.state==='missing'?<span className="warn-text">{w('{who} says it has not arrived, {date}',{who:answers.get(l.seq)!.by,date:day(answers.get(l.seq)!.on)})}{answers.get(l.seq)!.note&&<span className="block">“{answers.get(l.seq)!.note}”</span>}</span>:l.source==='owner'&&youPay?w('Recorded by you, not confirmed yet'):w('Recorded by you')}</span></li>)}</ul>:!formOpen&&<p className="fine">{w('Record money as it arrives (bank transfer, {how}, cash…). Each payment goes on the signed record your client sees, and the balance updates here and on your Projects home.',{how:india?'UPI':w('card')})}</p>}
   <p className="fine">{w('The statement PDF shows the agreed total, every payment on the record and the balance due.')} {youPay?w('They can download the same statement from their review link, and say there whether each payment arrived. Until they do, it is your word, so keep the bank reference.'):w('Send it with an invoice or a payment reminder; your client can download the same statement from their review link.')}</p>
  </div>
  {!youPay&&<InvoicePanel projectId={version.project_id} currency={cur} balance={balance} archived={archived}/>}
  {/* WS-09 mount (WS-06): invoice email status and WhatsApp share; nothing until WS-06 lands. */}
  {!youPay&&<ClientNotices projectId={version.project_id} reload={entries.length}/>}
  <ReceiptList decided={decided} receiptUrl={receiptUrl}/>
 </>;
}
/** A refund: through Razorpay or Stripe for an online payment (money goes back to the client's card or account), or one the creator made outside ContractLock. Either way it goes on the signed record. */
export function RefundForm({projectId,baseline,currency,line,max,onDone,onCancel}:{projectId:string;baseline:number;currency:string;line:PaymentLine|null;max:number;onDone:()=>void;onCancel:()=>void}){
 const [amount,setAmount]=useState(String(max)),[method,setMethod]=useState<(typeof paymentMethods)[number]>('bank_transfer'),[refunded,setRefunded]=useState(today()),[reference,setReference]=useState(''),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const {w,say}=useWork();
 const [requestId]=useState(()=>crypto.randomUUID());
 const n=Number(amount),value=Number.isFinite(n)?roundMajor(n,currency):NaN;
 async function submit(e:React.FormEvent){e.preventDefault();if(!(value>0)||value>max+0.005){setError(w('Enter an amount up to {amount}.',{amount:formatMoney(max,currency)}));return;}setBusy(true);setError('');try{
  if(line)await api(`/api/scopes/${projectId}/refunds`,post({payment_seq:line.seq,amount:value,note,request_id:requestId}));
  else await api(`/api/scopes/${projectId}/ledger`,post({kind:'refund',baseline_version:baseline,payload:{amount:value,method,refunded,reference,note},request_id:requestId}));
  toast.success(line?w('{amount} refunded through {who}.',{amount:formatMoney(value,currency),who:line.method}):w('Refund of {amount} recorded.',{amount:formatMoney(value,currency)}));onDone();}catch(err){setError((err as Error).message);}finally{setBusy(false);}}
 return <form className="ledger-form" aria-label={line?w('Refund an online payment'):w('Record a refund')} onSubmit={submit}>
  {line&&<p className="fine">{w('Refunds {amount} or less of the {who} payment {ref} back to your client through {who}. This cannot be undone.',{amount:formatMoney(max,currency),who:line.method,ref:line.reference})}</p>}
  <div className="two-col"><label>{w('Amount to refund ({cur})',{cur:currency})}<input type="number" min={amountStep(currency)} max={max} step={amountStep(currency)} inputMode="decimal" required value={amount} onChange={e=>setAmount(e.target.value)}/></label>{!line&&<label>{w('Refunded on')}<input type="date" required max={today()} value={refunded} onChange={e=>setRefunded(e.target.value)}/></label>}</div>
  {!line&&<div className="two-col"><label>{w('Method')}<select value={method} onChange={e=>setMethod(e.target.value as (typeof paymentMethods)[number])}>{paymentMethods.filter(m=>m!=='upi'||currency==='INR').map(m=><option key={m} value={m}>{say(PAYMENT_METHOD_LABEL[m])}</option>)}</select></label><label>{w('Reference')} <span className="quiet">· {w('optional')}</span><input maxLength={80} value={reference} onChange={e=>setReference(e.target.value)}/></label></div>}
  <label>{w('Reason')} <span className="quiet">· {w('shown to your client')}</span><input maxLength={500} placeholder={w('e.g. Deliverable D3 dropped by agreement')} value={note} onChange={e=>setNote(e.target.value)}/></label>
  {error&&<p className="error" role="alert">{error}</p>}
  <div className="actions"><button type="submit" className="primary" disabled={busy}>{busy?w('Refunding…'):line?w('Refund through {who}',{who:line.method}):w('Record refund')}</button><button type="button" className="secondary" disabled={busy} onClick={onCancel}>{w('Cancel')}</button></div>
 </form>;
}
/** Today in the viewer's own calendar (a payment that arrived this morning in Chennai is not "tomorrow"). */
export const today=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
/** Records money received outside ContractLock as a ledger entry (kind payment_received). */
export function PaymentForm({projectId,baseline,currency,suggested,balance,youPay=false,ahead,onDone,onCancel}:{youPay?:boolean;/** What this payment does to what you agreed, said before it is recorded. */ahead?:(value:number)=>React.ReactNode;projectId:string;baseline:number;currency:string;suggested:number;balance:number;onDone:()=>void;onCancel:()=>void}){
 const {india}=usePlace(),{w,say}=useWork();
 const [amount,setAmount]=useState(suggested>0?String(suggested):''),[method,setMethod]=useState<(typeof paymentMethods)[number]>('bank_transfer'),[received,setReceived]=useState(today()),[reference,setReference]=useState(''),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[twice,setTwice]=useState(false),[sure,setSure]=useState(0);
 const [requestId]=useState(()=>crypto.randomUUID());
 const value=Number(amount);
 async function record(e:React.FormEvent){e.preventDefault();if(!(value>0)){setError(youPay?w('Enter the amount you paid.'):w('Enter the amount you received.'));return;}
  // MON-17: an extra zero would sit on a record nobody can edit, so an amount above what is due is asked about once.
  if(value>balance&&sure!==value){setSure(value);setError(balance>0?w('{amount} is {more} more than the {due} still due. Check the amount. If it is right, record it.',{amount:formatMoney(value,currency),more:formatMoney(roundMajor(value-balance,currency),currency),due:formatMoney(balance,currency)}):w('Nothing is due any more. Record {amount} only if it was really paid on top.',{amount:formatMoney(value,currency)}));return;}
  setBusy(true);setError('');try{await api(`/api/scopes/${projectId}/ledger`,post({kind:'payment_received',baseline_version:baseline,payload:{amount:roundMajor(value,currency),method,received,reference,note},request_id:requestId,...(twice?{confirm_duplicate:true}:{})}));toast.success(w('{amount} recorded.',{amount:formatMoney(value,currency)}));onDone();}catch(err){setTwice((err as ApiError).code==='duplicate_reference');setError((err as Error).message);}finally{setBusy(false);}}
 return <form className="ledger-form" aria-label={w('Record a payment')} onSubmit={record}>
  <div className="two-col"><label>{youPay?w('Amount paid'):w('Amount received')} ({currency})<input type="number" min={amountStep(currency)} step={amountStep(currency)} inputMode="decimal" required value={amount} onChange={e=>setAmount(e.target.value)}/>{value>balance&&balance>0&&<span className="warn-text" role="status">{w('More than the {amount} still due.',{amount:formatMoney(balance,currency)})}</span>}</label><label>{youPay?w('Paid on'):w('Received on')}<input type="date" required max={today()} value={received} onChange={e=>setReceived(e.target.value)}/></label></div>
  <div className="two-col"><label>{w('Method')}<select value={method} onChange={e=>setMethod(e.target.value as (typeof paymentMethods)[number])}>{paymentMethods.filter(m=>m!=='upi'||currency==='INR').map(m=><option key={m} value={m}>{say(PAYMENT_METHOD_LABEL[m])}</option>)}</select></label><label>{w('Reference')} <span className="quiet">· {w('optional')}</span><input maxLength={80} placeholder={india?w('e.g. UTR or cheque number'):w('e.g. bank reference')} value={reference} onChange={e=>{setReference(e.target.value);setTwice(false);setError('');}}/></label></div>
  <label>{w('Note')} <span className="quiet">· {w('optional')}</span><input maxLength={500} placeholder={w('e.g. Deposit, second instalment')} value={note} onChange={e=>setNote(e.target.value)}/></label>
  {value>0&&ahead?.(value)}
  <p className="consequence">{w('Your client sees this on their record, and it cannot be edited or deleted later, so check the amount and date first.')}</p>
  {error&&<p className="error" role="alert">{error}</p>}
  <div className="actions"><button type="submit" className="primary" disabled={busy}>{busy?w('Recording…'):twice?w('It is another payment: record it'):sure>0&&sure===value?w('Yes, record {amount}',{amount:formatMoney(value,currency)}):w('Record payment')}</button><button type="button" className="secondary" disabled={busy} onClick={onCancel}>{w('Cancel')}</button></div>
 </form>;
}
export function ReceiptList({decided,receiptUrl}:{decided:Version[];receiptUrl:(v:Version)=>string}){const {w,say,rich}=useWork();return <div className="section-gap"><h4 className="h-sub">{w('Signed receipts')}</h4><ul className="receipt-list">{decided.map(v=><li key={v.id}><span>{w('Version {n}',{n:v.version})} · {say(label(v.status))}</span><span className="pay-actions"><a className="help-link" href={receiptUrl(v)} download aria-label={w('PDF receipt, version {n}',{n:v.version})}>{w('PDF receipt')}</a><a className="help-link" href={`/api/scopes/${v.project_id}/record?version=${v.version}`} download aria-label={w('Full record as JSON, version {n}',{n:v.version})}>{w('Full record (JSON)')}</a></span></li>)}</ul><p className="fine">{rich('Each PDF carries a QR code your client (or anyone) can check at {link}. The full record also proves itself without ContractLock.',{link:<Link className="help-link" href="/verify">{w('Verify a receipt')}</Link>})}</p></div>;}

export const paymentStep=(w:Ws)=><PaymentStep ws={w}/>;
function PaymentStep({ws}:{ws:Ws}){const {w}=useWork(),{active,archived,history,ledgerView,ledgerError,loadOverview,overview,receiptUrl,setLedgerReload}=ws;
  // AGR-03: money is recorded on the approved version in force, also while a newer version is out or was sent back.
  const inForce=active&&active.status!=='approved'?history.find(v=>v.version===ledgerView?.baseline?.version)??active:active;
  return (active&&inForce&&<section id="step-payment" className="editor flow-step" data-state={stepState(ws,'payment')} aria-labelledby="h-payment">
      <div className="step-head"><span className="step-num" aria-hidden="true">4</span><h3 id="h-payment">{w('Payment & receipts')}</h3></div>
      {inForce!==active&&<p className="muted-box" role="note">{w('These are the payments of version {a}, the agreement your client approved. It applies until they approve version {b}.',{a:inForce.version,b:active.version})}</p>}
      <PaymentPanel version={inForce} agreement={ledgerView?.agreement??null} entries={ledgerView?.entries??[]} onlineDeposits={overview?.online_deposits??null} receiptUrl={receiptUrl} history={history} archived={!!archived} loaded={!!ledgerView} loadError={ledgerError} onRetry={()=>setLedgerReload(n=>n+1)} onRecorded={()=>{setLedgerReload(n=>n+1);void loadOverview();}}/>
     </section>
  );
}
