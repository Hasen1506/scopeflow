'use client';
import {usePages} from '@/app/use-work';
import Link from 'next/link';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {Header, api} from '../../ui';
// The local billing double's checkout page (localhost servers without a billing provider only;
// the API answers 404 anywhere else). Completing it replays Razorpay's subscription events.
export default function TestCheckout() { const {w} = usePages();
  const router = useRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function pay() {
    setBusy(true); setError('');
    try { const sub = new URLSearchParams(location.search).get('subscription') ?? ''; await api('/api/billing/local/pay', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({subscription: sub})}); router.push('/plans?checkout=done'); router.refresh(); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return <><Header/><main id="content" tabIndex={-1} className="review-shell policy"><section className="editor">
    <p className="eyebrow">{w('Test checkout · no money moves')}</p><h1>{w('Confirm your test subscription')}</h1>
    <p>{w('This server has no billing provider configured, so this local stand-in for Razorpay completes the subscription without charging anyone.')}</p>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="actions"><button className="primary" disabled={busy} onClick={() => void pay()}>{busy ? w('Confirming…') : w('Pay (test)')}</button><Link className="secondary" href="/plans?checkout=cancelled">{w('Cancel')}</Link></div>
  </section></main></>;
}
