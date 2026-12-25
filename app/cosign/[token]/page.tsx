import {headers} from 'next/headers';
import {firstLang} from '@/lib/i18n/server';
import {CosignPage} from './cosign-page';
export const metadata = {title: 'Countersign — ContractLock', robots: {index: false, follow: false}, referrer: 'no-referrer'};
export default async function Page({params, searchParams}: {params: Promise<{token: string}>; searchParams: Promise<Record<string, string | string[] | undefined>>}) {
  const [{token}, query, h] = await Promise.all([params, searchParams, headers()]);
  return <CosignPage token={token} first={firstLang(query.lang, h.get('accept-language'))} />;
}
