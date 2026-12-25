import Link from 'next/link';
import {ArrowLeft} from 'lucide-react';
import {Header} from '../ui';
import PaymentSettings from '../components/slots/payment-settings';

// WS-04: the owner's payment accounts and the inbox of client payment claims and alerts. WS-08
// mounts the same PaymentSettings in Account → Payments.
export const metadata = {title: 'Payments — ContractLock', robots: {index: false, follow: false}};
export default function Page() {
  return <><Header/><main id="content" tabIndex={-1} className="review-shell policy"><section className="editor payments-page"><Link className="back-link" href="/account"><ArrowLeft size={15} aria-hidden="true"/>Settings</Link><h1>Payments</h1><PaymentSettings/></section></main></>;
}
