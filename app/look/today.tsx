'use client';
import Link from 'next/link';
import {useState, type ReactNode} from 'react';
import {formatMoney, money} from '@/lib/scope';
import type {Ws} from '../workspace/state';
import type {Card} from '../workspace/home-cards';
import {waiting} from '../workspace/home-cards';
import {ClaimAnswer, claimAmount, type Claim} from './claims';
import {Plans} from './plans';
import {MoneyBar, moneyParts, Sheets, TwoSlips, type YesState} from './mark';
import {useWords} from './words';
import {sayNext} from '@/lib/i18n/next-strings';
import s from './look.module.css';
import {localToday} from '@/lib/time';

type Item = {key: string; rank: number; title: string; body: ReactNode; acts: ReactNode};
const FIRST = 5;
const start1 = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** An agreement whose yes from both sides stands, a newer version waiting or not. */
const agreed = (c: Card) => c.stage !== 'archived' && c.ov?.in_force != null;
/** Paid in full is not the end: the work can still be owed. With a date it ends when that has passed, without one when something was handed over. */
const finished = (c: Card) => c.stage === 'archived' || (agreed(c) && c.stage === 'approved' && c.ov?.balance === 0 && !c.ov.pending_changes && (c.ov.due ? c.ov.due < localToday() : !!c.ov.delivered));
const yes = (c: Card): YesState => c.ov?.in_force != null ? 'both' : c.stage === 'changes_requested' ? 'them' : c.stage === 'awaiting' ? 'you' : 'none';

/** Whose turn it is: yours, theirs, and what is simply running. */
export function Today({w, claims, onClaim, open, start, error}: {w: Ws; claims: Claim[]; onClaim: () => void; open: (c: Card, tab?: string, then?: 'revise' | 'change_order') => void; start: () => void; error: string}) {
  const {t, lang, fill, day, ago} = useWords(), {searchRef, query, setQuery} = w, [all, setAll] = useState(false), [done, setDone] = useState(false);
  const live = w.cards.filter(c => c.stage !== 'archived'), who = (c: Card) => c.s.content.client.trim() || c.s.content.title;
  const go = (c: Card, label: string, tab?: string, then?: 'revise' | 'change_order') => <button type="button" className={s.fill} disabled={w.busy} onClick={() => open(c, tab, then)}>{label}</button>;
  const copy = (c: Card, first = true) => <button type="button" className={first ? s.fill : s.line} disabled={!!c.s.revoked} onClick={() => void w.copy(location.origin + '/review/' + c.s.token, 'Review link')}>{t.copyLink}</button>;

  const mine: Item[] = claims.map(c => ({key: 'claim-' + c.id, rank: 0, title: fill(t.paidSays, {who: c.client, amount: claimAmount(c)}), body: fill(t.paidCheck, {title: c.title, ref: c.utr}), acts: <ClaimAnswer claim={c} onDone={onClaim} />}));
  const theirs: Item[] = [];
  for (const c of live) {
    const o = c.ov, v = {who: who(c), title: c.s.content.title}, key = c.s.project_id, k = c.next.kind;
    const add = (rank: number, name: string, title: string, acts: ReactNode, body: ReactNode = v.title) => mine.push({key: key + name, rank, title, body, acts});
    if (k === 'fix_delivery') add(1, 'fix', fill(t.missing, v), go(c, t.readIt, 'changes'));
    if (k === 'check_payment') add(1, 'pay', fill(t.payMissing, v), go(c, t.readIt, 'money'));
    if (o?.open_requests) add(2, 'req', o.open_requests === 1 ? fill(t.asks, v) : fill(t.asksN, {...v, n: o.open_requests}), go(c, t.answer, 'changes'));
    if (o?.points_you) add(2, 'point', o.points_you === 1 ? fill(t.asks, v) : fill(t.asksN, {...v, n: o.points_you}), go(c, t.answer, 'changes'));
    if (c.stage === 'changes_requested') add(2, 'words', fill(t.wantsWords, v), go(c, t.revise, 'agreement', 'revise'), <>{v.title}{c.s.comment && <span className={s.words}>“{c.s.comment}”</span>}</>);
    if (o?.late && !o.sender_pays) add(3, 'late', fill(t.late, {...v, amount: formatMoney(o.late.amount, o.currency)}), go(c, t.openInvoice, 'money'), o.late.days === 1 ? fill(t.lateBody1, v) : fill(t.lateBody, {...v, n: o.late.days}));
    if (o?.no_pay_details) add(4, 'how', fill(t.noPayYet, v), <Link className={s.fill} href="/payments">{t.addPay}</Link>);
    if (k === 'countersign') add(4, 'sign', t.toSign, go(c, t.lookIn, 'agreement'), v.title + '. ' + sayNext(c.next, lang).title);
    if (k === 'replace_link') add(5, 'link', fill(t.linkOff, v), go(c, t.lookIn, 'agreement'));
    if (c.stage === 'awaiting') {
      const age = waiting(c);
      theirs.push({key, rank: 0, title: fill(t.has, v), body: <>{v.title}, {money(c.s.content)}. {start1(fill(o?.last_sent ? t.sent : t.made, {when: ago(o?.last_sent ?? c.s.created)}))}, {o?.viewed ? fill(t.opened, {when: ago(o.viewed.last)}) : t.unopened}.</>, acts: <div className={s.acts}>{copy(c)}{age.due && <button type="button" className={s.line} disabled={w.busy} onClick={() => void w.remind(c.s)}>{t.remind}</button>}</div>});
    }
    if (o?.pending_changes) theirs.push({key: key + 'change', rank: 0, title: fill(t.hasChange, v), body: <>{v.title}{!!o.pending_value && <>, <bdi dir="ltr">{(o.pending_value > 0 ? '+' : '−') + formatMoney(Math.abs(o.pending_value), o.currency)}</bdi></>}</>, acts: <div className={s.acts}>{copy(c)}</div>});
    if (o?.points_them) theirs.push({key: key + 'point', rank: 0, title: fill(t.hasPoint, v), body: v.title, acts: <div className={s.acts}>{copy(c)}</div>});
  }
  mine.sort((a, b) => a.rank - b.rank);
  const n = mine.length, shown = all ? mine : mine.slice(0, FIRST);
  const list = (items: Item[]) => <ul className={s.turns}>{items.map(i => <li key={i.key}><h3>{i.title}</h3><p>{i.body}</p>{i.acts}</li>)}</ul>;

  const match = (title: string, client: string) => !query.trim() || (title + ' ' + client).toLowerCase().includes(query.trim().toLowerCase()), hit = (c: Card) => match(c.s.content.title, c.s.content.client);
  const running = w.cards.filter(c => agreed(c) && !finished(c) && hit(c)), over = w.cards.filter(c => finished(c) && hit(c));
  // The draft being written, then those set aside. Search looks through them too.
  const unsaved = w.unsavedCard?.props as {title: string; sync: 'saving' | 'saved' | 'error' | null; onOpen: () => void} | undefined;
  const drafts = [...(unsaved && match(unsaved.title, '') ? [{key: 'now', title: unsaved.title, note: unsaved.sync === 'error' ? t.offline : unsaved.sync === 'saving' ? t.saving : unsaved.sync === 'saved' ? t.kept : t.unsaved, open: unsaved.onOpen, drop: null as (() => void) | null}] : []),
    ...w.parkedDrafts.filter(p => match(p.draft.title, p.draft.client)).map(p => ({key: p.id, title: p.draft.title, note: [p.draft.client.trim(), fill(t.aside, {when: ago(new Date(p.savedAt).toISOString())})].filter(Boolean).join(', '), open: () => void w.resumeParkedDraft(p.id), drop: () => w.discardParkedDraft(p.id)}))];
  const row = (c: Card) => {
    const o = c.ov, label = {both: t.both, you: t.youSaid, them: t.theySaid, none: t.nobody}[yes(c)], due = o?.due ?? c.s.content.due;
    return <li key={c.s.project_id}>
      <TwoSlips state={yes(c)} label={label} />
      <div><h3><button type="button" className={s.name} disabled={w.busy} onClick={() => open(c)}>{c.s.content.title}</button></h3><p>{c.s.content.client}{o?.sender_pays && `, ${t.youPay}`}</p></div>
      <p className={s.when}>{due ? fill(t.by, {date: day(due)}) : t.noDate}</p>
      {o?.agreed_total ? <div className={s.sum}><p>{o.balance === 0 ? t.allIn : fill(o.sender_pays ? t.paidOf : t.inOf, {in: formatMoney(o.paid, o.currency), total: formatMoney(o.agreed_total, o.currency)})}</p><MoneyBar parts={moneyParts(o)} /></div> : <p className={s.sum}>{money(c.s.content)}</p>}
    </li>;
  };

  if (!w.cards.length && !drafts.length && !query) return (
    <main className={s.page} id="content" tabIndex={-1}>
      {error && <p className="error" role="alert">{error}</p>}
      <div className={s.first}><TwoSlips state="none" big /><h1>{t.firstTitle}</h1><p>{t.firstBody}</p><button type="button" className={s.fill} onClick={start}>{t.add}</button></div>
      <Plans />
    </main>
  );
  const many = w.cards.length + drafts.length > 4;
  return (
    <main className={s.page} id="content" tabIndex={-1}>
      <h1>{n === 0 ? t.waiting0 : n === 1 ? t.waiting1 : fill(t.waitingN, {n})}</h1>
      {error && <p className="error" role="alert">{error}</p>}
      <Sheets
        you={<section aria-labelledby="turn-you"><h2 id="turn-you">{t.yourTurn}</h2>{n ? list(shown) : <p className={s.calm}>{t.nothingYours}</p>}{n > FIRST && <button type="button" className={s.line} aria-expanded={all} onClick={() => setAll(a => !a)}>{all ? t.showFewer : fill(t.showAll, {n})}</button>}</section>}
        them={<section aria-labelledby="turn-them"><h2 id="turn-them">{t.theirTurn}</h2>{theirs.length ? list(theirs) : <p className={s.calm}>{t.nothingTheirs}</p>}</section>} />
      <Plans />
      {many && <label className={s.find}>{t.find}<input ref={searchRef} type="search" value={query} placeholder={t.findPh} aria-keyshortcuts="/" onChange={e => setQuery(e.target.value)} /></label>}
      {running.length > 0 && <section className={s.block} aria-labelledby="running"><h2 id="running">{t.running}</h2><ul className={s.rows}>{running.map(row)}</ul></section>}
      {drafts.length > 0 && <section className={s.block} aria-labelledby="drafts"><h2 id="drafts">{t.drafts}</h2><ul className={s.rows}>{drafts.map(d => <li key={d.key} className={s.draft}><TwoSlips state="none" label={t.nobody} /><div><h3><button type="button" className={s.name} onClick={d.open}>{d.title.trim() || t.untitled}</button></h3><p>{d.note}</p></div><div className={s.acts}>{d.drop && <button type="button" className="help-link" onClick={d.drop}>{t.discard}</button>}<button type="button" className="secondary" onClick={d.open}>{t.goOn}</button></div></li>)}</ul></section>}
      {query && !running.length && !drafts.length && !over.length && <p>{t.none} <button type="button" className="help-link" onClick={() => setQuery('')}>{t.emptyFind}</button></p>}
      {over.length > 0 && <section className={s.block}><button type="button" className={s.fold} aria-expanded={done || !!query} onClick={() => setDone(d => !d)}>{done ? t.hideFinished : over.length === 1 ? t.finished1 : fill(t.finished, {n: over.length})}</button>{(done || !!query) && <ul className={s.rows} lang={lang}>{over.map(row)}</ul>}</section>}
    </main>
  );
}
