'use client';
import {useEffect,useState} from 'react';
import {useAppLang} from '../components/app-lang-provider';
/**
 * Two things the workspace does for the service when an owner opens it: asks for any scheduled work that
 * is due (lib/jobs/index.ts), and says so when clients could not approve anything right now, before a link
 * is sent rather than after the client has tried.
 */
export function Upkeep(){const {strings}=useAppLang();const [paused,setPaused]=useState(false);
 useEffect(()=>{let live=true;
  fetch('/api/health',{cache:'no-store'}).then(r=>r.json()).then((h:{reason?:string})=>{if(live)setPaused(h.reason==='signing_not_dedicated');},()=>{});
  const t=setTimeout(()=>{fetch('/api/jobs/tick',{method:'POST',keepalive:true}).catch(()=>{});},4000);
  return()=>{live=false;clearTimeout(t);};},[]);
 return paused?<div className="try-banner" role="alert" data-testid="signing-paused"><p><b>{strings.editor.pausedBold}</b> {strings.editor.pausedBody}</p></div>:null;
}
