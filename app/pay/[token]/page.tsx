import {headers} from 'next/headers';
import {agreedLang} from '@/lib/agreed-lang';
import {firstLang} from '@/lib/i18n/server';
import {SenderLook} from '@/app/sender-look';
import Pay from './pay';

// WS-04: a page with only the PayBlock for a review link: what is open and how to pay the creator
// directly (UPI QR, bank details, their own checkout, "I've paid"). The review page mounts the same
// PayBlock (WS-07); this link is for sending "how to pay" on its own, e.g. by WhatsApp.
export const metadata = {title: 'Pay — ContractLock', robots: {index: false, follow: false}, referrer: 'no-referrer'};
export default async function Page({params, searchParams}: {params: Promise<{token: string}>; searchParams: Promise<Record<string, string | string[] | undefined>>}) {
  const [{token}, query, h] = await Promise.all([params, searchParams, headers()]);
  return <><SenderLook token={token} /><Pay token={token} first={firstLang(query.lang, h.get('accept-language'), await agreedLang(token))} /></>;
}
