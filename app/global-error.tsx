'use client';
import {useEffect} from 'react';
import './globals.css';

/** A11Y-05: shown when the frame around every page broke, so it brings its own <html> and needs nothing else from the app. */
export default function GlobalError({error}: {error: Error & {digest?: string}}) {
  useEffect(() => { console.error(error); }, [error]);
  return <html lang="en" data-theme="e" data-mode="system" data-scheme="light"><body>
    <title>ContractLock</title>
    <main id="content" className="review-shell"><section className="editor" role="alert">
      <h1>This page stopped working</h1>
      <p className="section-gap">Something went wrong here, not with what you typed. What you saved is still there. Try again; if it keeps happening, tell us.</p>
      {error.digest && <p className="fine">Code for support: {error.digest}</p>}
      <div className="actions section-gap"><button type="button" className="primary" onClick={() => location.reload()}>Try again</button></div>
    </section></main>
  </body></html>;
}
