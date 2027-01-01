import {headers} from 'next/headers';
import {agreedLang} from '@/lib/agreed-lang';
import {firstLang} from '@/lib/i18n/server';
import {SenderLook} from '@/app/sender-look';
import {CosignPage} from './cosign-page';
export const metadata = {title: 'Countersign — ContractLock', robots: {index: false, follow: false}, referrer: 'no-referrer'};
export default async function Page({params, searchParams}: {params: Promise<{token: string}>; searchParams: Promise<Record<string, string | string[] | undefined>>}) {
  const [{token}, query, h] = await Promise.all([params, searchParams, headers()]);
  return <><SenderLook token={token} link="cosign" /><CosignPage token={token} first={firstLang(query.lang, h.get('accept-language'), await agreedLang(token, 'cosign'))} /></>;
}
