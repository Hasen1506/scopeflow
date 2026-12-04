'use client';
/* eslint-disable @next/next/no-img-element -- decorative art is pre-optimised WebP with fixed dimensions; next/image adds nothing here */
import Link from 'next/link';
import {usePathname, useRouter} from 'next/navigation';
import {useState, type FormEvent} from 'react';
import {ArrowRight} from 'lucide-react';
import {Brand} from './ui';

/** Footer receipt check: paste the link printed on a PDF receipt (or its QR target) to open /verify with it. */
function ReceiptCheck() {
  const router = useRouter();
  const [value, setValue] = useState('');
  function submit(e: FormEvent) {
    e.preventDefault();
    const text = value.trim();
    let query = '';
    try {
      const url = new URL(text, location.origin);
      const p = url.searchParams.get('p'), v = url.searchParams.get('v'), a = url.searchParams.get('a');
      if (p && v && a) query = '?' + new URLSearchParams({p, v, a}).toString();
    } catch { /* not a link: open the form */ }
    router.push('/verify' + query);
  }
  return (
    <form className="receipt-form" onSubmit={submit} role="search" aria-label="Verify a receipt">
      <label className="sr-only" htmlFor="receipt-check">Receipt link from a PDF receipt</label>
      <input id="receipt-check" value={value} onChange={e => setValue(e.target.value)} placeholder="Paste a receipt link" autoComplete="off" spellCheck={false} />
      <button type="submit" aria-label="Open the receipt check"><ArrowRight size={18} /></button>
    </form>
  );
}

// Pages a client opens from a link (review, countersign, pay): no owner navigation (workspace, plans,
// settings, API) and no beta label, only help for reviewers, the receipt check and the legal links.
const CLIENT_PAGE = /^\/(review|cosign|pay)\//;

export function SiteFooter() {
  const client = CLIENT_PAGE.test(usePathname() || '');
  return (
    <footer className="site-footer no-print">
      <div className="footer-band">
        <div className="footer-inner">
          <div className="footer-brand">
            <Brand beta={false} />
            <p className="tagline">Lock clear terms in 30 seconds — even when they won’t sign a contract.</p>
          </div>
          {!client && <nav className="footer-col" aria-label="Product">
            <h2>Product</h2>
            <ul>
              <li><Link href="/hub">All Deals (14 verticals)</Link></li>
              <li><Link href="/vault">Private Evidence Vault</Link></li>
              <li><Link href="/events">Event &amp; Wedding Hub</Link></li>
              <li><Link href="/">Home &amp; Agreement Editor</Link></li>
              <li><Link href="/check">Quote &amp; Trap Checker</Link></li>
              <li><Link href="/templates">Templates &amp; Quick-Fill</Link></li>
              <li><Link href="/msme-interest">MSME Interest Calculator</Link></li>
              <li><Link href="/connect">AI Agents &amp; MCP</Link></li>
              <li><Link href="/plans">Plans &amp; Pricing</Link></li>
            </ul>
          </nav>}
          <nav className="footer-col" aria-label="Help">
            <h2>Help</h2>
            <ul>{client ? <>
              <li><Link href="/verify">Verify a record</Link></li>
              <li><Link href="/reviewer-guide">How it works &amp; guide</Link></li>
              <li><Link href="/support">Support &amp; FAQ</Link></li>
            </> : <>
              <li><Link href="/reviewer-guide">How it works &amp; guide</Link></li>
              <li><Link href="/verify">Verify a receipt or seal</Link></li>
              <li><Link href="/support">Support &amp; FAQ</Link></li>
              <li><Link href="/contact">Contact us</Link></li>
              <li><Link href="/auth/sign-in">Sign in / Account</Link></li>
              <li><a href="/api/openapi">OpenAPI 3.1 spec</a></li>
            </>}</ul>
          </nav>
          <div className="footer-col">
            <h2>Check a receipt</h2>
            <p>Confirm an approved agreement or sealed vault record was not changed.</p>
            <ReceiptCheck />
          </div>
        </div>
        <div className="footer-legal">
          {!client && <span>ContractLock · Early access</span>}
          <nav aria-label="Legal"><Link href="/about">About</Link><Link href="/contact">Contact</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/refund">Refunds</Link></nav>
        </div>
      </div>
      <img className="footer-art" src="/art/survey-valley-1600.webp" srcSet="/art/survey-valley-800.webp 800w, /art/survey-valley-1600.webp 1600w" sizes="100vw" alt="" width={1600} height={522} loading="lazy" decoding="async" />
    </footer>
  );
}
