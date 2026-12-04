import Link from 'next/link';
import {Header} from '../ui';
import {ContactLink, SUPPORT_EMAIL, SUPPORT_EMAIL_PENDING} from '../contact';
export const metadata = {
  title: 'Support & FAQ — ContractLock',
  description: 'Answers about Google sign-in, Private Evidence Vault, WhatsApp recaps, AI Advisor, and security reports.',
};
export default function Support() {
  return (
    <>
      <Header />
      <main id="content" tabIndex={-1} className="review-shell policy">
        <section className="editor">
          <p className="eyebrow">SUPPORT &amp; FAQ</p>
          <h1>Help, answers &amp; security.</h1>
          <p>
            ContractLock is operated by VijeyaHasen.{' '}
            {SUPPORT_EMAIL ? (
              <>
                Email <ContactLink /> for product support, corrections, access assistance, or a security report.
              </>
            ) : (
              <>
                Support email: {SUPPORT_EMAIL_PENDING}. Until then, signed-in users can export or delete their data
                from <Link className="help-link" href="/account">Settings</Link>, and review-link holders should
                contact the person who shared the link.
              </>
            )}
          </p>

          <h2>Quick answers</h2>
          <ul className="bullets">
            <li>
              <strong>Sign-in &amp; accounts:</strong> Click{' '}
              <Link className="help-link" href="/auth/sign-in">Continue with Google</Link> to sign in or create your
              account in one tap — no separate signup form is needed. You can also scan quotes and save photos locally
              without signing in.
            </li>
            <li>
              <strong>Private Evidence Vault:</strong> Photos, videos, voice/call recordings, and UTR receipts saved in
              your <Link className="help-link" href="/vault">Private Vault</Link> stay visible only to you unless you
              export a dispute pack. Every sealed record gets a SHA-256 fingerprint you can check anytime on{' '}
              <Link className="help-link" href="/verify">Verify a receipt</Link>.
            </li>
            <li>
              <strong>1-Tap Link vs WhatsApp / SMS:</strong> A 1-tap review link is the strongest two-sided proof
              (zero signup for the other party). If a vendor or landlord won’t open a link, switch in 1 tap to a polite
              WhatsApp or SMS recap in English, Tamil, or Hindi.
            </li>
            <li>
              <strong>AI Advisor &amp; Quote Trap Scanner:</strong> Paste any quote or ask the AI Advisor to draft
              clauses or a full agreement across all 14 deal verticals. Always review every number, date, and safeguard
              before sending.
            </li>
          </ul>

          <h2>Reporting an issue or security bug</h2>
          <p>
            For an issue, include the action you attempted, the approximate time, and a screenshot with private details
            removed. Never send API tokens, full review links, or personal client data unless specifically needed
            through an agreed support channel.
          </p>
          <p>
            For security reports, describe reproducible steps using accounts and fictional data you control. Avoid
            disrupting the service or accessing other users’ information.
          </p>
          <p>
            <Link className="help-link" href="/reviewer-guide">How ContractLock works &amp; test guide</Link>
            {' · '}
            <Link className="help-link" href="/verify">Verify a receipt or seal</Link>
            {' · '}
            <Link className="help-link" href="/contact">Contact us</Link>
          </p>
        </section>
      </main>
    </>
  );
}
