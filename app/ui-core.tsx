'use client';
/* eslint-disable @next/next/no-img-element -- decorative art is pre-optimised WebP with fixed dimensions; next/image adds nothing here */
// The few pieces every page needs. Kept apart from ui.tsx (header menus, dialogs, the scope sheet) so that
// the footer and the client's pages do not load the owner's interface.
import Link from 'next/link';
import {LANG_STORAGE_KEY,isAppLang} from '@/lib/i18n/core';
import {pageAccountHeaders} from '@/lib/auth/page-account';
import {heardFrom} from '@/lib/server-clock';
import {dropEarly,takeEarly} from '@/lib/early';

/** ContractLock's mark: architectural padlock frame enclosing a geometric C-clasp and precision seal pin. */
export function Mark(){return <span className="mark" aria-hidden="true"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"><rect x="2.5" y="2.5" width="27" height="27" rx="7" fill="currentColor" fillOpacity=".08" strokeWidth="1.35" strokeOpacity=".34"/><path d="M11.6 13.4V10.3a4.4 4.4 0 0 1 8.8 0v3.1" strokeWidth="2.1"/><rect x="7.75" y="13.4" width="16.5" height="12.4" rx="3" strokeWidth="1.9"/><path d="M17.7 17.35a3.2 3.2 0 1 0 0 4.5" strokeWidth="2.15"/><circle cx="18.6" cy="19.6" r="1.25" fill="currentColor" stroke="none"/></svg></span>;}
export function Brand({beta=false,href='/',onClick,prefetch}:{beta?:boolean;href?:string;/** False where the reader is not on their way to the workspace: following the link would otherwise download it now. */prefetch?:false;onClick?:(e:React.MouseEvent)=>void}){return <Link className="brand" prefetch={prefetch} href={href} onClick={onClick} aria-label="ContractLock home"><Mark/><span className="mark-slips" aria-hidden="true"/><span className="wordmark">Contract<em>Lock</em></span>{beta&&<span className="beta">EARLY ACCESS</span>}</Link>;}
export type ApiError=Error&{status?:number;code?:string;data?:Record<string,unknown>};
/** The server's message in the language of the owner's app. The client's pages translate their own (lib/i18n/errors.ts). */
async function inAppLanguage(path:string,message:string){if(/^\/api\/(review|cosign|payments)\//.test(path))return message;try{const lang=localStorage.getItem(LANG_STORAGE_KEY);return lang!=='en'&&isAppLang(lang)?(await import('@/lib/i18n/owner-errors')).sayOwnerError(message,lang):message;}catch{return message;}}
/** The request got no answer at all: no connection, or it dropped on the way. */
const NO_ANSWER='You are offline, or the connection dropped. Nothing you typed is lost; try again once you are connected.';
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- callers read endpoint-specific JSON shapes
export async function api(path:string,options?:RequestInit):Promise<any>{const headers=new Headers(options?.headers);for(const [k,v] of Object.entries(pageAccountHeaders()))headers.set(k,v);if(options?.method&&options.method!=='GET')dropEarly();const r=(options?null:await takeEarly(path))??await fetch(path,{...options,headers}).catch(async(e:unknown)=>{if(!(e instanceof TypeError))throw e;const lost:ApiError=new Error(await inAppLanguage(path,NO_ANSWER));lost.code='no_answer';throw lost;});heardFrom(r.headers.get('date'));let data:Record<string,unknown>={};try{data=await r.json();}catch{/* non-JSON error page */}if(!r.ok){const error:ApiError=new Error(await inAppLanguage(path,typeof data.error==='string'?data.error:'Request failed. Please try again.'));error.status=r.status;error.code=typeof data.code==='string'?data.code:undefined;error.data=data;if(error.code==='account_changed')location.reload();throw error;}return data;}
export const post=(data:unknown)=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
/** Etched survey-stake vignette (decorative). */
export function Vignette({className='plate'}:{className?:string}){return <div className={className} aria-hidden="true"><img src="/art/survey-stake.webp" alt="" width={360} height={360} loading="lazy" decoding="async"/></div>;}
export function EmptyState({title,children,action}:{title:string;children?:React.ReactNode;action?:React.ReactNode}){return <div className="empty-state"><span aria-hidden="true"><img src="/art/survey-stake.webp" alt="" width={96} height={96} loading="lazy" decoding="async"/></span><div><h2>{title}</h2>{children&&<p>{children}</p>}{action&&<div className="actions">{action}</div>}</div></div>;}
/** Loading placeholder with the shape of what is coming, so nothing jumps when it arrives. */
export function Skeleton({lines=0,cards=0,rows=0,label='Loading…'}:{lines?:number;cards?:number;rows?:number;label?:string}){return <div className="skeleton-stack" aria-busy="true"><span className="sr-only">{label}</span>{Array.from({length:rows},(_,i)=><span key={'r'+i} className="skeleton skeleton-row"/>)}{Array.from({length:cards},(_,i)=><span key={'c'+i} className="skeleton skeleton-card"/>)}{Array.from({length:lines},(_,i)=><span key={'l'+i} className="skeleton skeleton-line" style={{width:`${92-i*14}%`}}/>)}</div>;}
