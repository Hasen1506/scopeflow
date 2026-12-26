'use client';
// Shared building blocks of the restructured workspace: stage chip, the Scope → Approval → Changes → Payment
// tracker and the "next step" callout. Both themes, tokens only.
import {Check,AlertTriangle,Circle} from 'lucide-react';
import type {ReactNode} from 'react';
import {useWork} from './use-work';
import {STAGE_LABEL,type StageId,type Step} from '@/lib/stage';

export function StageChip({stage}:{stage:StageId}){const {say}=useWork();return <span className={'stage-chip stage-'+stage}>{say(STAGE_LABEL[stage])}</span>;}

/** Four steps as one line. Each step is a link to its section on the project page (keys 1–4 do the same). */
export function StageTracker({steps,compact=false,linked=true}:{steps:Step[];compact?:boolean;linked?:boolean}){
 const {say}=useWork();
 return <ol className={'tracker'+(compact?' compact':'')} aria-label={say('Project stages')}>{steps.map((s,i)=>{
  const icon=s.state==='done'?<Check size={compact?11:13} strokeWidth={2.4}/>:s.state==='attention'?<AlertTriangle size={compact?11:13} strokeWidth={2.2}/>:s.state==='current'?<Circle size={compact?8:9} fill="currentColor" strokeWidth={0}/>:<span className="tracker-num">{i+1}</span>;
  const body=<><span className="tracker-dot" aria-hidden="true">{icon}</span><span className="tracker-text"><span className="tracker-label">{say(s.label)}</span>{!compact&&<span className="tracker-note">{say(s.note)}</span>}</span></>;
  const sr=<span className="sr-only">{`: ${say(s.state==='todo'?'not started':s.state==='attention'?'needs attention':s.state)}, ${say(s.note)}`}</span>;
  return <li key={s.id} className={'tracker-step is-'+s.state} aria-current={s.state==='current'||s.state==='attention'?'step':undefined}>{linked?<a href={'#step-'+s.id}>{body}{sr}</a>:<span>{body}{sr}</span>}</li>;
 })}</ol>;
}

/** The one thing to do next on this screen. Actions are the real controls, never a copy of another button. */
export function NextStep({title,children,actions,tone='info'}:{title:ReactNode;children?:ReactNode;actions?:ReactNode;tone?:'info'|'attention'|'ok'}){
 const {say}=useWork();
 return <aside className={'next-step tone-'+tone} aria-label={say('Next step')}><div className="next-step-body"><p className="next-step-title">{title}</p>{children&&<p className="next-step-detail">{children}</p>}</div>{actions&&<div className="actions next-step-actions">{actions}</div>}</aside>;
}
