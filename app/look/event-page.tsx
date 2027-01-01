'use client';
import Link from 'next/link';
import {useRouter, useSearchParams} from 'next/navigation';
import {useCallback, useEffect, useMemo, useState, type FormEvent} from 'react';
import {Skeleton, api, post} from '../ui-core';
import {loadScopes} from '../workspace/load-scopes';
import type {OvProject} from '../workspace/types';
import {handToEditor} from '@/lib/deal-draft';
import {vendorMoney, type EventCollection, type EventVendor} from '@/lib/event-collections';
import {PLAN_STRINGS} from '@/lib/i18n/plan-strings';
import {askEveryone, notBooked, planScope, sumByCurrency, takeAsk, type PlanAsk} from '@/lib/event-plan';
import {arrived, going, joined, rememberVendor, withLink} from '@/lib/event-link';
import {tidy} from '@/lib/minor';
import {formatMoney, type Version} from '@/lib/scope';
import type {PointView} from '@/lib/side-record';
import {waLink} from '@/lib/whatsapp-share';
import {MoneyBar, Sheets, TwoSlips, type YesState} from './mark';
import {usePayerWords} from './payer-words';
import s from './look.module.css';

type Asked = {project_id: string; points: PointView[]};
type Data = {events: EventCollection[]; scopes: Version[]; money: Map<string, OvProject>; asked: Map<string, PointView[]>};
/** One person you pay: the plan's own line, joined with the agreement made with them. */
type Row = {v: EventVendor; deal: Version | null; o: OvProject | null; points: PointView[]; yes: YesState; agreed: boolean; paid: number; total: number; currency: string; /** Paid by the plan, not on the agreement's record. */ off: number};

async function readAll(): Promise<Data> {
  const [{collections}, scopes, ov] = await Promise.all([api('/api/events') as Promise<{collections: EventCollection[]}>, loadScopes(), api('/api/overview') as Promise<{projects: OvProject[]}>]);
  // Agreements written since from "Get a yes" find their vendor again.
  const waiting = going();
  const events = waiting.length ? await Promise.all(collections.map(async c => {
    const found = joined(c, scopes, waiting);
    if (!found.length) return c;
    const next = found.reduce((x, f) => withLink(x, f.vendor, f.project), c);
    // UX-04: a link that could not be kept is tried again next time; the plan itself still opens.
    try { await api(`/api/events/${encodeURIComponent(c.id)}`, {...post(next), method: 'PUT'}); } catch { return next; }
    arrived(found.map(f => f.vendor));
    return next;
  })) : collections;
  const ids = [...new Set(events.flatMap(c => c.vendors.flatMap(v => v.projectId ? [v.projectId] : [])))], asked = new Map<string, PointView[]>();
  for (let i = 0; i < ids.length; i += 60) for (const a of (await api('/api/side-ask?projects=' + ids.slice(i, i + 60).map(encodeURIComponent).join(',')) as {agreements: Asked[]}).agreements) asked.set(a.project_id, a.points);
  return {events, scopes, money: new Map(ov.projects.map(o => [o.project_id, o])), asked};
}

function rowOf(v: EventVendor, c: EventCollection, d: Data): Row {
  const deal = (v.projectId && d.scopes.find(x => x.project_id === v.projectId && !x.archived)) || null, o = deal ? d.money.get(deal.project_id) ?? null : null, plan = vendorMoney(v, c.currency);
  const agreed = o?.in_force != null, yes: YesState = agreed ? 'both' : deal?.status === 'changes_requested' ? 'them' : deal ? 'you' : 'none';
  const same = agreed && o.currency === c.currency, off = same ? tidy(Math.max(0, plan.paid - o.paid)) : 0;
  return {v, deal, o, points: deal ? d.asked.get(deal.project_id) ?? [] : [], yes, agreed, off, ...(agreed ? {paid: tidy(o.paid + off), total: o.agreed_total ?? 0, currency: o.currency} : {paid: plan.paid, total: plan.fee, currency: c.currency})};
}

/** A wedding, a move, a renovation: many people to pay, one question to all of them, and who said yes to what. */
export default function EventPage({empty}: {/** Shown when there is no plan yet, or nobody in it. */ empty: React.ReactNode}) {
  const {p, t, fill, day, lang} = usePayerWords(), router = useRouter();
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState(''), [chosen, setChosen] = useState(useSearchParams().get('id') ?? ''), [asked] = useState(takeAsk);
  const load = useCallback(async () => { try { setData(await readAll()); setError(''); } catch (e) { setError((e as Error).message); } }, []);
  useEffect(() => { queueMicrotask(() => void load()); const back = () => { if (document.visibilityState === 'visible') void load(); }; document.addEventListener('visibilitychange', back); return () => document.removeEventListener('visibilitychange', back); }, [load]);
  if (!data) return <main className={s.page} id="content" tabIndex={-1}>{error ? <p className="error" role="alert">{fill(t.cantLoad, {why: error})} <button type="button" className="help-link" onClick={() => void load()}>{t.retry}</button></p> : <Skeleton cards={2} lines={3} />}</main>;
  const c = data.events.find(x => x.id === chosen) ?? data.events[0];
  if (!c) return <>{empty}</>;

  const plan = '/events?plan=1&id=' + encodeURIComponent(c.id);
  // "Caterer (to book)" is a gap in the plan, not someone who could say yes.
  const rows = c.vendors.filter(v => !notBooked(v)).map(v => rowOf(v, c, data)), money = (n: number, cur = c.currency as string) => formatMoney(n, cur);
  // Nobody is booked yet, so there is nothing to have said yes to: the plan itself is the page.
  if (!rows.length) return <>{empty}</>;
  const dates = [...new Set([c.startDate, ...c.subEvents.map(x => x.eventDate), c.endDate].filter(x => /^\d{4}-\d\d-\d\d$/.test(x)))].sort();
  const when = dates.length > 1 ? `${day(dates[0])} – ${day(dates.at(-1))}` : dates.length ? day(dates[0]) : '';
  const getYes = (v: EventVendor) => { rememberVendor(c.id, v.id); if (handToEditor(planScope(c, v, PLAN_STRINGS[lang], p.trades, d => day(d)), '/events')) router.push('/?guided=1'); };
  const save = async (next: EventCollection) => { try { await api(`/api/events/${encodeURIComponent(c.id)}`, {...post(next), method: 'PUT'}); await load(); } catch (e) { setError((e as Error).message); } };
  const act = (r: Row, tab = '', look = 'secondary') => r.deal ? <Link className={look} href={`/?project=${r.deal.project_id}${tab}`}>{p.openIt}<span className="sr-only">: {r.v.vendorName}</span></Link> : <button type="button" className={look} onClick={() => getYes(r.v)}>{p.getYes}<span className="sr-only">: {r.v.vendorName}</span></button>;

  const turn = rows.filter(r => r.points.some(x => x.turn === 'owner' && x.state === 'open'));
  const look = [
    ...turn.map(r => ({key: 'a' + r.v.id, title: fill(p.answered, {who: r.v.vendorName}), body: r.points.filter(x => x.turn === 'owner' && x.state === 'open').map(x => x.topic).join(', '), act: act(r, '&tab=changes', s.fill)})),
    ...rows.filter(r => !r.agreed && r.paid > 0).map(r => ({key: 'p' + r.v.id, title: fill(p.paidNoYes, {who: r.v.vendorName, amount: money(r.paid, r.currency)}), body: p.paidNoYesBody, act: act(r, '', s.fill)})),
    ...rows.filter(r => r.off > 0).map(r => ({key: 'o' + r.v.id, title: fill(p.paidNoRecord, {who: r.v.vendorName, amount: money(r.off)}), body: p.paidNoRecordBody, act: act(r, '&tab=money', s.fill)})),
  ];
  const inSum = rows.filter(r => r.currency === c.currency), total = tidy(inSum.reduce((n, r) => n + r.total, 0)), paid = tidy(inSum.reduce((n, r) => n + r.paid, 0)), left = tidy(inSum.reduce((n, r) => n + Math.max(0, r.total - r.paid), 0));
  const next = rows.filter(r => r.v.paymentDueDate && r.total > r.paid).sort((a, b) => a.v.paymentDueDate.localeCompare(b.v.paymentDueDate))[0];
  const free = data.scopes.filter(x => !x.archived && x.content.payer === 'sender' && !data.events.some(e => e.vendors.some(v => v.projectId === x.project_id)));

  return (
    <main className={s.page} id="content" tabIndex={-1}>
      <div className={s.titleRow}>
        <div><h1>{c.title}</h1><p className={s.lead}>{[when, c.city, rows.length === 1 ? p.people1 : rows.length ? fill(p.peopleN, {n: rows.length}) : ''].filter(Boolean).join(' · ')}</p></div>
        <div className={s.acts}>
          {data.events.length > 1 && <label className="sr-label"><span className="sr-only">{p.which}</span><select value={c.id} onChange={e => setChosen(e.target.value)}>{data.events.map(x => <option key={x.id} value={x.id}>{x.title}</option>)}</select></label>}
          <Link className="secondary" href={plan}>{p.plan}</Link>
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <Sheets
          you={<section aria-labelledby="ask-h"><h2 id="ask-h">{p.changed}</h2><p>{p.changedBody}</p><AskAll key={c.id} start={asked?.plan === c.id ? asked : null} rows={rows} getYes={getYes} onAsked={load} /></section>}
          them={<section aria-labelledby="look-h"><h2 id="look-h">{p.needYou}</h2>{look.length ? <ul className={s.turns}>{look.map(x => <li key={x.key}><h3>{x.title}</h3><p>{x.body}</p>{x.act}</li>)}</ul> : <p className={s.calm}>{p.allFine}</p>}</section>} />
        <Answers rows={rows} />
        <section className={s.block} aria-labelledby="who-h">
          <h2 id="who-h">{p.who}</h2>
          <ul className={s.rows + ' ' + s.people}>{rows.map(r => <VendorRow key={r.v.id} r={r} c={c} act={act(r)} free={free} link={to => void save(withLink(c, r.v.id, to))} />)}</ul>
        </section>
        <div className={s.cards}>
          <section className={s.aside}><h2>{fill(p.inAll, {amount: money(total)})}</h2><p>{fill(p.inAllBody, {paid: money(paid), left: money(left)})}{inSum.length < rows.length && ' ' + p.otherCur}</p></section>
          <section className={s.aside}><h2>{p.nextPay}</h2><p>{next ? fill(p.nextPayBody, {who: next.v.vendorName, amount: money(tidy(next.total - next.paid), next.currency), date: day(next.v.paymentDueDate)}) : p.nextPayNone}</p><p>{p.traceable}</p></section>
        </div>
    </main>
  );
}

const newGroup = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');
/** One question to everyone it touches. Each gets it on their own agreement; nobody sees the others. */
function AskAll({start, rows, getYes, onAsked}: {/** A day was just changed in the plan: the question it raises, for the people it touches. */ start: PlanAsk | null; rows: Row[]; getYes: (v: EventVendor) => void; onAsked: () => Promise<void>}) {
  const {p, fill} = usePayerWords(), can = rows.filter(r => r.deal && !r.deal.revoked), cannot = rows.filter(r => !r.deal);
  const [topic, setTopic] = useState(start?.topic ?? ''), [text, setText] = useState(start?.text ?? ''), [price, setPrice] = useState(true), [off, setOff] = useState<string[]>(() => start ? can.filter(r => !start.people.includes(r.v.id)).map(r => r.v.id) : []), [busy, setBusy] = useState(false), [group, setGroup] = useState(newGroup), [done, setDone] = useState(false), [problems, setProblems] = useState<string[]>([]);
  const to = can.filter(r => !off.includes(r.v.id));
  if (!can.length) return <><p>{p.noneToAsk}</p>{cannot[0] && <button type="button" className={s.fill} onClick={() => getYes(cannot[0].v)}>{p.getYes}: {cannot[0].v.vendorName}</button>}</>;
  async function ask(e: FormEvent) {
    e.preventDefault(); setBusy(true); setProblems([]); setDone(false);
    let sentAny = false;
    try {
      const asked = await askEveryone(to.map(r => r.deal!.project_id), projects => api('/api/side-ask', post({projects, group, question: {topic, text, wants_price: price}})) as Promise<{asked: {project_id: string; seq?: number; error?: string}[]}>, () => { sentAny = true; });
      const failed = asked.filter(a => !a.seq);
      setProblems(failed.map(a => fill(p.askedNot, {who: to.find(r => r.deal!.project_id === a.project_id)?.v.vendorName ?? '', why: a.error ?? ''})));
      // The same question may be sent again to whoever was missed: one group never asks anyone twice.
      if (!failed.length) { setTopic(''); setText(''); setGroup(newGroup()); setOff([]); setDone(true); }
      await onAsked();
    } catch (x) {
      if (sentAny) await onAsked().catch(() => {});
      setProblems([(x as Error).message]);
    } finally { setBusy(false); }
  }
  return (
    <form className={s.askAll} onSubmit={ask} data-testid="ask-all">
      <label>{p.whatChanged}<input required minLength={2} maxLength={120} value={topic} placeholder={p.whatChangedPh} onChange={e => { setTopic(e.target.value); setDone(false); }} /></label>
      {/* On a phone the first line is all there is to see until something has changed. */}
      <div className={s.more} data-open={topic.trim() !== ''}>
        <label>{p.sayIt}<textarea required minLength={3} maxLength={2000} rows={2} value={text} placeholder={p.sayItPh} onChange={e => setText(e.target.value)} /></label>
        <fieldset><legend>{p.whom}</legend>
          {can.map(r => <label key={r.v.id}><input type="checkbox" checked={!off.includes(r.v.id)} onChange={() => setOff(o => o.includes(r.v.id) ? o.filter(x => x !== r.v.id) : [...o, r.v.id])} />{r.v.vendorName}</label>)}
          <label className={s.apart}><input type="checkbox" checked={price} onChange={e => setPrice(e.target.checked)} />{p.wantPrice}</label>
        </fieldset>
        {cannot.map(r => <p key={r.v.id}>{fill(p.cannotAsk, {who: r.v.vendorName})} <button type="button" className={s.plain} onClick={() => getYes(r.v)}>{p.getYes}</button></p>)}
      </div>
      {problems.map(x => <p key={x} className={s.problem} role="alert">{x}</p>)}
      {done && <p role="status"><strong>{p.askedAll}</strong></p>}
      <button className={s.fill + ' ' + s.more} data-open={topic.trim() !== ''} disabled={busy || !to.length}>{busy ? p.asking : to.length === 1 ? p.askThem1 : fill(p.askThemN, {n: to.length})}</button>
    </form>
  );
}

/** What came back, question by question. */
function Answers({rows}: {rows: Row[]}) {
  const {p, t, fill} = usePayerWords(), [all, setAll] = useState(false);
  const groups = useMemo(() => {
    const by = new Map<string, {topic: string; text: string; on: string; said: {r: Row; x: PointView}[]}>();
    for (const r of rows) for (const x of r.points) if (x.group) { const g = by.get(x.group) ?? {topic: x.topic, text: x.said[0].text, on: x.said[0].on, said: []}; g.said.push({r, x}); by.set(x.group, g); }
    return [...by].map(([id, g]) => ({id, ...g})).sort((a, b) => b.on.localeCompare(a.on));
  }, [rows]);
  if (!groups.length) return null;
  const origin = typeof location === 'undefined' ? '' : location.origin;
  return (
    <section className={s.block} aria-labelledby="answers-h" data-testid="answers">
      <h2 id="answers-h">{p.answers}</h2>
      {(all ? groups : groups.slice(0, 2)).map(g => {
        const adds = g.said.flatMap(({r, x}) => x.amount_is === 'extra' && x.state !== 'refused' ? [{currency: r.currency, amount: x.outcome?.amount ?? x.said.findLast(y => y.by === 'client' && y.amount !== null)?.amount ?? 0}] : []);
        return <section key={g.id} className={s.answers}>
          <h3>{g.topic}</h3><p className={s.lead}>{g.text}</p>
          <ul className={s.rows + ' ' + s.people + ' ' + s.replies}>{g.said.map(({r, x}) => {
            const last = x.said.findLast(y => y.by === 'client'), amount = x.outcome?.amount ?? last?.amount ?? null, link = `${origin}/review/${r.deal!.token}`;
            return <li key={r.v.id}>
              <TwoSlips state={x.state === 'settled' ? 'both' : last ? 'them' : 'you'} />
              <div><h4>{r.v.vendorName}</h4></div>
              <p>{x.state === 'settled' ? p.bothYes : x.state === 'refused' ? p.theySayNo : last ? last.text : p.noAnswer}</p>
              <p className={s.price}>{amount !== null && (x.amount_is === 'extra' ? <bdi dir="ltr">{(amount > 0 ? '+' : amount < 0 ? '−' : '') + formatMoney(Math.abs(amount), r.currency)}</bdi> : fill(p.asWhole, {amount: formatMoney(amount, r.currency)}))}</p>
              {x.turn === 'client' ? <a className="secondary" href={waLink(r.v.whatsappNumber || r.v.contactPhone, fill(p.tellText, {topic: g.topic, link}))} target="_blank" rel="noreferrer">{p.tell}<span className="sr-only">: {r.v.vendorName}</span></a> : <Link className="secondary" href={`/?project=${r.deal!.project_id}&tab=changes`}>{p.openIt}<span className="sr-only">: {r.v.vendorName}</span></Link>}
            </li>;
          })}</ul>
          {sumByCurrency(adds).map(([currency, sum]) => <p key={currency}><strong>{fill(sum > 0 ? p.soFar : p.lessSoFar, {amount: formatMoney(Math.abs(sum), currency)})}</strong></p>)}
        </section>;
      })}
      {groups.length > 2 && <button type="button" className={s.fold} aria-expanded={all} onClick={() => setAll(a => !a)}>{all ? t.showFewer : fill(t.showAll, {n: groups.length})}</button>}
    </section>
  );
}

function VendorRow({r, c, act, free, link}: {r: Row; c: EventCollection; act: React.ReactNode; free: Version[]; link: (project: string | null) => void}) {
  const {p, t, fill} = usePayerWords(), {v} = r, open = r.points.filter(x => x.state === 'open').length, day = c.subEvents.find(x => x.id === v.subEventId)?.title;
  const says = {both: t.both, you: t.youSaid, them: t.theySaid, none: t.nobody}[r.yes];
  const state = open ? (open === 1 ? p.open1 : fill(p.openN, {n: open})) : r.agreed ? p.saidYes : r.yes === 'them' ? p.wantsOther : r.yes === 'you' ? p.waitYes : p.noPaper;
  return (
    <li>
      <TwoSlips state={r.yes} label={says} />
      <div><h3>{v.vendorName}</h3><p>{[p.trades[v.category], day].filter(Boolean).join(', ')}</p></div>
      <div><p>{state}</p>
        {!r.deal && free.length > 0 && <label className={s.pick}><span className="sr-only">{fill(p.exists, {who: v.vendorName})}</span><select value="" onChange={e => { if (e.target.value) link(e.target.value); }}><option value="">{fill(p.exists, {who: v.vendorName})}</option>{free.map(x => <option key={x.project_id} value={x.project_id}>{x.content.client}: {x.content.title}</option>)}</select></label>}
        {r.deal && !r.agreed && <button type="button" className="link-button" onClick={() => link(null)}>{p.unlink}<span className="sr-only">: {v.vendorName}</span></button>}
      </div>
      <div className={s.sum}>{r.total > 0 && <><p>{r.paid >= r.total ? t.allIn : fill(t.paidOf, {in: formatMoney(r.paid, r.currency), total: formatMoney(r.total, r.currency)})}</p><MoneyBar parts={[{kind: 'in', amount: Math.min(r.paid, r.total)}, {kind: 'due', amount: Math.max(0, r.total - r.paid)}]} /></>}</div>
      {act}
    </li>
  );
}
