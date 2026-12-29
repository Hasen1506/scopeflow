'use client';
import Link from 'next/link';
import {useState} from 'react';
import {FromChat} from '../from-chat';
import GuidedBuilder from '../components/guided-builder';
import {localCurrency} from '@/lib/profile';
import type {Scope} from '@/lib/scope';
import type {Ws} from '../workspace/state';
import {useWords} from './words';
import s from './look.module.css';

/** A new agreement. Which side you are on comes first: it decides who is asked for a yes to pay, and who for a yes to work. */
export function Start({w, close}: {w: Ws; close: () => void}) {
  const {t} = useWords(), [pay, setPay] = useState(false), [form, setForm] = useState(false);
  const sided = (scope: Scope): Scope => { const {payer: _p, ...rest} = scope; return pay ? {...rest, payer: 'sender'} : rest; };
  const go = (scope: Scope, message?: string) => { w.applyGuidedScope(sided(scope), message); close(); };
  // A blank page promises nothing yet: rounds of changes are asked about when the work is of a kind that has them.
  // UX-14: this page closes in the same step as the draft is set aside, and stays when it could not be. One step later the
  // address would still say ?new=1 while the workspace draws, and that opens Today.
  const blank = () => void w.parkAndNewScope(() => { close(); w.setDraft(d => sided({...d, revisions: w.defaults.revisions ?? 0})); });
  const others = pay
    ? [['/check', t.checkWords, t.checkWordsBody], ['/events', t.event, t.eventBody], ['/vault', t.keep, t.keepBody]] as const
    : null;
  return (
    <main className={s.page} id="content" tabIndex={-1}>
      <h1>{pay ? t.payTitle : t.newTitle}</h1>
      <fieldset className={s.side}><legend>{t.whichSide}</legend>
        <label><input type="radio" name="side" checked={!pay} onChange={() => setPay(false)} />{t.iWork}</label>
        <label><input type="radio" name="side" checked={pay} onChange={() => setPay(true)} />{t.iPay}</label>
      </fieldset>
      {others && <ul className={s.ways}>{others.map(([href, title, body]) => <li key={href}><Link href={href}><strong>{title}</strong><span>{body}</span></Link></li>)}</ul>}
      <div className={s.startGrid}>
        <section aria-labelledby="start-chat">
          <h2 id="start-chat">{form ? t.form : pay ? t.chatPay : t.chatTitle}</h2>
          {pay && !form && <p className="quiet">{t.chatPayBody}</p>}
          {form ? <GuidedBuilder compact onBuild={go} /> : <FromChat currency={w.defaults.currency ?? localCurrency(navigator.language, Intl.DateTimeFormat().resolvedOptions().timeZone)} defaults={{revisions: 0, ...w.defaults}} ai={w.signedIn && w.ai.enabled ? w.ai : null} onStart={go} />}
        </section>
        <section className={s.aside} aria-labelledby="start-other">
          <h2 id="start-other">{t.orWrite}</h2>
          <button type="button" className="secondary" onClick={blank}>{t.write}</button>
          <button type="button" className="secondary" onClick={() => setForm(f => !f)}>{form ? t.chatTitle : t.form}</button>
          <Link className="secondary" href="/templates">{t.template}</Link>
          <button type="button" className="help-link" onClick={() => { close(); w.setTab('project'); w.setImportOpen(true); w.setImportError(''); }}>{t.importIt}</button>
        </section>
      </div>
    </main>
  );
}
