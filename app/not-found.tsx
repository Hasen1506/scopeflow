import Link from 'next/link';
import {Header, Vignette} from './ui';
import {w} from './page-words';

// Any unknown path, and notFound() from a page. Same chrome as every other page, with a way back.
// LT-10: plain words and the one thing to do; review links have their own page (app/review/[token]/link-problem.tsx).
export default function NotFound() {
  return <><Header /><main id="content" tabIndex={-1} className="auth-layout"><section className="editor">
    <p className="eyebrow">{w('PAGE NOT FOUND')}</p><h1>{w('This page isn’t here.')}</h1>
    <p className="section-gap">{w('The page you asked for does not exist or has moved.')}</p>
    <p className="section-gap">{w('If you followed a review link, ask the person who sent it for a new link: replaced and withdrawn links stop working.')}</p>
    <div className="actions section-gap"><Link className="primary" href="/">{w('Go to the home page')}</Link><Link className="secondary" href="/verify">{w('Check a receipt')}</Link><Link className="help-link" href="/support">{w('Support')}</Link></div>
  </section><aside className="auth-aside" aria-hidden="true"><Vignette /></aside></main></>;
}
