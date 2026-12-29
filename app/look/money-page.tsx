'use client';
import Link from 'next/link';
import {useCallback, useEffect, useState} from 'react';
import {Header} from '../ui';
import {Skeleton, api} from '../ui-core';
import dynamic from 'next/dynamic';
import {loadScopes} from '../workspace/load-scopes';
import type {OvProject} from '../workspace/types';
import {useAuth} from '@/lib/auth/client';
import {formatMoney, type Version} from '@/lib/scope';
import {tidy} from '@/lib/minor';
import {ClaimAnswer, claimAmount, useClaims} from './claims';
import {MoneyBar, moneyParts, TwoSlips, type Part} from './mark';
import {useWords} from './words';
import s from './look.module.css';

// SPD-01: fetched when someone opens the figures, not with every visit to the page.
const InsightsPanel = dynamic(() => import('../insights-panel').then(m => m.InsightsPanel), {ssr: false, loading: () => <Skeleton lines={3} />});

type Row = {v: Version; o: OvProject};
const KINDS = ['in', 'said', 'late', 'due'] as const;
/** One currency at a time: amounts in different currencies are never added up. */
function totals(rows: Row[]) {
  const by = new Map<string, {parts: Part[]; open: number}>();
  for (const {o} of rows) {
    const had = by.get(o.currency) ?? {parts: KINDS.map(kind => ({kind, amount: 0})), open: 0}, more = moneyParts(o);
    by.set(o.currency, {parts: had.parts.map((p, i) => ({...p, amount: tidy(p.amount + more[i].amount)})), open: tidy(had.open + (o.balance ?? 0))});
  }
  return [...by].sort((a, b) => b[1].open - a[1].open);
}

/** All your money across agreements: what is in, what is said to be paid, what is late, and what you owe others. */
export default function MoneyPage() {
  const {t, fill, day} = useWords(), {user, loading} = useAuth(), on = !!user, {claims, load} = useClaims(on);
  const [rows, setRows] = useState<Row[] | null>(null), [error, setError] = useState(''), [deep, setDeep] = useState(false);
  const read = useCallback(async () => {
    try {
      const [ov, scopes] = await Promise.all([api('/api/overview') as Promise<{projects: OvProject[]}>, loadScopes()]), of = new Map(scopes.map(v => [v.project_id, v]));
      setRows(ov.projects.flatMap(o => { const v = of.get(o.project_id); return v && o.agreed_total ? [{v, o}] : []; })); setError('');
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { if (on) queueMicrotask(() => void read()); }, [on, read]);
  const owed = (rows ?? []).filter(r => !r.o.sender_pays), mine = (rows ?? []).filter(r => r.o.sender_pays);
  const line = ({v, o}: Row) => {
    const claim = claims.filter(c => c.project_id === o.project_id);
    return <li key={o.project_id}>
      <TwoSlips state="both" />
      <div><h3><Link className={s.name} href={`/?project=${o.project_id}&tab=money`}>{v.content.client || v.content.title}</Link></h3><p>{v.content.title}</p></div>
      <p className={s.when}>{claim.length ? fill(t.toCheck, {amount: claim.map(claimAmount).join(' + ')}) : o.late ? (o.late.days === 1 ? t.dayLate : fill(t.daysLate, {n: o.late.days})) : o.balance === 0 ? '' : o.due ? fill(t.by, {date: day(o.due)}) : ''}</p>
      <div className={s.sum}><p>{o.balance === 0 ? t.allIn : fill(o.sender_pays ? t.paidOf : t.inOf, {in: formatMoney(o.paid, o.currency), total: formatMoney(o.agreed_total!, o.currency)})}</p><MoneyBar parts={moneyParts(o)} /></div>
    </li>;
  };
  const group = (title: string, list: Row[], youPay: boolean) => {
    const sums = totals(list), names = {in: youPay ? t.paidBar : t.inBar, said: t.saidBar, late: t.lateBar, due: youPay ? t.toPayBar : t.dueBar};
    return <section className={s.block}>
      {sums.map(([currency, x]) => <div key={currency} className={s.pot}><h2>{x.open > 0 ? fill(youPay ? t.stillPay : t.stillCome, {amount: formatMoney(x.open, currency)}) : t.allIn}</h2><MoneyBar parts={x.parts} tall /><dl className={s.key}>{x.parts.filter(p => p.amount > 0).map(p => <div key={p.kind}><dt><span className={s.swatch + ' ' + s[p.kind]} aria-hidden="true" />{names[p.kind]}</dt><dd>{formatMoney(p.amount, currency)}</dd></div>)}</dl></div>)}
      {sums.length > 1 && <p className={s.lead}>{t.apart}</p>}
      <h2 className={s.sub}>{title}</h2><ul className={s.rows}>{[...list].sort((a, b) => (b.o.late?.days ?? 0) - (a.o.late?.days ?? 0) || (b.o.balance ?? 0) - (a.o.balance ?? 0)).map(line)}</ul>
    </section>;
  };
  return <><Header /><main className={s.page} id="content" tabIndex={-1}>
    <div className={s.titleRow}><h1>{t.money}</h1>{on && <div className={s.acts}><Link className="secondary" href="/payments">{t.payDetails}</Link></div>}</div>
    {error && <p className="error" role="alert">{fill(t.cantLoad, {why: error})} <button type="button" className="help-link" onClick={() => void read()}>{t.retry}</button></p>}
    {!on && !loading ? <div className={s.first}><p>{t.signInMoney}</p><Link className={s.fill} href="/auth/sign-in?return_to=%2Fmoney">{t.signIn}</Link></div>
      : !rows ? !error && <Skeleton cards={1} lines={4} />
        : !rows.length ? <div className={s.first}><TwoSlips state="none" big /><h2>{t.noMoney}</h2><p>{t.noMoneyBody}</p></div>
          : <>
            {claims.length > 0 && <div className={s.claims}>{claims.map(c => <section key={c.id}><h2>{fill(t.paidSays, {who: c.client, amount: claimAmount(c)})}</h2><p>{fill(t.paidCheck, {title: c.title, ref: c.utr})}</p><ClaimAnswer claim={c} onDone={() => { void load(); void read(); }} /></section>)}</div>}
            {owed.length > 0 && group(t.whoOwes, owed, false)}
            {mine.length > 0 && group(t.whomYou, mine, true)}
            {owed.length > 0 && <details className="disclosure" onToggle={e => setDeep(e.currentTarget.open)}><summary>{t.accounts} <span className="quiet">{t.accountsBody}</span></summary>{deep && <InsightsPanel signedIn />}</details>}
          </>}
  </main></>;
}
