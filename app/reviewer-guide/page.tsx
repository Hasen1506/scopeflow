import Link from 'next/link';
import {Header} from '../ui';
import {ContactLink} from '../contact';
export const metadata = {
  title: 'How it works & guide — ContractLock',
  description: 'Step-by-step walkthrough of ContractLock’s 14 deal verticals, Private Vault, Event Hub, 1-tap review links, and MCP/API tools.',
};
export default function Guide() {
  return (
    <>
      <Header />
      <main id="content" tabIndex={-1} className="review-shell policy">
        <section className="editor">
          <p className="eyebrow">PRODUCT, REVIEWER &amp; API GUIDE</p>
          <h1>How ContractLock works</h1>
          <p>
            ContractLock is operated by VijeyaHasen. Contact <ContactLink /> for product questions, connector review,
            or security reports. Use fictional project and client data when testing.
          </p>

          <h2>Access &amp; guest mode</h2>
          <p>
            You can scan quotes across all 14 deal verticals, draft agreements, and save photos/videos locally in the
            Private Vault with zero signup. Click{' '}
            <Link className="help-link" href="/auth/sign-in">Continue with Google</Link> whenever you want cloud sync
            across devices, live 1-tap review links, and saved workspaces — Google handles both new sign-ups and
            returning sign-ins in one tap. Accounts are isolated by verified authentication identifier.
          </p>

          <h2>Core walkthrough</h2>
          <ol>
            <li>
              <strong>Scan &amp; protect any deal (<Link className="help-link" href="/hub">All Deals</Link>):</strong>{' '}
              Pick any of the 14 verticals (Rent &amp; Deposits, Packers &amp; Movers, Weddings, Home Renovation, Used
              Cars, Personal IOUs, Freelance &amp; more), paste a quote or upload a quote photo to catch hidden traps,
              and activate safeguards in 1 tap.
            </li>
            <li>
              <strong>Build &amp; refine an agreement (<Link className="help-link" href="/">Agreement Editor</Link>):</strong>{' '}
              Start from a Quick-Fill pack or draft directly with the AI Advisor, pull repeat vendors from the Contacts
              Directory, resolve Clarity &amp; Trap Check items in 1 click, and preview the exact client experience via{' '}
              <em>Test review link</em>.
            </li>
            <li>
              <strong>Send optimal proof with smart fallback:</strong> Share a 1-tap review link (strongest two-sided
              proof, zero signup for the reviewer), or fall back in 1 tap to a polite WhatsApp / SMS recap in English,
              Tamil, or Hindi if they won’t open a link.
            </li>
            <li>
              <strong>Manage multi-event vendor chains (<Link className="help-link" href="/events">Event Hub</Link>):</strong>{' '}
              Track Engagement, Mehendi, Haldi, Sangeet, Ceremony &amp; Reception vendors, phone numbers, advances,
              deadlines, and 1-tap approvals in one timeline.
            </li>
            <li>
              <strong>Keep private proof (<Link className="help-link" href="/vault">Private Evidence Vault</Link>):</strong>{' '}
              Attach timestamped photos, videos, voice/call recordings, and UPI UTRs privately on your device, seal
              them with SHA-256 fingerprints, and escalate calmly across 5 dispute stages if needed.
            </li>
            <li>
              <strong>Review, change orders &amp; verification:</strong> Reviewers open the bearer link without an
              account, approve or request changes (and switch UI chrome to English, Tamil, or Hindi via{' '}
              <code>?lang=ta</code> or <code>?lang=hi</code>). Approved records show tamper-evident SHA-256 &amp;
              Ed25519 seals verifiable anytime on <Link className="help-link" href="/verify">Verify a receipt</Link>.
            </li>
          </ol>

          <h2>Words on the client review page</h2>
          <p>
            The client page avoids legal jargon. A <strong>record check</strong> is a cryptographic fingerprint
            (SHA-256) computed from the record — if even one digit changes, the fingerprint changes. A{' '}
            <strong>seal</strong> is ContractLock’s electronic stamp (Ed25519 signature) confirming integrity; it is
            not a verified government digital signature. A <strong>change order</strong> is a priced update to an
            agreed scope that only applies once the other party approves it.
          </p>

          <h2>AI Agents, MCP &amp; API testing</h2>
          <p>
            Connect ChatGPT, Claude, Cursor, or Codex to <code>/mcp</code>: five deal-scanning and clarity tools work
            instantly with zero auth, and account scope tools use OAuth 2.1 or a 30-day Bearer token from{' '}
            <Link className="help-link" href="/connect">AI Agents &amp; MCP</Link>. Neither path ever returns client
            review links so agents can never approve on anyone’s behalf. See the{' '}
            <a className="help-link" href="/api/openapi">OpenAPI 3.1 spec</a> for full endpoint definitions.
          </p>

          <h2>Security checks &amp; known limits</h2>
          <p>
            Accounts cannot list or modify each other’s records (missing or revoked credentials return 401; inaccessible
            IDs return 404). Write operations allow up to 30 requests/minute per account and review decisions allow up
            to 10 attempts/minute per valid link. Reviewer names are self-reported, and ContractLock never holds client
            funds — optional online deposits or invoices pay directly into the creator’s own UPI, Razorpay, or Stripe
            account.
          </p>
        </section>
      </main>
    </>
  );
}
