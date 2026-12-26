'use client';
import {usePlace} from '@/app/use-place';
import {useWork} from '@/app/use-work';
import {useEffect, useState} from 'react';
import {Download} from 'lucide-react';
import type {Insights} from '@/lib/insights';
import {formatMoney} from '@/lib/scope';
import {api, EmptyState, Skeleton} from './ui';

type Data = Insights & {options?: {clients: string[]; currencies: string[]}};
type Fx = {currency: string; rate: number; as_of: string; source: string} | {currency: string; error: string};
const PERIODS = [['all', 'All time'], ['month', 'This month'], ['12m', 'Last 12 months'], ['fy', 'This financial year']] as const;
const money = (m: Record<string, number>) => Object.entries(m).filter(([, v]) => v).map(([c, v]) => formatMoney(v, c)).join(' + ') || '—';

/** What the ledger shows across all approved agreements: where scope actually moves. SF-16 adds the ₹ recovered hero,
 * money and flow cards, a monthly series, filters and CSV export on top of every earlier card. */
export function InsightsPanel({signedIn}: {signedIn: boolean}) {
  const [data, setData] = useState<Data | null>(null), {w, say, month} = useWork();
  // The Indian figures belong to an Indian account, or to anyone with work in rupees.
  const place = usePlace(), india = place.india || !!data?.options?.currencies.includes('INR');
  const [error, setError] = useState('');
  // SF-16: filters (period, client, currency) re-read the route; the CSV export uses the same query.
  const [period, setPeriod] = useState('all'), [client, setClient] = useState(''), [currency, setCurrency] = useState(''), [inr, setInr] = useState(false), [fx, setFx] = useState<Fx[]>([]);
  const qs = new URLSearchParams({...(period !== 'all' ? {period} : {}), ...(client ? {client} : {}), ...(currency ? {currency} : {})}).toString();
  // UX-C26: a refetch dims the numbers (aria-busy) instead of leaving stale ones looking current; errors offer a retry.
  const [loading, setLoading] = useState(false), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    queueMicrotask(() => { if (live) { setLoading(true); setError(''); } });
    api('/api/insights' + (qs ? '?' + qs : '')).then(d => { if (live) setData(d); }, e => { if (live) setError((e as Error).message); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [signedIn, qs, attempt]);
  // INR equivalent: amounts with a locked rate are converted on the server; the rest use today's reference rate, named with its source.
  const unconverted = Object.keys(data?.recovered?.inr.unconverted ?? {}).join(',');
  useEffect(() => {
    if (!inr || !unconverted) return;
    let live = true;
    Promise.all(unconverted.split(',').map(c => api(`/api/fx?from=${c}&to=INR`).then(r => ({currency: c, ...r}) as Fx, e => ({currency: c, error: (e as Error).message}) as Fx))).then(list => { if (live) setFx(list); });
    return () => { live = false; };
  }, [inr, unconverted]);
  if (!signedIn) return <EmptyState title={w('Patterns across your projects')}>{w('Sign in to see where scope actually moves: change orders, rounds and goodwill.')}</EmptyState>;
  if (error) return <p className="error" role="alert">{w('Couldn’t load insights ({error}).', {error: say(error)})} <button type="button" className="help-link" onClick={() => setAttempt(n => n + 1)}>{w('Retry')}</button></p>;
  if (!data) return <Skeleton cards={2} lines={2} label={w('Loading insights…')} />;
  const filtered = !!qs;
  if (!data.projects && !filtered) return <EmptyState title={w('No approved agreements yet')}>{w('Insights appear once a client approves a scope and you start recording change orders, rounds and goodwill.')}</EmptyState>;
  const co = data.change_orders, r = data.revision_rounds, rec = data.recovered, m = data.money, f = data.flow;
  const inrValue = rec ? rec.inr.value + fx.reduce((t, x) => t + ('rate' in x ? (rec.inr.unconverted[x.currency] ?? 0) * x.rate : 0), 0) : 0;
  const filters = <div className="actions insights-filters" role="group" aria-label={w('Insights filters')}>
    <label>{w('Period')}<select value={period} onChange={e => setPeriod(e.target.value)}>{PERIODS.map(([v, l]) => <option key={v} value={v}>{w(l)}</option>)}</select></label>
    {(data.options?.clients.length ?? 0) > 1 && <label>{w('Client')}<select value={client} onChange={e => setClient(e.target.value)}><option value="">{w('All clients')}</option>{data.options!.clients.map(c => <option key={c} value={c}>{c}</option>)}</select></label>}
    {(data.options?.currencies.length ?? 0) > 1 && <label>{w('Currency')}<select value={currency} onChange={e => setCurrency(e.target.value)}><option value="">{w('All currencies')}</option>{data.options!.currencies.map(c => <option key={c} value={c}>{c}</option>)}</select></label>}
    <a className="secondary" href={'/api/insights?format=csv' + (qs ? '&' + qs : '')} download><Download size={14} aria-hidden="true" />{w('Export CSV')}</a>
  </div>;
  if (!data.projects) return <div className="section-gap">{filters}<p className="fine">{w('No approved agreements match these filters.')}</p></div>;
  return (
    <div className={'section-gap insights-body' + (loading ? ' is-loading' : '')} aria-busy={loading || undefined}>
      {filters}
      {rec && <section className={'insights-hero' + (Object.keys(inr ? {} : rec.last_12).length > 1 ? ' multi' : '')} aria-label={w('Recovered from change orders')}>
        <span className="eyebrow">{Object.keys(rec.last_12).every(c => c === 'INR') || inr ? w('₹ recovered') : w('Recovered')} · {w('last 12 months')}</span>
        <strong>{inr ? formatMoney(Math.round(inrValue * 100) / 100, 'INR') : money(rec.last_12)}</strong>
        <em>{w('{amount} this month', {amount: money(rec.this_month)})} · {rec.change_orders === 1 ? w('1 change order paid for') : w('{n} change orders paid for', {n: rec.change_orders})} · {w('{amount} all time', {amount: money(rec.total)})}</em>
        <p className="fine">{w('Approved change-order value the client has actually paid: payments go to the agreed fee first, then to change orders in the order they were approved.')}</p>
        {Object.keys(rec.last_12).some(c => c !== 'INR') && <p className="fine"><button className="help-link" aria-pressed={inr} onClick={() => setInr(v => !v)}>{inr ? w('Show by currency') : w('Show INR equivalent')}</button>{inr && <> · {Object.keys(rec.inr.locked).length ? w('{currencies} at the rate locked in the scope', {currencies: Object.keys(rec.inr.locked).join(', ')}) : ''}{fx.map(x => 'rate' in x ? ' ' + w('{currency} at {rate} ({source}, {date})', {currency: x.currency, rate: x.rate, source: x.source, date: x.as_of}) : ' ' + w('{currency} not converted: {error}', {currency: x.currency, error: say(x.error)})).join(' ·')}</>}</p>}
      </section>}
      <h3>{data.projects === 1 ? w('Across 1 approved agreement') : w('Across {n} approved agreements', {n: data.projects})}</h3>
      <div className="agreement-grid">
        <div><span>{w('Fees at approval')}</span><strong className="money-fig money-pair">{money(data.fee_at_approval)}</strong><em>{w('now {amount}', {amount: money(data.fee_now)})}</em></div>
        <div><span>{w('Captured by change orders')}</span><strong className="money-fig money-pair">{money(data.change_order_value)}</strong><em>{w('{n} approved', {n: co.approved})}{co.approval_rate !== null ? ` · ${w('{n}% approval', {n: Math.round(co.approval_rate * 100)})}` : ''}</em></div>
        <div><span>{w('Scope creep caught')}</span><strong className="money-fig money-pair">{money(data.creep.caught)}</strong><em>{data.creep.requests === 1 ? w('1 request') : w('{n} requests', {n: data.creep.requests})} · {w('{amount} billed', {amount: money(data.creep.approved)})}{Object.values(data.creep.declined).some(v => v > 0) ? ` · ${w('{amount} declined', {amount: money(data.creep.declined)})}` : ''}</em></div>
        <div><span>{w('Goodwill absorbed')}</span><strong className="money-fig money-pair">{money(data.goodwill_value)}</strong>{data.goodwill_hours > 0 && <em>{w('{n}h', {n: Math.round(data.goodwill_hours * 100) / 100})}</em>}</div>
        <div><span>{w('Revision rounds')}</span><strong>{w('{used} used / {sold} sold', {used: r.average_used ?? 0, sold: r.average_included ?? 0})}</strong><em>{w('per project · {n} over', {n: r.projects_over})}</em></div>
      </div>
      {m && f && <>
        <h4 className="section-gap">{w('Money')}</h4>
        <div className="agreement-grid">
          <div><span>{w('Received')}</span><strong className="money-fig money-pair">{money(m.received)}</strong><em>{w('net of refunds')}</em></div>
          <div><span>{w('Outstanding')}</span><strong className="money-fig money-pair">{money(m.outstanding)}</strong><em>{w('agreed total not yet received')}</em></div>
          <div><span>{w('Overdue')}</span><strong className="money-fig money-pair">{money(m.overdue)}</strong><em>{Object.keys(m.msmed_overdue).length ? w('{amount} past the MSMED due date', {amount: money(m.msmed_overdue)}) : w('issued invoices past due')}</em></div>
          {(india || Object.keys(m.msmed_interest).length > 0) && <div><span>{w('MSMED interest accrued')}</span><strong className="money-fig money-pair">{money(m.msmed_interest)}</strong><em>{w('estimate · 3× RBI bank rate, monthly rests')}</em></div>}
          {(india || m.tds_pending > 0) && <div><span>{w('TDS certificates pending')}</span><strong>{m.tds_pending}</strong><em>{w('projects with TDS and money received')}</em></div>}
        </div>
        <h4 className="section-gap">{w('Flow')}</h4>
        <div className="agreement-grid">
          <div><span>{w('Change-order approval time')}</span><strong>{f.co_latency_days === null ? '—' : f.co_latency_days === 1 ? w('1 day') : w('{n} days', {n: f.co_latency_days})}</strong><em>{w('median, proposal to decision')}</em></div>
          <div><span>{w('Radar catches → change orders')}</span><strong>{f.radar.catches} → {f.radar.change_orders} → {f.radar.approved}</strong><em>{w('out-of-scope emails · proposed · approved')}</em></div>
          <div><span>{w('Rate-card hit rate')}</span><strong>{f.rate_card_hit_rate === null ? '—' : `${Math.round(f.rate_card_hit_rate * 100)}%`}</strong><em>{f.rate_card_hit_rate === null ? w('appears once change orders use a rate card') : w('change orders priced from the rate card')}</em></div>
          <div><span>{w('Retainer utilisation')}</span><strong>{f.retainer_utilisation === null ? '—' : `${Math.round(f.retainer_utilisation * 100)}%`}</strong><em>{f.retainer_utilisation === null ? w('appears once retainer usage is recorded') : w('of monthly quota used')}</em></div>
        </div>
      </>}
      {data.series?.some(x => x.change_orders || Object.keys(x.recovered).length || Object.keys(x.goodwill).length) && <>
        <h4 className="section-gap">{w('By month')}</h4>
        <div className="table-scroll" tabIndex={0} role="region" aria-label={w('By month, scrolls sideways')}><table className="insights-series"><caption className="sr-only">{w('Change orders, money recovered and goodwill by month')}</caption><thead><tr><th scope="col">{w('Month')}</th><th scope="col">{w('Change orders')}</th><th scope="col">{w('Recovered')}</th><th scope="col">{w('Goodwill')}</th></tr></thead>
          <tbody>{data.series.filter(x => x.change_orders || Object.keys(x.recovered).length || Object.keys(x.goodwill).length).map(x => <tr key={x.month}><th scope="row">{month(x.month)}</th><td>{x.change_orders}</td><td>{money(x.recovered)}</td><td>{money(x.goodwill)}</td></tr>)}</tbody></table></div>
      </>}
      {data.observations.length > 0 && <ul className="observations">{data.observations.map((o, i) => <li key={i}>{say(o)}</li>)}</ul>}
      <h4 className="section-gap">{w('By client')}</h4>
      {data.clients.map(c => (
        <div className="history" key={c.client}>
          <strong>{c.client}</strong> <span>{[c.projects === 1 ? w('1 project') : w('{n} projects', {n: c.projects}), w('{n} change orders ({approved} approved, {amount})', {n: c.change_orders, approved: c.approved_change_orders, amount: money(c.added_value)}), w('goodwill {amount}', {amount: money(c.goodwill)}), w('{n} rounds over', {n: c.rounds_over}), w('{n} days late inputs', {n: c.days_late})].join(' · ')}</span>
        </div>
      ))}
      <p className="fine">{w('Based only on what you record in each project’s ledger. Private to your account.')}</p>
    </div>
  );
}
