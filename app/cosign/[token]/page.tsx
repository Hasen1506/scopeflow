import {headers} from 'next/headers';
import {isLang, parseAcceptLanguage} from '@/lib/i18n/core';
import {CosignPage} from './cosign-page';
export const metadata = {title: 'Countersign — ContractLock', robots: {index: false, follow: false}, referrer: 'no-referrer'};
export default async function Page({params, searchParams}: {params: Promise<{token: string}>; searchParams: Promise<Record<string, string | string[] | undefined>>}) {
  const [{token}, query, h] = await Promise.all([params, searchParams, headers()]);
  const lang = Array.isArray(query.lang) ? query.lang[0] : query.lang;
  return <CosignPage token={token} queryLang={isLang(lang) ? lang : null} acceptLang={parseAcceptLanguage(h.get('accept-language'))} />;
}
