'use client';
/* eslint-disable @next/next/no-img-element -- decorative art is pre-optimised WebP with fixed dimensions; next/image adds nothing here */
import {useAuth} from '@/lib/auth/client';
import Link from 'next/link';
import {usePathname, useRouter} from 'next/navigation';
import {useState, type FormEvent} from 'react';
import {ArrowRight} from 'lucide-react';
import {Brand} from './ui-core';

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

const PUBLIC_PAGE = /^\/$|^\/(about|support|contact|plans|privacy|terms|refund|reviewer-guide|verify)(\/|$)/;

export function SiteFooter() {
  const path = usePathname() || '', client = CLIENT_PAGE.test(path);
  const {user} = useAuth();
  // The site map and the picture introduce the product. Signed in, or on a tool, one line of links is enough.
  if (!client && (user || !PUBLIC_PAGE.test(path))) return (
    <footer className="site-footer is-compact no-print">
      <nav aria-label="Help and legal"><Link prefetch={false} href="/support">Help</Link><Link prefetch={false} href="/verify">Verify a receipt</Link><Link prefetch={false} href="/contact">Contact</Link><Link prefetch={false} href="/privacy">Privacy</Link><Link prefetch={false} href="/terms">Terms</Link></nav>
    </footer>
  );
  return (
    <footer className="site-footer no-print">
      <div className="footer-band">
        <div className="footer-inner">
          <div className="footer-brand">
            <Brand prefetch={false} beta={false} />
            <p className="tagline">Agree the work and the price in writing, before the money moves.</p>
          </div>
          {!client && <nav className="footer-col" aria-label="Product">
            <h2>Product</h2>
            <ul>
              <li><Link prefetch={false} href="/">Agreements</Link></li>
              <li><Link prefetch={false} href="/templates">Templates</Link></li>
              <li><Link prefetch={false} href="/hub">Check a deal</Link></li>
              <li><Link prefetch={false} href="/vault">Private records</Link></li>
              <li><Link prefetch={false} href="/events">Events and vendors</Link></li>
              <li><Link prefetch={false} href="/check">Rent and vendor terms</Link></li>
              <li><Link prefetch={false} href="/msme-interest">Late payment interest (MSME)</Link></li>
              <li><Link prefetch={false} href="/connect">Assistants and API</Link></li>
              <li><Link prefetch={false} href="/plans">Plans</Link></li>
            </ul>
          </nav>}
          <nav className="footer-col" aria-label="Help">
            <h2>Help</h2>
            <ul>{client ? <>
              <li><Link prefetch={false} href="/verify">Verify a record</Link></li>
              <li><Link prefetch={false} href="/reviewer-guide">How it works</Link></li>
              <li><Link prefetch={false} href="/support">Help</Link></li>
            </> : <>
              <li><Link prefetch={false} href="/reviewer-guide">How it works</Link></li>
              <li><Link prefetch={false} href="/verify">Verify a receipt</Link></li>
              <li><Link prefetch={false} href="/support">Help</Link></li>
              <li><Link prefetch={false} href="/contact">Contact us</Link></li>
              <li><Link prefetch={false} href="/auth/sign-in">Sign in</Link></li>
              <li><a href="/api/openapi">API description</a></li>
            </>}</ul>
          </nav>
          <div className="footer-col">
            <h2>Check a receipt</h2>
            <p>See that an approved agreement or a private record has not been changed.</p>
            <ReceiptCheck />
          </div>
        </div>
        <div className="footer-legal">
          {!client && <span>ContractLock · Early access</span>}
          <nav aria-label="Legal"><Link prefetch={false} href="/about">About</Link><Link prefetch={false} href="/contact">Contact</Link><Link prefetch={false} href="/privacy">Privacy</Link><Link prefetch={false} href="/terms">Terms</Link><Link prefetch={false} href="/refund">Refunds</Link></nav>
        </div>
      </div>
      <img className="footer-art" src="/art/survey-valley-1600.webp" srcSet="/art/survey-valley-800.webp 800w, /art/survey-valley-1600.webp 1600w" sizes="100vw" alt="" width={1600} height={522} loading="lazy" decoding="async" />
    </footer>
  );
}
