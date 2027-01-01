import {headers} from 'next/headers';
import {preload} from 'react-dom';
import {agreedLang} from '@/lib/agreed-lang';
import {firstLang} from '@/lib/i18n/server';
import {firstSheet} from '@/lib/first-sheet';
import {SenderLook} from '@/app/sender-look';
import Review from './review';
export const metadata={title:'Review a scope — ContractLock',robots:{index:false,follow:false},referrer:'no-referrer'};
// SF-09: the first paint is already in the reader's language: ?lang= when given, else the browser's
// Accept-Language or the language of the agreement (the reader's own saved choice applies once loaded).
export default async function Page({params,searchParams}:{params:Promise<{token:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const [{token},query,h]=await Promise.all([params,searchParams,headers()]);
 // The scope is asked for while the page's code still loads. A link preview in a chat app fetches only the
 // HTML, so it still does not count as the client opening the link.
 if(/^[a-f0-9]{64}$/.test(token))preload('/api/review/'+token,{as:'fetch',crossOrigin:'anonymous'});
 const [sheet,agreed]=await Promise.all([firstSheet(token),agreedLang(token)]);
 return <><SenderLook token={token}/><Review token={token} first={firstLang(query.lang,h.get('accept-language'),agreed)} early={sheet}/></>;
}
