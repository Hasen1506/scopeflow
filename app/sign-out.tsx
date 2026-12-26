'use client';
import {useState} from 'react';
import {toast} from 'sonner';
import {plural} from '@/lib/plural';
import {clearOnlyInThisBrowser,forgetOnSignOut,onlyInThisBrowser} from '@/lib/private-storage';
import {Dialog,DialogContent,DialogDescription,DialogTitle} from '@/components/ui/dialog';
import {leaveTo} from '@/lib/navigate';
import {useAuth} from '@/lib/auth/client';

/** Signing out, the same in both looks. */
export function useSignOut(){
 const {user,signOutUser}=useAuth();
 // U4: one sign-out at a time; a failure says so instead of doing nothing.
 const [signingOut,setSigningOut]=useState(false);
 // TRU-05: drafts set aside and private notes exist only in this browser, so the person decides whether they stay.
 const [leaving,setLeaving]=useState<{drafts:number;notes:number}|null>(null);
 const signOut=async(clear:boolean)=>{if(signingOut)return;setSigningOut(true);try{const pending:Promise<unknown>[]=[];window.dispatchEvent(new CustomEvent('scopeflow:flush',{detail:pending}));await Promise.allSettled(pending);await signOutUser();forgetOnSignOut(user?.uid??null);if(clear)await clearOnlyInThisBrowser(user?.uid??null);/* A full page load, so nothing of this account stays in memory. */leaveTo('/auth/sign-in');}catch(e){toast.error(`Couldn’t sign out: ${(e as Error).message||'please try again.'}`);}finally{setSigningOut(false);}};
 const ask=()=>{let kept={drafts:0,notes:0};try{kept=onlyInThisBrowser(localStorage,user?.uid??null);}catch{/* storage unavailable */}if(kept.drafts||kept.notes)setLeaving(kept);else void signOut(false);};
 const dialog=<Dialog open={!!leaving} onOpenChange={o=>{if(!o&&!signingOut)setLeaving(null);}}><DialogContent>{leaving&&<><DialogTitle>Leave anything on this device?</DialogTitle><DialogDescription>{[leaving.drafts?plural('unsent draft',leaving.drafts):'',leaving.notes?plural('private record',leaving.notes):''].filter(Boolean).join(' and ')} {leaving.drafts+leaving.notes===1?'is':'are'} kept only in this browser, not in your account. On a shared computer, remove {leaving.drafts+leaving.notes===1?'it':'them'}: someone else could read {leaving.drafts+leaving.notes===1?'it':'them'}.</DialogDescription><div className="actions"><button type="button" className="primary" disabled={signingOut} onClick={()=>void signOut(false)}>Keep and sign out</button><button type="button" className="secondary danger" disabled={signingOut} onClick={()=>void signOut(true)}>Remove and sign out</button></div></>}</DialogContent></Dialog>;
 return {ask,busy:signingOut,dialog};
}
