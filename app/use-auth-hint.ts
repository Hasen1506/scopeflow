'use client';
import {useSyncExternalStore} from 'react';

/** Mirrors <html data-auth="in"> (set before first paint for returning signed-in owners) so signed-out try-editor renders immediately while signed-in owners never flash "Sign in". */
const subscribeAuthHint=(cb:()=>void)=>{const obs=new MutationObserver(cb);obs.observe(document.documentElement,{attributes:true,attributeFilter:['data-auth']});return()=>obs.disconnect();};
export function useAuthHint(){return useSyncExternalStore(subscribeAuthHint,()=>document.documentElement.dataset.auth==='in',()=>false);}
