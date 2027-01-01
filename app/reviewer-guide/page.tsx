import {w, rich} from '@/app/page-words';
import Link from 'next/link';
import {Header} from '../ui';
import {ContactLink} from '../contact';
export const metadata = {
  title: 'How it works — ContractLock',
  description: 'How to write an agreement, send it, get it agreed and paid, and what your client sees.',
};
// Everything here is something the app does today. Limits come first where a reader could assume more.
export default function Guide() {
  return (
    <>
      <Header />
      <main id="content" tabIndex={-1} className="review-shell policy">
        <section className="editor">
          <h1>{w('How ContractLock works')}</h1>
          <p>{w('You write down the work and the price, send a private link, and the other person agrees on that page without an account. Later changes, deliveries and payments are added to the same record.')}</p>

          <h2>{w('If you are the one doing the work')}</h2>
          <ol>
            <li>{rich('{b} Start from a blank page or a {link}. Say what is included, what is not, the price, the deposit and the dates. A check points out wording that two people could read differently.', {b: <strong>{w('Write it.')}</strong>, link: <Link className="help-link" href="/templates">{w('template')}</Link>})}</li>
            <li>{rich('{b} Email the link from ContractLock, or copy it into WhatsApp yourself. You can see when it was first opened.', {b: <strong>{w('Send it.')}</strong>})}</li>
            <li>{rich('{b} Your client approves, or says what to change. We email you either way. If you send a new version, they see what is different, and the old one stays on the record.', {b: <strong>{w('Get an answer.')}</strong>})}</li>
            <li>{rich('{b} Extra work goes out as a change order with its own price. It counts only once your client approves it.', {b: <strong>{w('Agree changes before doing them.')}</strong>})}</li>
            <li>{rich('{b} Record a delivery, and your client can accept it or say what is wrong. Send invoices from the same project.', {b: <strong>{w('Deliver and get paid.')}</strong>})}</li>
          </ol>

          <h2>{w('If someone sent you a link')}</h2>
          <p>{w('You don’t need an account. Read the page, type your name, and approve or ask for changes. Saving or approving a scope never charges anyone by itself. If there is a deposit or an invoice, you can pay it on the review link after approving, through Razorpay Checkout or Stripe Checkout, into the creator’s own account, by UPI, or by the bank details they gave you. ContractLock never holds the money. You can download a PDF and a receipt for your own files, and read the page in English, Tamil or Hindi (the agreement itself stays in the language it was written in).')}</p>

          <h2>{w('What the record shows, and what it doesn’t')}</h2>
          <p>{rich('Every answer is saved with a fingerprint of the exact text and ContractLock’s signature, and each entry points to the one before it. If anything is changed later, the check on {link} fails, and you can run the same check outside ContractLock from an exported copy. The record doesn’t prove who typed the name. You can ask for a one-time code sent to your client’s email or phone, which ties the answer to that address. It is not a government-verified digital signature, and ContractLock doesn’t give legal advice.', {link: <Link className="help-link" href="/verify">{w('Verify a receipt')}</Link>})}</p>

          <h2>{w('Other tools')}</h2>
          <ul className="bullets">
            <li>{rich('{b} paste a quote you were given and see what it leaves out, for 14 everyday kinds of deal such as rent, moving, renovation and weddings. The rules look for common gaps; they can miss things.', {b: <strong><Link className="help-link" href="/hub">{w('Check a quote')}</Link>:</strong>})}</li>
            <li>{rich('{b} one list of vendors, payments and dates for a wedding or another event. It is saved to your account when you are signed in, otherwise only in this browser.', {b: <strong><Link className="help-link" href="/events">{w('Events')}</Link>:</strong>})}</li>
            <li>{rich('{b} your own notes, photos and payment references. They stay in this browser only, so they are gone if you clear it or change device. Export a copy of anything you need. They are your side of the story; the other person hasn’t agreed to them.', {b: <strong><Link className="help-link" href="/vault">{w('Private records')}</Link>:</strong>})}</li>
          </ul>

          <h2>{w('Assistants and the API')}</h2>
          <p>{rich('Connect ChatGPT, Claude or another MCP client to {code}. Five tools that check quotes and wording work without signing in. Tools that read or create your projects use OAuth or a 30-day token from {link}. Neither ever returns a client’s review link, so an assistant can’t approve on anyone’s behalf. See the {link2} for every endpoint.', {code: <code>/mcp</code>, link: <Link className="help-link" href="/connect">{w('Connect')}</Link>, link2: <a className="help-link" href="/api/openapi">{w('OpenAPI description')}</a>})}</p>

          <h2>{w('Testing ContractLock')}</h2>
          <p>{rich('Please use made-up projects and people. Questions, connector reviews and security reports: {mail}.', {mail: <ContactLink />})}</p>
        </section>
      </main>
    </>
  );
}
