'use client';
import {usePages} from '@/app/use-work';
import {useMemo, useState} from 'react';
import {msmeQuote, MSMED_DISCLAIMER, type RateBasis} from '@/lib/msmed';
import {formatMoney} from '@/lib/currency';
import {localToday} from '@/lib/time';

/** The interactive part of /msme-interest: everything is computed in the browser. */
export function MsmeInterestCalculator() { const {w, say} = usePages();
  const [amount, setAmount] = useState('100000');
  const [accepted, setAccepted] = useState('2026-07-17');
  const [days, setDays] = useState('15');
  const [paid, setPaid] = useState(localToday());
  const [basis, setBasis] = useState<RateBasis>('on_due_date');
  const out = useMemo(() => msmeQuote({amount, accepted, days, paid, basis}), [amount, accepted, days, paid, basis]);
  const inr = (minor: number) => formatMoney(minor / 100, 'INR');
  return (
    <form className="ledger-form msme-form" aria-label={w('MSMED interest calculator')} onSubmit={e => e.preventDefault()}>
      <div className="two-col">
        <label>{w('Amount due (₹)')}<input type="number" min={1} step="0.01" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} /></label>
        <label>{w('Day of acceptance (or deemed acceptance)')}<input type="date" value={accepted} onChange={e => setAccepted(e.target.value)} /></label>
        <label>{w('Payment period agreed in writing (days, at most 45)')}<input type="number" min={0} max={45} value={days} onChange={e => setDays(e.target.value)} /></label>
        <label>{w('Paid on (or today)')}<input type="date" value={paid} onChange={e => setPaid(e.target.value)} /></label>
      </div>
      <label>{w('Bank Rate')}<select value={basis} onChange={e => setBasis(e.target.value as RateBasis)}><option value="on_due_date">{w('The rate on the day payment fell due (default)')}</option><option value="per_period">{w('Each period’s own rate')}</option></select></label>
      {out && <div role="status" aria-live="polite">
        <p><strong data-testid="msme-interest-total">{w('Interest under MSMED s.16: {inr}', {inr: inr(out.r.interest)})}</strong> ({say(MSMED_DISCLAIMER)}) · {w('payment was due by {due}; interest from {from}', {due: out.due.pay_by, from: out.due.interest_from})}{!out.r.covered && ' · ' + w('the Bank Rate table does not reach back that far, so this is incomplete')}.</p>
        {out.r.periods.length > 0 && <div className="table-scroll" tabIndex={0} role="region" aria-label={w('Interest by period, scrolls sideways')}><table className="msme-table"><thead><tr><th>{w('From')}</th><th>{w('To')}</th><th className="num">{w('Days')}</th><th>{w('Rate a year')}</th><th className="num">{w('Interest')}</th><th className="num">{w('Balance')}</th></tr></thead><tbody>{out.r.periods.map(p => <tr key={p.from}><td>{p.from}</td><td>{p.to}</td><td className="num">{p.days}</td><td>{p.rates.map(g => `${g.rate_pa}% × ${g.days}d`).join(', ')}</td><td className="num">{inr(p.interest)}</td><td className="num">{inr(p.closing)}</td></tr>)}</tbody></table></div>}
      </div>}
    </form>
  );
}
