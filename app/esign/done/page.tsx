import type {Metadata} from 'next';
import {Header, Vignette} from '../../ui';

export const metadata: Metadata = {title: 'Aadhaar eSign', robots: {index: false, follow: false}};

// Where the eSign provider sends the signer afterwards (SEC-08). The provider is never told the review
// link, so this page cannot open the agreement itself; the signer goes back to the link they already have.
export default function EsignDone() {
  return <><Header /><main id="content" tabIndex={-1} className="auth-layout"><section className="editor">
    <p className="eyebrow">AADHAAR ESIGN</p><h1>You can close this page.</h1>
    <p className="section-gap">You are back from the signing service. Open the review link you were sent to see your agreement and whether the signed copy has arrived.</p>
  </section><aside className="auth-aside" aria-hidden="true"><Vignette /></aside></main></>;
}
