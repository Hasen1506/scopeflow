import Link from 'next/link';
import {Header} from '../ui';
import {ContactLink, SUPPORT_EMAIL, SUPPORT_EMAIL_PENDING} from '../contact';
export const metadata = {
  title: 'Help — ContractLock',
  description: 'Answers for people sending an agreement, people who received a link, and security reports.',
};
export default function Support() {
  return (
    <>
      <Header />
      <main id="content" tabIndex={-1} className="review-shell policy">
        <section className="editor">
          <p className="eyebrow">HELP</p>
          <h1>Help and answers</h1>
          <p>
            {SUPPORT_EMAIL ? (
              <>
                Email <ContactLink /> for help, corrections, access to your data, or a security report.
              </>
            ) : (
              <>
                Support email: {SUPPORT_EMAIL_PENDING}. Until then you can export or delete your data in{' '}
                <Link className="help-link" href="/account">Settings</Link>. If you received a link, ask the person who
                sent it.
              </>
            )}
          </p>

          <h2>You received a link</h2>
          <ul className="bullets">
            <li>
              <strong>Do I need an account?</strong> No. Read the page, type your name, and approve or ask for changes.
            </li>
            <li>
              <strong>Does approving charge me?</strong> No. If there is a deposit, you choose when and how to pay it
              afterwards.
            </li>
            <li>
              <strong>The link says it expired or was replaced.</strong> Ask the person who sent it for a new one. What
              you agreed before stays on the record.
            </li>
            <li>
              <strong>I approved by mistake.</strong> An answer can’t be erased. Tell the person who sent it; they can
              send a new version, which replaces it once you approve that one.
            </li>
          </ul>

          <h2>You sent a link</h2>
          <ul className="bullets">
            <li>
              <strong>My client didn’t get the email.</strong> Copy the link from the project and send it yourself. It is
              the same page.
            </li>
            <li>
              <strong>I need to change something after they approved.</strong> For extra work, send a change order. For
              anything else, save a new version and send it. The approved one stays in force until they answer.
            </li>
            <li>
              <strong>They won’t open a link.</strong> Copy a WhatsApp recap from the preview. Their reply is in your
              chat, not in ContractLock, so keep it.
            </li>
            <li>
              <strong>They say they paid.</strong> ContractLock can’t see your bank account. Check it, then confirm or
              reject the payment on the project.
            </li>
          </ul>

          <h2>Accounts and data</h2>
          <ul className="bullets">
            <li>
              <strong>Signing in:</strong> use Google, or an email address and password. New here?{' '}
              <Link className="help-link" href="/auth/sign-up">Create an account</Link>.
            </li>
            <li>
              <strong>Private records disappeared:</strong> they are kept in one browser and are not backed up. We don’t
              have a copy.
            </li>
          </ul>

          <h2>Report a problem</h2>
          <p>
            Say what you tried, roughly when, and add a screenshot with private details covered. Never send a password,
            an API token or a full review link.
          </p>
          <p>
            For a security report, list the steps using accounts and made-up data of your own. Please don’t disrupt the
            service or open other people’s records.
          </p>
          <p>
            <Link className="help-link" href="/reviewer-guide">How ContractLock works</Link>
            {' · '}
            <Link className="help-link" href="/verify">Verify a receipt</Link>
            {' · '}
            <Link className="help-link" href="/contact">Contact us</Link>
          </p>
        </section>
      </main>
    </>
  );
}
