'use client';
import {usePlace} from '@/app/use-place';
import Link from 'next/link';
import {useState} from 'react';
import {Download,Banknote,FolderArchive} from 'lucide-react';
import {toast} from 'sonner';
import {Version,label,formatMoney,senderPays} from '@/lib/scope';
import {paymentAnswers,paymentsOf,paymentMethods,PAYMENT_METHOD_LABEL,refundableOf,paymentPanelState,feeToDate} from '@/lib/ledger';
import {InvoicePanel} from '../invoice-panel';
import {ClientNotices} from './client-notices';
import type {Agreement,LedgerEntry,PaymentLine} from '@/lib/ledger';
import {api,post,Skeleton,type ApiError} from '../ui';
import {amountStep,totals} from '@/lib/money';
import {roundMajor,tidy} from '@/lib/minor';
import {formatDay} from '@/lib/time';
import type {Ws} from './state';
import {stepState} from './step-state';
import {PaidAhead} from '../look/paid-ahead';

/** Step 4: what the agreement says is owed, what has been received, what is still due, and the receipts. Real records only. */
export function PaymentPanel({version,agreement,entries,onlineDeposits,receiptUrl,history,archived,onRecorded,loaded=true,loadError='',onRetry}:{version:Version;agreement:Agreement|null;entries:LedgerEntry[];onlineDeposits:boolean|null;receiptUrl:(v:Version)=>string;history:Version[];archived:boolean;onRecorded:()=>void;loaded?:boolean;loadError?:string;onRetry?:()=>void}){
 const c=version.content,cur=c.currency,youPay=senderPays(c),decided=history.filter(v=>v.status!=='pending'&&v.decided);
 const {india}=usePlace();
 const [formOpen,setFormOpen]=useState(false),[refundFor,setRefundFor]=useState<PaymentLine|'offline'|null>(null);
 const state=paymentPanelState({approved:version.status==='approved',loaded,agreement:!!agreement,error:loadError});
 if(state==='loading')return <Skeleton lines={3} cards={1} label="Loading payments…"/>;
 if(state==='error')return <><p className="error" role="alert">Couldn’t load the payment record ({loadError}).{onRetry&&<> <button type="button" className="help-link" onClick={onRetry}>Retry</button></>}</p>{decided.length>0&&<ReceiptList decided={decided} receiptUrl={receiptUrl}/>}</>;
 if(state==='quote'||!agreement){const q=totals(c);return <><p className="quiet">Payment details are fixed when your client approves. Until then this is the quote on version {version.version}.</p><dl className="pay-grid"><div><dt>Quoted fee</dt><dd><span className="pay-fig">{formatMoney(c.fee,cur)}</span></dd></div>{q.tax_pct>0&&<div><dt>Total with {q.tax_label}</dt><dd><span className="pay-fig">{formatMoney(q.total,cur)}</span></dd></div>}{q.deposit_pct>0&&<div><dt>Deposit on signature</dt><dd><span className="pay-fig">{formatMoney(q.deposit,cur)}</span></dd></div>}</dl>{decided.length>0&&<ReceiptList decided={decided} receiptUrl={receiptUrl}/>}</>;}
 const fee=feeToDate(agreement),now=totals(c,fee),signed=totals(c),months=agreement.months;
 // C4/R1: money belongs to the project, so payments on an earlier (superseded) baseline still count towards
 // what is received, due and refundable, as on the statement.
 const {lines,paid}=paymentsOf(entries);
 const balance=Math.max(0,roundMajor(now.total-paid,cur));const over=Math.max(0,roundMajor(paid-now.total,cur));
 const answers=new Map(youPay?paymentAnswers(entries).map(a=>[a.seq,a]):[]);
 const refundable=(l:PaymentLine)=>refundableOf(l,lines);
 const depositOpen=signed.deposit_pct>0&&paid<signed.deposit;
 return <>
  <dl className="pay-grid">
   <div><dt>{now.tax_pct>0?`Agreed ${months?'so far':'total'} with ${now.tax_label}`:months?'Agreed so far':'Agreed fee'}</dt><dd><span className="pay-fig">{formatMoney(now.total,cur)}</span><span className="pay-note">{months?`${months} month${months>1?'s':''} at ${formatMoney(c.fee,cur)}${now.tax_pct>0?' · ':''}`:''}{now.tax_pct>0?`${formatMoney(fee,cur)} + ${now.tax_pct}% ${now.tax_label}`:''}{!months&&agreement.fee!==agreement.fee_base?`${now.tax_pct>0?' · ':''}fee was ${formatMoney(agreement.fee_base,cur)} at approval`:''}</span></dd></div>
   {signed.deposit_pct>0&&<div><dt>Deposit on signature ({signed.deposit_pct}%)</dt><dd><span className="pay-fig">{formatMoney(signed.deposit,cur)}</span><span className="pay-note">{!depositOpen?(youPay?'Covered by what you paid':'Covered by payments received'):youPay?'Pay it the way you agreed, then record it':onlineDeposits?'Your client can pay it on the review link':'Collect it the way you agreed, then record it'}</span></dd></div>}
   <div><dt>{youPay?'You paid':'Received'}</dt><dd><span className="pay-fig">{formatMoney(paid,cur)}</span><span className="pay-note">{lines.length?`${lines.length} payment${lines.length>1?'s':''} on the record`:'Nothing recorded yet'}</span></dd></div>
   <div className={balance>0?'pay-due':'pay-clear'}><dt>Balance due</dt><dd><span className="pay-fig">{formatMoney(balance,cur)}</span><span className="pay-note">{balance>0?(agreement.pending>0?'Before pending change orders':youPay?'Still to pay':'Still to collect'):over>0?`Paid in full, and ${formatMoney(over,cur)} more than agreed`:'Paid in full'}</span></dd></div>
  </dl>
  {youPay&&!formOpen&&<PaidAhead content={c} agreement={agreement} entries={entries} today={today()}/>}
  {c.payment_terms&&<p className="line-list section-gap"><strong>Payment terms</strong><br/>{c.payment_terms}</p>}
  {agreement.pending>0&&<p className="fine">{agreement.pending} change order{agreement.pending>1?'s':''} still awaiting the client: the agreed total changes only once they approve.</p>}
  <div className="section-gap"><div className="small-title"><h4 className="h-sub">Payments</h4><div className="pay-actions"><a className="secondary" href={`/api/scopes/${version.project_id}/statement`} download><Download size={15}/>Statement PDF</a><a className="secondary" href={`/api/scopes/${version.project_id}/dispute-pack`} download title="Every receipt, the statement, invoices, the signed record with its chain proof, timestamps and a BSA 2023 Section 63 certificate template, in one ZIP"><FolderArchive size={15}/>Dispute pack</a>{/* UX-C13: recording a payment is the main action here; the documents stay secondary. */}{!formOpen&&!archived&&<button className="primary" onClick={()=>setFormOpen(true)}><Banknote size={15}/>Record a payment</button>}{!archived&&paid>0&&!refundFor&&<button className="secondary" onClick={()=>setRefundFor('offline')}>Record a refund</button>}</div></div>
   {refundFor&&<RefundForm projectId={version.project_id} baseline={version.version} currency={cur} line={refundFor==='offline'?null:refundFor} max={refundFor==='offline'?paid:refundable(refundFor)} onDone={()=>{setRefundFor(null);onRecorded();}} onCancel={()=>setRefundFor(null)}/>}
   {formOpen&&<PaymentForm projectId={version.project_id} baseline={version.version} currency={cur} suggested={depositOpen?tidy(signed.deposit-paid):balance} balance={balance} youPay={youPay} ahead={youPay?value=><PaidAhead content={c} agreement={agreement} entries={entries} today={today()} adding={value}/>:undefined} onDone={()=>{setFormOpen(false);onRecorded();}} onCancel={()=>setFormOpen(false)}/>}
   {lines.length>0?<ul className="receipt-list payment-list">{lines.map(l=><li key={l.seq}><span><strong>{formatMoney(l.amount,cur)}</strong> · {l.method} · {formatDay(l.received)}{l.reference&&<span className="quiet"> · ref. {l.reference}</span>}{l.note&&(l.source==='owner'||l.source==='refund')&&<span className="quiet"> · {l.note}</span>}</span><span className="fine">{l.source==='razorpay'||l.source==='stripe'?<>Confirmed by {l.method}{!archived&&refundable(l)>0&&<> · <button className="help-link" onClick={()=>setRefundFor(l)}>Refund</button></>}</>:l.source==='refund'?(l.provider_refund_id?'Refunded online':'Refund recorded by you'):answers.get(l.seq)?.state==='arrived'?<span className="ok-text">{`${answers.get(l.seq)!.by} confirmed it arrived, ${formatDay(answers.get(l.seq)!.on)}`}</span>:answers.get(l.seq)?.state==='missing'?<span className="warn-text">{`${answers.get(l.seq)!.by} says it has not arrived, ${formatDay(answers.get(l.seq)!.on)}`}{answers.get(l.seq)!.note&&<span className="block">“{answers.get(l.seq)!.note}”</span>}</span>:l.source==='owner'&&youPay?'Recorded by you, not confirmed yet':'Recorded by you'}</span></li>)}</ul>:!formOpen&&<p className="fine">Record money as it arrives (bank transfer, {india?'UPI':'card'}, cash…). Each payment goes on the signed record your client sees, and the balance updates here and on your Projects home.</p>}
   <p className="fine">The statement PDF shows the agreed total, every payment on the record and the balance due. {youPay?'They can download the same statement from their review link, and say there whether each payment arrived. Until they do, it is your word, so keep the bank reference.':'Send it with an invoice or a payment reminder; your client can download the same statement from their review link.'}</p>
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
 const [requestId]=useState(()=>crypto.randomUUID());
 const n=Number(amount),value=Number.isFinite(n)?roundMajor(n,currency):NaN;
 async function submit(e:React.FormEvent){e.preventDefault();if(!(value>0)||value>max+0.005){setError(`Enter an amount up to ${formatMoney(max,currency)}.`);return;}setBusy(true);setError('');try{
  if(line)await api(`/api/scopes/${projectId}/refunds`,post({payment_seq:line.seq,amount:value,note,request_id:requestId}));
  else await api(`/api/scopes/${projectId}/ledger`,post({kind:'refund',baseline_version:baseline,payload:{amount:value,method,refunded,reference,note},request_id:requestId}));
  toast.success(line?`${formatMoney(value,currency)} refunded through ${line.method}.`:`Refund of ${formatMoney(value,currency)} recorded.`);onDone();}catch(err){setError((err as Error).message);}finally{setBusy(false);}}
 return <form className="ledger-form" aria-label={line?'Refund an online payment':'Record a refund'} onSubmit={submit}>
  {line&&<p className="fine">Refunds {formatMoney(max,currency)} or less of the {line.method} payment {line.reference} back to your client through {line.method}. This cannot be undone.</p>}
  <div className="two-col"><label>Amount to refund ({currency})<input type="number" min={amountStep(currency)} max={max} step={amountStep(currency)} inputMode="decimal" required value={amount} onChange={e=>setAmount(e.target.value)}/></label>{!line&&<label>Refunded on<input type="date" required max={today()} value={refunded} onChange={e=>setRefunded(e.target.value)}/></label>}</div>
  {!line&&<div className="two-col"><label>Method<select value={method} onChange={e=>setMethod(e.target.value as (typeof paymentMethods)[number])}>{paymentMethods.filter(m=>m!=='upi'||currency==='INR').map(m=><option key={m} value={m}>{PAYMENT_METHOD_LABEL[m]}</option>)}</select></label><label>Reference <span className="quiet">· optional</span><input maxLength={80} value={reference} onChange={e=>setReference(e.target.value)}/></label></div>}
  <label>Reason <span className="quiet">· shown to your client</span><input maxLength={500} placeholder="e.g. Deliverable D3 dropped by agreement" value={note} onChange={e=>setNote(e.target.value)}/></label>
  {error&&<p className="error" role="alert">{error}</p>}
  <div className="actions"><button type="submit" className="primary" disabled={busy}>{busy?'Refunding…':line?'Refund through '+line.method:'Record refund'}</button><button type="button" className="secondary" disabled={busy} onClick={onCancel}>Cancel</button></div>
 </form>;
}
/** Today in the viewer's own calendar (a payment that arrived this morning in Chennai is not "tomorrow"). */
export const today=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
/** Records money received outside ContractLock as a ledger entry (kind payment_received). */
export function PaymentForm({projectId,baseline,currency,suggested,balance,youPay=false,ahead,onDone,onCancel}:{youPay?:boolean;/** What this payment does to what you agreed, said before it is recorded. */ahead?:(value:number)=>React.ReactNode;projectId:string;baseline:number;currency:string;suggested:number;balance:number;onDone:()=>void;onCancel:()=>void}){
 const {india}=usePlace();
 const [amount,setAmount]=useState(suggested>0?String(suggested):''),[method,setMethod]=useState<(typeof paymentMethods)[number]>('bank_transfer'),[received,setReceived]=useState(today()),[reference,setReference]=useState(''),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[twice,setTwice]=useState(false),[sure,setSure]=useState(0);
 const [requestId]=useState(()=>crypto.randomUUID());
 const value=Number(amount);
 async function record(e:React.FormEvent){e.preventDefault();if(!(value>0)){setError(youPay?'Enter the amount you paid.':'Enter the amount you received.');return;}
  // MON-17: an extra zero would sit on a record nobody can edit, so an amount above what is due is asked about once.
  if(value>balance&&sure!==value){setSure(value);setError(balance>0?`${formatMoney(value,currency)} is ${formatMoney(roundMajor(value-balance,currency),currency)} more than the ${formatMoney(balance,currency)} still due. Check the amount. If it is right, record it.`:`Nothing is due any more. Record ${formatMoney(value,currency)} only if it was really paid on top.`);return;}
  setBusy(true);setError('');try{await api(`/api/scopes/${projectId}/ledger`,post({kind:'payment_received',baseline_version:baseline,payload:{amount:roundMajor(value,currency),method,received,reference,note},request_id:requestId,...(twice?{confirm_duplicate:true}:{})}));toast.success(`${formatMoney(value,currency)} recorded.`);onDone();}catch(err){setTwice((err as ApiError).code==='duplicate_reference');setError((err as Error).message);}finally{setBusy(false);}}
 return <form className="ledger-form" aria-label="Record a payment" onSubmit={record}>
  <div className="two-col"><label>{youPay?'Amount paid':'Amount received'} ({currency})<input type="number" min={amountStep(currency)} step={amountStep(currency)} inputMode="decimal" required value={amount} onChange={e=>setAmount(e.target.value)}/>{value>balance&&balance>0&&<span className="warn-text" role="status">More than the {formatMoney(balance,currency)} still due.</span>}</label><label>{youPay?'Paid on':'Received on'}<input type="date" required max={today()} value={received} onChange={e=>setReceived(e.target.value)}/></label></div>
  <div className="two-col"><label>Method<select value={method} onChange={e=>setMethod(e.target.value as (typeof paymentMethods)[number])}>{paymentMethods.filter(m=>m!=='upi'||currency==='INR').map(m=><option key={m} value={m}>{PAYMENT_METHOD_LABEL[m]}</option>)}</select></label><label>Reference <span className="quiet">· optional</span><input maxLength={80} placeholder={india?'e.g. UTR or cheque number':'e.g. bank reference'} value={reference} onChange={e=>{setReference(e.target.value);setTwice(false);setError('');}}/></label></div>
  <label>Note <span className="quiet">· optional</span><input maxLength={500} placeholder="e.g. Deposit, second instalment" value={note} onChange={e=>setNote(e.target.value)}/></label>
  {value>0&&ahead?.(value)}
  <p className="consequence">Your client sees this on their record, and it cannot be edited or deleted later, so check the amount and date first.</p>
  {error&&<p className="error" role="alert">{error}</p>}
  <div className="actions"><button type="submit" className="primary" disabled={busy}>{busy?'Recording…':twice?'It is another payment: record it':sure>0&&sure===value?`Yes, record ${formatMoney(value,currency)}`:'Record payment'}</button><button type="button" className="secondary" disabled={busy} onClick={onCancel}>Cancel</button></div>
 </form>;
}
export function ReceiptList({decided,receiptUrl}:{decided:Version[];receiptUrl:(v:Version)=>string}){return <div className="section-gap"><h4 className="h-sub">Signed receipts</h4><ul className="receipt-list">{decided.map(v=><li key={v.id}><span>Version {v.version} · {label(v.status)}</span><span className="pay-actions"><a className="help-link" href={receiptUrl(v)} download aria-label={`PDF receipt, version ${v.version}`}>PDF receipt</a><a className="help-link" href={`/api/scopes/${v.project_id}/record?version=${v.version}`} download aria-label={`Full record as JSON, version ${v.version}`}>Full record (JSON)</a></span></li>)}</ul><p className="fine">Each PDF carries a QR code your client (or anyone) can check at <Link className="help-link" href="/verify">Verify a receipt</Link>. The full record also proves itself without ContractLock.</p></div>;}

export function paymentStep(w:Ws){const {active,archived,history,ledgerView,ledgerError,loadOverview,overview,receiptUrl,setLedgerReload}=w;
  // AGR-03: money is recorded on the approved version in force, also while a newer version is out or was sent back.
  const inForce=active&&active.status!=='approved'?history.find(v=>v.version===ledgerView?.baseline?.version)??active:active;
  return (active&&inForce&&<section id="step-payment" className="editor flow-step" data-state={stepState(w,'payment')} aria-labelledby="h-payment">
      <div className="step-head"><span className="step-num" aria-hidden="true">4</span><h3 id="h-payment">Payment &amp; receipts</h3></div>
      {inForce!==active&&<p className="muted-box" role="note">These are the payments of version {inForce.version}, the agreement your client approved. It applies until they approve version {active.version}.</p>}
      <PaymentPanel version={inForce} agreement={ledgerView?.agreement??null} entries={ledgerView?.entries??[]} onlineDeposits={overview?.online_deposits??null} receiptUrl={receiptUrl} history={history} archived={!!archived} loaded={!!ledgerView} loadError={ledgerError} onRetry={()=>setLedgerReload(n=>n+1)} onRecorded={()=>{setLedgerReload(n=>n+1);void loadOverview();}}/>
     </section>
  );
}
