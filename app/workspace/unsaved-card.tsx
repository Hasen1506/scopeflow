'use client';
import {useWork} from '../use-work';

/** The unsaved draft kept with the account: shown on the Projects home so it is not lost. */
export function UnsavedCard({title,sync,onOpen}:{title:string;sync:'saving'|'saved'|'error'|null;onOpen:()=>void}){const {w:L}=useWork();return <li className="project-row unsaved-card"><div className="pr-main"><h3 className="pc-title"><button type="button" className="pc-open" onClick={onOpen}>{title.trim()||L('Untitled draft')}</button></h3><p className="pr-sub">{sync==='error'?L('Not saved. Your account could not be reached; kept on this page and retrying'):L('Unsaved draft')}</p></div><div className="pr-action"><button className="secondary" onClick={onOpen}>{L('Continue draft')}</button></div></li>;}
