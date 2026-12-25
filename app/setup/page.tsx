import {Header} from '../ui';
import {ServiceCheckPanel} from './service-check';
export const metadata = {title: 'Service check — ContractLock', robots: {index: false, follow: false}, referrer: 'no-referrer'};
// For whoever runs this server: which services work, which are off, and what to do. Asks for the operator token.
export default function Setup() {
  return <><Header/><main id="content" tabIndex={-1} className="review-shell"><section className="editor">
    <h1>Does everything <em>work?</em></h1>
    <p className="section-gap">For the person who runs this server. It makes one harmless request to each service and says what to fix. Nothing is charged, and no key is shown.</p>
    <ServiceCheckPanel/>
  </section></main></>;
}
