'use client';
import {useState} from 'react';
import {toast} from 'sonner';
import {amountStep} from '@/lib/money';
import {formatMoney} from '@/lib/scope';
import {waLink} from '@/lib/whatsapp-share';
import {usePayerWords} from './words';
import s from './look.module.css';

const inDays = (n: number) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);
/** When money you paid should come back: three messages, each saying only what is on the record or what you typed. */
export function Letters({who, title, currency, paid, yesOn, kept, phone}: {who: string; title: string; currency: string; paid: number; /** The day they said yes, or null. */ yesOn: string | null; /** Photos and notes they can see. */ kept: number; phone: string}) {
  const {p, fill, day} = usePayerWords(), [step, setStep] = useState(1), [amount, setAmount] = useState(String(paid)), [why, setWhy] = useState(''), [by, setBy] = useState<string | null>(null);
  const reason = why.trim().replace(/[^.!?।]$/, '$&.'), money = (n: number) => formatMoney(n, currency), date = by ?? inDays(step === 3 ? 15 : 7);
  const record = [yesOn && fill(p.recYes, {date: day(yesOn)}), kept > 0 && fill(p.recKept, {n: kept})].filter(Boolean).join(' ');
  const line = [p.letter1, p.letter2, p.letter3][step - 1], text = fill(line, {who, title, why: reason, paid: money(paid), amount: money(Number(amount) || 0), date: day(date), record}).replace(/ {2,}/g, ' ').trim();
  // A formal letter with nothing on the record starts at the payment, not at an empty first point.
  const letter = record ? text : text.split('\n').filter(l => !/^\d+\.\s*$/.test(l)).join('\n').replace(/^(\d+)\./gm, (() => { let n = 0; return () => `${++n}.`; })());
  const ready = why.trim().length > 4 && Number(amount) > 0;
  const copy = async () => { try { await navigator.clipboard.writeText(letter); toast.success(p.copied); } catch { toast.error(p.copyFail); } };
  return (
    <details className="disclosure" data-testid="letters"><summary>{p.backTitle}</summary>
      <div className={s.letters}>
        <p>{p.backBody}</p>
        <div className={s.pickers}>
          <label>{fill(p.backAmount, {cur: currency})}<input type="number" inputMode="decimal" min={amountStep(currency)} step={amountStep(currency)} value={amount} onChange={e => setAmount(e.target.value)} /></label>
          <label>{p.backWhy}<textarea rows={2} maxLength={600} value={why} placeholder={p.backWhyPh} onChange={e => setWhy(e.target.value)} /></label>
        </div>
        <fieldset className={s.side}><legend className="sr-only">{p.backTitle}</legend>{[p.step1, p.step2, p.step3].map((name, i) => <label key={name}><input type="radio" name="letter" checked={step === i + 1} onChange={() => { setStep(i + 1); setBy(null); }} />{name}</label>)}</fieldset>
        <p className={s.lead}>{[p.step1Hint, p.step2Hint, p.step3Hint][step - 1]}{!yesOn && ' ' + p.needYes}</p>
        {ready ? <><blockquote className={s.letter}>{letter}</blockquote>
          <div className={s.acts}><button type="button" className="primary" onClick={() => void copy()}>{p.copy}</button><a className="secondary" href={waLink(phone, letter)} target="_blank" rel="noreferrer">{p.whatsapp}</a></div></>
          : <p className="muted-box">{p.needWhy}</p>}
      </div>
    </details>
  );
}
