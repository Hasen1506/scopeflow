'use client';
import {useEffect, useRef, useState, type KeyboardEvent, type ReactNode} from 'react';
import {flushSync} from 'react-dom';
import {ArrowUpRight, Copy, Eye, ShieldAlert, ShieldCheck, X} from 'lucide-react';
import {Paper} from '../ui';
import {Skeleton} from '../ui-core';
import {KeptPanel} from '../side/kept';
import {PointsPanel} from '../side/points';
import {sideProps} from '../side/side-record';
import {useSide, type Side} from '../side/use-side';
import {sheetNow} from '../scope-sheet';
import {computable} from '@/lib/money';
import {loadCatalog, translator} from '@/lib/i18n';
import {sayEntry} from '@/lib/i18n/entries';
import {SIDE_STRINGS} from '@/lib/i18n/side-strings';
import {pointsFor} from '@/lib/side-record';
import {formatMoney, senderPays} from '@/lib/scope';
import {formatInZone, localDay} from '@/lib/time';
import {approvalStep} from '../workspace/approval';
import {changesStep} from '../workspace/changes';
import {paymentStep} from '../workspace/money';
import {settingsStep} from '../workspace/settings';
import type {Ws} from '../workspace/state';
import {ClaimAnswer, claimAmount, type Claim} from './claims';
import {MoneyBar, moneyParts, Sheets, TwoSlips, type Part} from './mark';
import {Letters} from './letters';
import {usePayerWords} from './payer-words';
import {useWords} from './words';
import {WritePage} from './write-page';
import {useWork} from '../use-work';
import {sayNext} from '@/lib/i18n/next-strings';
import s from './look.module.css';

const TABS = ['agreement', 'changes', 'money', 'record'] as const;
export type TabId = typeof TABS[number];
export const tabOf = (v: string | null | undefined): TabId => TABS.find(t => t === v) ?? 'agreement';
/** Where each section of the page lives. Links and shortcuts name the section; its tab opens first. */
const HOME: Record<string, TabId> = {'step-scope': 'agreement', 'step-approval': 'agreement', 'step-changes': 'changes', 'side-record': 'changes', 'step-payment': 'money', 'project-settings': 'record'};

type Props = {w: Ws; tab: TabId; setTab: (t: TabId) => void; claims: Claim[]; onClaim: () => void; error: string};
export function Project(p: Props) {
  const {w} = p;
  if (w.opening) return <main className={s.page} id="content" tabIndex={-1}><Skeleton cards={1} lines={4} /></main>;
  return w.active ? <Agreement {...p} /> : <Draft {...p} />;
}

/** What just happened, or went wrong, beside the forms. The same messages as in the first look. */
function Dock({w, error}: {w: Ws; error: string}) {
  const box = useRef<HTMLDivElement>(null), {w: L, say} = useWork();
  useEffect(() => { if (error) box.current?.scrollIntoView({block: 'nearest'}); }, [error]);
  return (
    <div className={s.dock} ref={box}>
      {error && <p className="error" role="alert">{say(error)}</p>}
      {w.notice && <p className="muted-box" role="status"><span>{say(w.notice)}</span><button type="button" className="dismiss" aria-label={L('Dismiss message')} onClick={() => w.setNotice('')}><X size={14} /></button></p>}
      {w.undo && <p className="muted-box" role="status"><span>{L('Your previous draft was replaced.')} <button className="help-link" onClick={w.undoReplace}>{L('Undo')}</button> <button className="help-link" onClick={() => w.setUndo(null)}>{L('Dismiss')}</button></span></p>}
    </div>
  );
}

/** Not saved yet: it is written on the page they will get. */
function Draft({w, error}: Props) {
  const {t} = useWords();
  return (
    <main className={s.page} id="content" tabIndex={-1}>
      <button type="button" className={s.back} onClick={w.goHome}>{t.today}</button>
      <div className={s.titleRow} id="project-top"><h1>{w.draft.title.trim() || t.add}</h1><div className={s.acts}><button type="button" className="secondary" onClick={() => w.setPreviewModalOpen(true)}><Eye size={16} aria-hidden="true" />{t.seeAs}</button></div></div>
      <p className={s.lead}>{t.draftNote}</p>
      <Dock w={w} error={error} />
      <section id="step-scope" aria-label={t.agreement}><WritePage w={w} /></section>
    </main>
  );
}

/** The agreement as it reads now; opened up, new words are written on that same sheet and go out as the next version. */
function Sheet({w, children}: {w: Ws; children: ReactNode}) {
  const {w: L} = useWork(), open = w.reviseOpen, name = w.changed ? L('Continue your revision') : L('Revise the scope'), hint = L('saves as version {n} with a new link', {n: w.active!.version + 1});
  const show = (on: boolean) => { flushSync(() => w.setReviseOpen(on)); if (!on) document.getElementById('revise')?.focus(); };
  return (
    <section id="step-scope" className={s.forms} aria-label={L('Scope')}>
      {open && <div className={s.titleRow}><div><h2>{name}</h2><p className="quiet">{hint}</p></div><button type="button" className="secondary" onClick={() => show(false)}>{L('Close')}</button></div>}
      {open ? <WritePage w={w} /> : children}
      {!open && <p><button type="button" id="revise" className="help-link" onClick={() => show(true)}>{name}</button> <span className="quiet">· {hint}</span></p>}
    </section>
  );
}

function Agreement({w, tab, setTab, claims, onClaim, error}: Props) {
  const {t, fill, day, lang} = useWords(), doc = useWork(), active = w.active!, lv = w.ledgerView, o = w.activeOv, side = useSide(active.project_id, w.ledgerReload);
  // A newer version may be out while the one before it still stands.
  const inForce = active.status === 'approved' ? active : w.history.find(v => v.version === (lv?.baseline?.version ?? o?.in_force)) ?? null;
  const content = (inForce ?? active).content, who = content.client.trim(), youPay = senderPays(content), cur = content.currency, zone = w.timeZone;
  const points = side.view?.points ?? [], mine = pointsFor(points, 'owner').length + w.openAsks, theirs = pointsFor(points, 'client').length + w.pendingCos;
  const sheet = inForce && inForce === active && !w.changed && lv?.agreement && lv.baseline?.version === active.version ? sheetNow(active.content, lv.agreement) : null;

  // Anything that points at a section opens its tab first: links, shortcuts, "Record change order".
  const go = useRef(setTab);
  useEffect(() => { go.current = setTab; });
  useEffect(() => {
    const step = (e: Event) => { const to = HOME[String((e as CustomEvent).detail)]; if (to) flushSync(() => go.current(to)); };
    window.addEventListener('scopeflow:step', step);
    return () => window.removeEventListener('scopeflow:step', step);
  }, []);
  const [signal] = useState(w.coSignal);
  useEffect(() => { if (w.coSignal !== signal) go.current('changes'); }, [w.coSignal, signal]);
  const onLink = (e: React.MouseEvent) => { const id = (e.target as Element).closest?.('a[href^="#"]')?.getAttribute('href')?.slice(1); if (!id || !HOME[id]) return; e.preventDefault(); flushSync(() => setTab(HOME[id])); document.getElementById(id)?.scrollIntoView({block: 'start'}); };

  const badge = {agreement: null, record: null, changes: mine ? {n: mine, you: true} : theirs ? {n: theirs, you: false} : null, money: claims.length ? {n: claims.length, you: true} : null};
  const names = {agreement: t.agreement, changes: t.changes, money: t.money, record: t.record};
  const list = useRef<HTMLDivElement>(null);
  const keys = (e: KeyboardEvent) => {
    const i = TABS.indexOf(tab), to = e.key === 'ArrowRight' ? TABS[(i + 1) % 4] : e.key === 'ArrowLeft' ? TABS[(i + 3) % 4] : e.key === 'Home' ? TABS[0] : e.key === 'End' ? TABS[3] : null;
    if (!to) return;
    e.preventDefault(); setTab(to); list.current?.querySelector<HTMLElement>('#tab-' + to)?.focus();
  };
  const panel = (id: TabId) => ({id: 'panel-' + id, role: 'tabpanel', 'aria-labelledby': 'tab-' + id, hidden: tab !== id, className: s.panel});
  const sentOn = formatInZone((inForce ?? active).created, zone, lang), signedOn = inForce ? formatInZone(inForce.decided, zone, lang) : '';
  const next = sayNext(w.next, lang), total = o?.agreed_total ?? null, due = o?.due ?? content.due;

  return (
    <main className={s.page} id="content" tabIndex={-1} onClick={onLink}>
      <button type="button" className={s.back} onClick={w.goHome}>{t.today}</button>
      <div className={s.titleRow} id="project-top">
        <div><h1>{content.title}</h1><p className={s.lead}>{who}{active.version > 1 && ', ' + fill(t.version, {n: active.version})}</p></div>
        {!active.revoked && <div className={s.acts}><a className="secondary" href={'/review/' + active.token} target="_blank" rel="noreferrer">{t.their}<ArrowUpRight size={16} aria-hidden="true" /></a><button type="button" className="secondary" onClick={() => void w.copyReviewLink()}><Copy size={16} aria-hidden="true" />{t.copyTheirs}</button></div>}
      </div>
      {inForce ? <Sheets head
        you={<><h2>{t.youYes}</h2><p>{sentOn}</p></>}
        both={<><TwoSlips state="both" label={t.both} /><div><h2>{fill(t.agreed, {amount: formatMoney(total ?? content.fee, cur)})}</h2><p>{due ? fill(t.byDate, {date: day(due)}) : t.noDate}</p></div></>}
        them={<><h2>{t.theyYes}</h2><p>{signedOn}</p><p>{inForce.signer}</p></>} />
        : <Sheets head
          you={<><h2>{t.youYes}</h2><p>{sentOn}</p></>}
          them={active.status === 'changes_requested' ? <><h2>{t.theyAsk}</h2><p>{formatInZone(active.decided, zone, lang)}</p></> : <div className={s.gap}><h2>{t.theirsHere}</h2><p>{next.title}</p></div>} />}

      {!(tab === 'money' && w.next.kind === 'confirm_payment' && claims.length > 0) && <section className={s.next} aria-label={t.next}><div><h2>{next.title}</h2><p>{next.detail}</p></div><div className={s.acts}>{w.next.kind === 'confirm_payment' && claims.length > 0 ? <button type="button" className="primary" onClick={() => setTab('money')}>{t.lookIn}</button> : w.nextActions}</div></section>}
      <Dock w={w} error={error} />

      <div className={s.tabs} role="tablist" aria-label={t.tabs} ref={list} onKeyDown={keys}>
        {TABS.map(id => { const b = badge[id]; return <button key={id} type="button" role="tab" id={'tab-' + id} aria-selected={tab === id} aria-controls={'panel-' + id} tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}>{names[id]}{b && <span className={b.you ? s.countYou : s.countThem}><span aria-hidden="true">{b.n}</span><span className="sr-only">{fill(b.you ? t.turnYou : t.turnThem, {n: b.n})}</span></span>}</button>; })}
      </div>

      <div {...panel('agreement')}>
        <div className={w.reviseOpen ? s.forms : s.read}>
          <Sheet w={w}>{sheet ? <Paper scope={sheet.scope} now={sheet.now} version={active.version} status={active.status} t={doc.t} /> : <Paper scope={computable(w.preview)} version={active.version + (w.changed ? 1 : 0)} status={w.changed ? 'draft' : active.status} t={doc.t} />}</Sheet>
          <aside className={s.forms}>
            {inForce === active && !w.archived && <section className={s.aside}><h2>{t.otherWords}</h2><p>{t.otherWordsBody}</p><button type="button" className="secondary" onClick={() => setTab('changes')}>{t.change}</button></section>}
            {approvalStep(w)}
          </aside>
        </div>
      </div>

      <div {...panel('changes')}>
        <div className={s.forms}>
          {changesStep(w, false)}
          <section id="side-record" className="editor flow-step" aria-labelledby="points-h"><div className="step-head"><h3 id="points-h">{SIDE_STRINGS[lang].askTitle}</h3></div><PointsPanel side={side} {...sideProps(w)} /></section>
        </div>
      </div>

      <div {...panel('money')}>
        {inForce && total !== null && o && <Money parts={moneyParts(o)} currency={cur} balance={o.balance ?? 0} youPay={youPay} />}
        {claims.length > 0 && <div className={s.claims}>{claims.map(c => <section key={c.id}><h2>{fill(t.paidSays, {who: c.client, amount: claimAmount(c)})}</h2><p>{fill(t.paidCheck, {title: c.title, ref: c.utr})}</p><ClaimAnswer claim={c} onDone={onClaim} /></section>)}</div>}
        <div className={s.forms}>{paymentStep(w)}</div>
      </div>

      <div {...panel('record')}><Record w={w} side={side} who={who} yesOn={inForce?.decided ?? null} /></div>
    </main>
  );
}

/** What is in, what they say they paid, what is late and what is still to come: one line, then the same in figures. */
export function Money({parts, currency, balance, youPay}: {parts: Part[]; currency: string; balance: number; youPay: boolean}) {
  const {t, fill} = useWords(), names = {in: youPay ? t.paidBar : t.inBar, said: t.saidBar, late: t.lateBar, due: youPay ? t.toPayBar : t.dueBar};
  return (
    <section className={s.block}>
      <h2>{balance > 0 ? fill(youPay ? t.stillPay : t.stillCome, {amount: formatMoney(balance, currency)}) : t.allIn}</h2>
      <MoneyBar parts={parts} tall />
      <dl className={s.key}>{parts.filter(p => p.amount > 0).map(p => <div key={p.kind}><dt><span className={s.swatch + ' ' + s[p.kind]} aria-hidden="true" />{names[p.kind]}</dt><dd>{formatMoney(p.amount, currency)}</dd></div>)}</dl>
    </section>
  );
}

type Line = {key: string; by: 'you' | 'them' | 'service'; name?: string; what: string; at: string};
const SHOWN = 12;
/** Everything either side did, newest first, from every part of the record. */
function Record({w, side, who, yesOn}: {w: Ws; side: Side; who: string; yesOn: string | null}) {
  const {t, p: pay, fill, day, lang} = usePayerWords(), active = w.active!, lv = w.ledgerView, zone = w.timeZone, youPay = senderPays(active.content), [all, setAll] = useState(false);
  // The entries use the same translations as the client's page; English shows until they have loaded.
  const [, loaded] = useState('');
  useEffect(() => { void loadCatalog(lang).then(() => loaded(lang), () => {}); }, [lang]);
  const base = lv?.baseline?.content, items = base ? [...(lv?.agreement?.items ?? []), ...(lv?.agreement?.removed ?? [])] : [];
  const lines: Line[] = [
    ...w.history.flatMap((v): Line[] => [{key: 'v' + v.version, by: 'you', what: fill(t.sentV, {n: v.version}), at: v.created}, ...(v.decided ? [{key: 'd' + v.version, by: 'them' as const, name: v.signer ?? undefined, what: fill(v.status === 'approved' ? t.yesV : t.noV, {n: v.version}), at: v.decided}] : [])]),
    ...(lv?.entries ?? []).map((e): Line => ({key: 'l' + e.seq, by: e.actor === 'client' ? 'them' : e.actor === 'system' ? 'service' : 'you', what: youPay && e.kind === 'payment_received' && e.payload ? fill(pay.didPay, {amount: formatMoney(Number((e.payload as {amount: number}).amount), active.content.currency), date: day((e.payload as {received: string}).received)}) : sayEntry(e, active.content.currency, items, base?.client_inputs ?? [], translator(lang)), at: e.created})),
    ...(side.view?.items ?? []).flatMap((i): Line[] => [{key: 'k' + i.seq, by: i.by === 'owner' ? 'you' : 'them', what: fill(t.photo, {title: i.title}), at: i.created}, ...(i.shown && i.shown !== i.created ? [{key: 's' + i.seq, by: i.by === 'owner' ? 'you' as const : 'them' as const, what: fill(t.shownOn, {title: i.title}), at: i.shown}] : []), ...(i.answer ? [{key: 'a' + i.answer.seq, by: i.by === 'owner' ? 'them' as const : 'you' as const, name: i.answer.signer, what: fill(i.answer.answer === 'right' ? t.yesOn : t.noOn, {title: i.title}), at: i.answer.on}] : [])]),
    ...(side.view?.points ?? []).flatMap(p => p.said.map((x, i): Line => ({key: 'p' + x.seq, by: x.by === 'owner' ? 'you' : 'them', name: x.by === 'client' ? x.name : undefined, what: i === 0 ? fill(t.asked, {title: p.topic}) : fill(t.answered, {title: p.topic, text: x.reply === 'agree' ? t.settled : x.reply === 'no' ? t.refused : [x.text, x.amount !== null ? formatMoney(x.amount, active.content.currency) : ''].filter(Boolean).join(' · ')}), at: x.on}))),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const shown = all ? lines : lines.slice(0, SHOWN), chain = lv?.chain, sealed = (chain?.intact ? chain.count : 0) + (side.view?.count ?? 0);
  const broken = chain && !chain.intact ? chain.at : side.view?.state === 'invalid' ? '' : null, decided = w.history.find(v => v.decided && v.status !== 'pending');
  const name = (l: Line) => l.by === 'you' ? t.you : l.by === 'service' ? t.service : l.name || who || t.them;
  return <>
    <div className={s.read}>
      <section aria-labelledby="all-lines">
        <h2 id="all-lines">{t.everything}</h2>
        <table className={s.lines}><thead><tr><th scope="col">{t.who}</th><th scope="col">{t.what}</th><th scope="col">{t.when}</th></tr></thead>
          <tbody>{shown.map(l => <tr key={l.key}><th scope="row"><TwoSlips state={l.by === 'service' ? 'none' : l.by} />{name(l)}</th><td>{l.what}</td><td>{formatInZone(l.at, zone, lang)}</td></tr>)}</tbody></table>
        {lines.length > SHOWN && <button type="button" className="help-link" aria-expanded={all} onClick={() => setAll(a => !a)}>{all ? t.showFewer : fill(t.all, {n: lines.length})}</button>}
      </section>
      <aside className={s.forms}>
        {broken !== null ? <section className={s.alarm} role="alert"><h2><ShieldAlert size={20} aria-hidden="true" />{fill(t.broken, {n: broken})}</h2><p>{t.brokenBody}</p></section>
          : sealed > 0 && <section className={s.seal}><h2><ShieldCheck size={20} aria-hidden="true" />{t.untouched}</h2><p>{fill(t.untouchedBody, {n: sealed})}</p></section>}
        <section className={s.aside}><h2>{t.takeIt}</h2><p>{t.takeItBody}</p><div className={s.acts}>
          {decided && <a className="secondary" href={w.receiptUrl(decided)} download>{t.pdf}</a>}
          <button type="button" className="secondary" onClick={w.exportProject}>{t.full}</button>
          {decided && <a className="secondary" href={`/api/scopes/${active.project_id}/dispute-pack`} download>{t.pack}</a>}
        </div><a className="help-link" href="/verify">{t.checkIt}</a></section>
      </aside>
    </div>
    <div className={s.forms}>
      <section className="editor flow-step" aria-labelledby="kept-h"><div className="step-head"><h3 id="kept-h">{t.keep}</h3></div><KeptPanel side={side} projectId={active.project_id} who={who} readonly={!!w.archived} /></section>
      {youPay && w.activeOv && w.activeOv.paid > 0 && <Letters who={who} title={active.content.title} currency={active.content.currency} paid={w.activeOv.paid} yesOn={yesOn ? localDay(yesOn) : null} kept={side.view?.items.filter(i => i.by === 'owner' && i.shown).length ?? 0} phone={w.trust?.client_phone ?? ''} />}
      {settingsStep(w)}
    </div>
  </>;
}
