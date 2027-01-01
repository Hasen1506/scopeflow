import {w} from '@/app/page-words';
import {Suspense} from 'react';
import {Header} from '../ui';
import {VerifyRecord} from './verify-record';
export const metadata = {title: 'Verify a receipt — ContractLock', robots: {index: false, follow: false}, referrer: 'no-referrer'};
export default function Page() {
  return <><Header /><main id="content" tabIndex={-1} className="review-shell"><Suspense fallback={<p className="empty">{w('Checking…')}</p>}><VerifyRecord /></Suspense></main></>;
}
