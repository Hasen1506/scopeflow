import {rich, said, w} from '@/app/page-words';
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
          <h1>{w('Help and answers')}</h1>
          <p>
            {SUPPORT_EMAIL ? (<>{rich('Email {mail} for help, corrections, access to your data, or a security report.', {mail: <ContactLink />})}</>) : (<>{rich('Support email: {soon}. Until then you can export or delete your data in {link}. If you received a link, ask the person who sent it.', {soon: said(SUPPORT_EMAIL_PENDING), link: <Link className="help-link" href="/account">{w('Settings')}</Link>})}</>)}
          </p>

          <h2>{w('You received a link')}</h2>
          <ul className="bullets">
            <li>{rich('{b} No. Read the page, type your name, and approve or ask for changes.', {b: <strong>{w('Do I need an account?')}</strong>})}</li>
            <li>{rich('{b} No. If there is a deposit, you choose when and how to pay it afterwards.', {b: <strong>{w('Does approving charge me?')}</strong>})}</li>
            <li>{rich('{b} Ask the person who sent it for a new one. What you agreed before stays on the record.', {b: <strong>{w('The link says it expired or was replaced.')}</strong>})}</li>
            <li>{rich('{b} An answer can’t be erased. Tell the person who sent it; they can send a new version, which replaces it once you approve that one.', {b: <strong>{w('I approved by mistake.')}</strong>})}</li>
          </ul>

          <h2>{w('You sent a link')}</h2>
          <ul className="bullets">
            <li>{rich('{b} Copy the link from the project and send it yourself. It is the same page.', {b: <strong>{w('My client didn’t get the email.')}</strong>})}</li>
            <li>{rich('{b} For extra work, send a change order. For anything else, save a new version and send it. The approved one stays in force until they answer.', {b: <strong>{w('I need to change something after they approved.')}</strong>})}</li>
            <li>{rich('{b} Copy a WhatsApp recap from the preview. Their reply is in your chat, not in ContractLock, so keep it.', {b: <strong>{w('They won’t open a link.')}</strong>})}</li>
            <li>{rich('{b} ContractLock can’t see your bank account. Check it, then confirm or reject the payment on the project.', {b: <strong>{w('They say they paid.')}</strong>})}</li>
          </ul>

          <h2>{w('Accounts and data')}</h2>
          <ul className="bullets">
            <li>{rich('{b} use Google, or an email address and password. New here? {link}.', {b: <strong>{w('Signing in:')}</strong>, link: <Link className="help-link" href="/auth/sign-up">{w('Create an account')}</Link>})}</li>
            <li>{rich('{b} they are kept in one browser and are not backed up. We don’t have a copy.', {b: <strong>{w('Private records disappeared:')}</strong>})}</li>
          </ul>

          <h2>{w('Report a problem')}</h2>
          <p>{w('Say what you tried, roughly when, and add a screenshot with private details covered. Never send a password, an API token or a full review link.')}</p>
          <p>{w('For a security report, list the steps using accounts and made-up data of your own. Please don’t disrupt the service or open other people’s records.')}</p>
          <p>
            <Link className="help-link" href="/reviewer-guide">{w('How ContractLock works')}</Link>
            {' · '}
            <Link className="help-link" href="/verify">{w('Verify a receipt')}</Link>
            {' · '}
            <Link className="help-link" href="/contact">{w('Contact us')}</Link>
          </p>
        </section>
      </main>
    </>
  );
}
