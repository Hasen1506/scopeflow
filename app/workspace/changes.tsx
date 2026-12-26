'use client';
import {LedgerPanel} from '../ledger-panel';
import type {Ws} from './state';
import {stepState} from './step-state';

export function changesStep(w:Ws,record=true){const {active,coSignal,ledgerReload,onLedgerView,onLedgerError,pendingCos,timeZone,openAsks,ai,signedIn,loadOverview}=w;
  return (active&&<section id="step-changes" className="editor flow-step" data-state={stepState(w,'changes')} aria-labelledby="h-changes">
      <div className="step-head"><span className="step-num" aria-hidden="true">3</span><h3 id="h-changes">Changes</h3>{openAsks>0?<span className="tag status-changes_requested">{openAsks} to answer</span>:pendingCos>0&&<span className="tag status-pending">{pendingCos} waiting</span>}</div>
      <LedgerPanel record={record} key={active.project_id+":"+active.version+":"+active.status} timeZone={timeZone} client={active.content.client} ai={signedIn?ai:null} projectId={active.project_id} reviewUrl={active.revoked?null:'/review/'+active.token} onView={onLedgerView} onLoadError={onLedgerError} openChangeOrder={coSignal} reload={ledgerReload} onMoney={()=>void loadOverview()}/>
     </section>
  );
}
