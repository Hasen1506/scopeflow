'use client';
import {useState} from 'react';
import {toast} from 'sonner'; // not ./toast: that one brings the owner's word lists (16 KiB) to every client's page
import {fill} from '@/lib/i18n/side-strings';
import {LOOK_STRINGS} from '@/lib/i18n/look-strings';
import {useAppLang} from './components/app-lang-provider';
import {clearOnlyInThisBrowser,forgetOnSignOut,onlyInThisBrowser} from '@/lib/private-storage';
import {Dialog,DialogContent,DialogDescription,DialogTitle} from '@/components/ui/dialog';
import {leaveTo} from '@/lib/navigate';
import {useAuth} from '@/lib/auth/client';

/** Signing out, the same in both looks. */
export function useSignOut(){
 const {user,signOutUser}=useAuth(),t=LOOK_STRINGS[useAppLang().lang];
 // U4: one sign-out at a time; a failure says so instead of doing nothing.
 const [signingOut,setSigningOut]=useState(false);
 // TRU-05: drafts set aside and private notes exist only in this browser, so the person decides whether they stay.
 const [leaving,setLeaving]=useState<{drafts:number;notes:number}|null>(null);
 const signOut=async(clear:boolean)=>{if(signingOut)return;setSigningOut(true);try{const pending:Promise<unknown>[]=[];window.dispatchEvent(new CustomEvent('scopeflow:flush',{detail:pending}));await Promise.allSettled(pending);await signOutUser();forgetOnSignOut(user?.uid??null);if(clear)await clearOnlyInThisBrowser(user?.uid??null);/* A full page load, so nothing of this account stays in memory. */leaveTo('/auth/sign-in');}catch(e){toast.error(fill(t.outFailed,{why:(e as Error).message||t.outTry}));}finally{setSigningOut(false);}};
 const ask=()=>{let kept={drafts:0,notes:0};try{kept=onlyInThisBrowser(localStorage,user?.uid??null);}catch{/* storage unavailable */}if(kept.drafts||kept.notes)setLeaving(kept);else void signOut(false);};
 const kept=({drafts,notes}:{drafts:number;notes:number})=>{const a=drafts===1?t.leaveDrafts1:fill(t.leaveDraftsN,{n:drafts}),b=notes===1?t.leaveNotes1:fill(t.leaveNotesN,{n:notes});return drafts&&notes?fill(t.leaveBoth,{a,b}):drafts?a:b;};
 const dialog=<Dialog open={!!leaving} onOpenChange={o=>{if(!o&&!signingOut)setLeaving(null);}}><DialogContent>{leaving&&<><DialogTitle>{t.leaveTitle}</DialogTitle><DialogDescription>{fill(leaving.drafts+leaving.notes===1?t.leaveBody1:t.leaveBodyN,{what:kept(leaving)})}</DialogDescription><div className="actions"><button type="button" className="primary" disabled={signingOut} onClick={()=>void signOut(false)}>{t.leaveKeep}</button><button type="button" className="secondary danger" disabled={signingOut} onClick={()=>void signOut(true)}>{t.leaveRemove}</button></div></>}</DialogContent></Dialog>;
 return {ask,busy:signingOut,dialog};
}
