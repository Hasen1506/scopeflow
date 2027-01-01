'use client';

import Link from 'next/link';
import {useEffect, useMemo, useState, type FormEvent} from 'react';
import {ArrowRight} from 'lucide-react';
import {blank, formatMoney, type Scope} from '@/lib/scope';
import {currencyList, currencyMark} from '@/lib/currency';
import {localCurrency} from '@/lib/profile';
import type {ChatDraft} from '@/lib/from-chat';
import {FromChat} from './from-chat';
import {Paper} from './ui';
import {useAppLang} from './components/app-lang-provider';
import {useWork} from './use-work';

/** An example price of a believable size in each currency: the same small website everywhere. */
const sampleIn = (code: string) => code === 'INR' ? 120000 : ({IDR: 25000000, VND: 60000000, UGX: 9000000, COP: 9000000, TZS: 6000000, KRW: 3200000, CLP: 2200000, ARS: 2400000, NGN: 1500000, HUF: 850000, PKR: 400000, LKR: 450000, JPY: 350000, KES: 200000, BDT: 180000, PHP: 90000, EGP: 80000, TRY: 80000, THB: 65000, TWD: 60000, RUB: 180000, CZK: 45000, MXN: 40000, ZAR: 32000, UAH: 80000, NPR: 180000, GHS: 25000, SEK: 24000, NOK: 24000, MAD: 18000, DKK: 16000, CNY: 15000, HKD: 18000, BRL: 9000, PLN: 9000, AED: 8800, SAR: 9000, QAR: 8800, MYR: 9000, ILS: 8500, PEN: 8000, RON: 10000, KWD: 700, BHD: 900, OMR: 900} as Record<string, number>)[code] ?? 2400;

const LINKS = ['/hub', '/check', '/events', '/templates', '/msme-interest', '/verify'];

/** The first screen is the product: three fields fill the sheet beside them, and that sheet is the draft you go on with. */
export default function Landing({onTry, onStart, signedIn = false, onOpenWorkspace}: {
  onTry: () => void;
  /** Opens the editor with what was typed here. */
  onStart: (scope: Scope, message?: string) => void;
  signedIn?: boolean;
  onOpenWorkspace?: () => void;
}) {
  const {strings} = useAppLang();
  const L = strings.landing, C = strings.chat, {t} = useWork();
  const [way, setWay] = useState<'type' | 'paste'>('type'), [read, setRead] = useState<ChatDraft | null>(null);
  const [client, setClient] = useState(''), [work, setWork] = useState(''), [fee, setFee] = useState(0), [currency, setCurrency] = useState('INR');
  useEffect(() => {
    const here = localCurrency(navigator.language, Intl.DateTimeFormat().resolvedOptions().timeZone);
    if (here !== 'INR') queueMicrotask(() => setCurrency(here));
  }, []);
  const typed = !!(client.trim() || work.trim() || fee);
  const sampleFee = sampleIn(currency);
  // Until something is typed the sheet is a worked example; then only what was typed is shown as theirs.
  const shown = useMemo<Scope>(() => {
    const total = fee || (typed ? 0 : sampleFee), title = work.trim() || (typed ? '' : L.exampleWork);
    return {...blank, currency, client: client.trim() || (typed ? '' : L.exampleClient), title, fee: total, deposit_pct: 50, items: title ? [{id: 'i_first', title: typed ? title : L.exampleItem, qty: 1, unit: '', price: total || null, acceptance: typed ? '' : L.exampleDone}] : []};
  }, [L, client, currency, fee, sampleFee, typed, work]);
  const start = (e: FormEvent) => {
    e.preventDefault();
    if (!typed) { onTry(); return; }
    onStart({...shown, deliverables: shown.items?.[0]?.title ?? ''});
  };

  // One agreement from the link to the last payment, in the amounts of the sheet above.
  const base = fee || sampleFee, unit = base >= 1000 ? 100 : 1, extra = Math.max(unit, Math.round(base * 0.15 / unit) * unit), half = Math.round(base * 50) / 100;
  const cash = (n: number) => formatMoney(n, currency), who = client.trim() || L.exampleClient;
  const figures = [cash(base), cash(base), cash(half), '+' + cash(extra), '', cash(base + extra - half)];

  return (
    <div className="landing">
      <section className="lp-hero" aria-labelledby="hero-title">
        <div>
          <h1 id="hero-title">{L.heroPre} <em>{L.heroEm}</em></h1>
          <p className="lead">{L.tagline}</p>
          <div className="lp-ways" role="group" aria-label={C.startTitle}>
            <button type="button" aria-pressed={way === 'type'} onClick={() => { setWay('type'); setRead(null); }}>{C.typeIt}</button>
            <button type="button" aria-pressed={way === 'paste'} onClick={() => setWay('paste')}>{C.pasteIt}</button>
          </div>
          {way === 'paste' ? <FromChat compact currency={currency} onRead={setRead} onStart={onStart} /> : <form className="lp-form" onSubmit={start}>
            <label className="wide">{L.clientLabel}<input value={client} maxLength={120} autoComplete="off" placeholder={L.exampleClient} onChange={e => setClient(e.target.value)} /></label>
            <label className="wide">{L.workLabel}<input value={work} maxLength={160} autoComplete="off" placeholder={L.exampleWork} onChange={e => setWork(e.target.value)} /></label>
            <label>{L.priceLabel}<span className="money-field"><select aria-label={L.currencyLabel} value={currency} onChange={e => setCurrency(e.target.value)}>{currencyList.map(c => <option key={c.code} value={c.code} aria-label={c.name}>{currencyMark(c.code)}</option>)}</select><input type="number" inputMode="decimal" min={0} max={10000000000} step="any" value={fee || ''} placeholder={String(sampleFee)} onChange={e => setFee(Math.max(0, Number(e.target.value) || 0))} /></span></label>
            <button type="submit" className="primary">{L.ctaPrimarySignedOut}<ArrowRight size={17} aria-hidden="true" /></button>
          </form>}
          <p className="lp-under">{signedIn ? <button type="button" className="help-link" onClick={onOpenWorkspace ?? onTry}>{L.ctaPrimarySignedIn}</button> : <span>{L.fineNoAccount}</span>}<Link className="help-link" href="/hub">{L.ctaCheckQuote}</Link></p>
        </div>
        <div className="lp-sheet" aria-label={L.sheetLabel} role="group"><Paper scope={way === 'paste' && read && (read.found.work || read.found.price) ? read.scope : shown} t={t} /></div>
      </section>

      <section className="lp-part" aria-labelledby="lp-how">
        <div>
          <h2 id="lp-how">{L.howTitle}</h2>
          <p>{L.howLead}</p>
          <p>{L.recordNote} <Link className="help-link" href="/verify">{L.recordCheck}</Link></p>
        </div>
        <ol className="lp-record">
          {L.record.map((r, i) => (
            <li key={r.title}>
              <span className="lp-n" aria-hidden="true">{i + 1}</span>
              <div><h3>{r.title.replace('{client}', who)}</h3><p>{r.body}</p></div>
              <span className="lp-fig" dir="ltr">{figures[i]}</span>
            </li>
          ))}
          <li className="lp-total"><span /><div><h3>{L.recordTotal}</h3></div><span className="lp-fig">{cash(base + extra)}</span></li>
        </ol>
      </section>

      <section className="lp-part" aria-labelledby="lp-ask">
        <h2 id="lp-ask">{L.askTitle}</h2>
        <dl className="lp-ask">
          {L.ask.map(q => <div key={q.q}><dt>{q.q}</dt><dd>{q.a}</dd></div>)}
        </dl>
      </section>

      <section className="lp-part" aria-labelledby="lp-more">
        <h2 id="lp-more">{L.moreTitle}</h2>
        <ul className="lp-more">
          {L.more.map((m, i) => <li key={m.title}><Link href={LINKS[i]}><strong>{m.title}</strong><span>{m.body}</span><ArrowRight size={16} aria-hidden="true" /></Link></li>)}
        </ul>
      </section>

      <section className="lp-cta" aria-labelledby="lp-start">
        <h2 id="lp-start">{L.ctaEndPre} <em>{L.ctaEndEm}</em></h2>
        <button type="button" className="primary" onClick={onTry}>{L.ctaPrimarySignedOut}<ArrowRight size={17} aria-hidden="true" /></button>
      </section>
    </div>
  );
}
