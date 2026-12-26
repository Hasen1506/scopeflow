'use client';
/* eslint-disable @next/next/no-img-element -- decorative art is pre-optimised WebP with fixed dimensions; next/image adds nothing here */
import {useAuth} from '@/lib/auth/client';
import Link from 'next/link';
import {usePathname, useRouter} from 'next/navigation';
import {useState, type FormEvent} from 'react';
import {ArrowRight} from 'lucide-react';
import {Brand} from './ui-core';
import {switchLook, useNewLook} from './components/slots/theme-switcher';
import {useAppLang} from './components/app-lang-provider';
import {LOOK_STRINGS} from '@/lib/i18n/look-strings';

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

// Pages a client opens from a link (review, countersign, pay) carry no owner navigation at all.
const CLIENT_PAGE = /^\/(review|cosign|pay)\//;

const PUBLIC_PAGE = /^\/$|^\/(about|support|contact|plans|privacy|terms|refund|reviewer-guide|verify)(\/|$)/;

/** From one look to the other and back, on every page of a signed-in person. */
function LookSwitch() {
  const on = useNewLook(), {lang} = useAppLang(), t = LOOK_STRINGS[lang];
  return <button type="button" className="help-link" onClick={() => void switchLook()}>{on ? t.backOld : t.tryNew}</button>;
}

/** The first stop of the Tab key on every page, in the reader's language. */
export function SkipLink() { return <a className="skip-link" href="#content">{LOOK_STRINGS[useAppLang().lang].skip}</a>; }

export function SiteFooter() {
  const path = usePathname() || '', client = CLIENT_PAGE.test(path), t = LOOK_STRINGS[useAppLang().lang];
  const {user} = useAuth();
  // The site map and the picture introduce the product. Signed in, or on a tool, one line of links is enough.
  if (client) return null; // these pages end with their own footer, in the client's language (client-footer.tsx)
  if (user || !PUBLIC_PAGE.test(path)) return (
    <footer className="site-footer is-compact no-print">
      <nav aria-label={t.footName}><Link prefetch={false} href="/support">{t.footHelp}</Link><Link prefetch={false} href="/verify">{t.footReceipt}</Link><Link prefetch={false} href="/contact">{t.footContact}</Link><Link prefetch={false} href="/privacy">{t.footPrivacy}</Link><Link prefetch={false} href="/terms">{t.footTerms}</Link><LookSwitch /></nav>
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
          <nav className="footer-col" aria-label="Product">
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
          </nav>
          <nav className="footer-col" aria-label="Help">
            <h2>Help</h2>
            <ul>
              <li><Link prefetch={false} href="/reviewer-guide">How it works</Link></li>
              <li><Link prefetch={false} href="/verify">Verify a receipt</Link></li>
              <li><Link prefetch={false} href="/support">Help</Link></li>
              <li><Link prefetch={false} href="/contact">Contact us</Link></li>
              <li><Link prefetch={false} href="/auth/sign-in">Sign in</Link></li>
              <li><a href="/api/openapi">API description</a></li>
            </ul>
          </nav>
          <div className="footer-col">
            <h2>Check a receipt</h2>
            <p>See that an approved agreement or a private record has not been changed.</p>
            <ReceiptCheck />
          </div>
        </div>
        <div className="footer-legal">
          <span>ContractLock · Early access</span> <LookSwitch />
          <nav aria-label="Legal"><Link prefetch={false} href="/about">About</Link><Link prefetch={false} href="/contact">Contact</Link><Link prefetch={false} href="/privacy">Privacy</Link><Link prefetch={false} href="/terms">Terms</Link><Link prefetch={false} href="/refund">Refunds</Link></nav>
        </div>
      </div>
      <img className="footer-art" src="/art/survey-valley-1600.webp" srcSet="/art/survey-valley-800.webp 800w, /art/survey-valley-1600.webp 1600w" sizes="100vw" alt="" width={1600} height={522} loading="lazy" decoding="async" />
    </footer>
  );
}
