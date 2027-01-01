'use client';
import Link from 'next/link';
import {useRouter, useSearchParams} from 'next/navigation';
import {useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode} from 'react';
import {Skeleton, api} from '../ui-core';
import {usePlace} from '../use-place';
import {placeRules} from '@/lib/check-text';
import {readContactsDirectory, upsertDirectoryContact, writeContactsDirectory, type SavedContact} from '@/lib/contacts-directory';
import {currencyList, currencyMark, currencyName} from '@/lib/currency';
import {handToEditor} from '@/lib/deal-draft';
import {buildSubEventsCsv, buildSubEventsCsvFilename} from '@/lib/event-csv';
import {COLLECTION_BLUEPRINTS, makeId, vendorMoney, type CollectionKind, type EventCollection, type EventVendor, type SubEvent, type VendorCategory} from '@/lib/event-collections';
import {saveFile} from '@/lib/download';
import {rememberVendor} from '@/lib/event-link';
import {carryAsk, dayChanges, guestPlans, inOrder, isDay, keepGuestPlans, newPlan, notBooked, PlanProblem, planScope, planStore, putDay, putPerson, removeDay, roleOf, touched, typedAmount, type DayChange} from '@/lib/event-plan';
import {fill} from '@/lib/i18n/side-strings';
import {PLAN_STRINGS, type PlanStrings} from '@/lib/i18n/plan-strings';
import {privateStore} from '@/lib/private-storage';
import {formatMoney} from '@/lib/scope';
import {waLink} from '@/lib/whatsapp-share';
import {usePayerWords} from './payer-words';
import {useWords} from './words';
import s from './look.module.css';

type Say = PlanStrings & {trades: Record<VendorCategory, string>};
type Notice = {kind: 'removed'; text: string; more?: string; undo: () => Promise<void>} | {kind: 'day'; day: SubEvent; changes: DayChange[]; people: EventVendor[]} | {kind: 'saved'};
const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10); };
const badYear = (v: string) => v !== '' && (!isDay(v) || v < '2000' || v > '2100');

/** Days, places and the people to pay: the plan behind "who said yes to what". Signed out, it is kept in this browser. */
export default function PlanPage({account}: {account: string | null}) {
  const {p: payer, t, lang, day: showDay} = usePayerWords(), say: Say = {...PLAN_STRINGS[lang], trades: payer.trades}, router = useRouter(), asked = useSearchParams();
  const store = useMemo(() => planStore(account, api), [account]);
  const [plans, setPlans] = useState<EventCollection[] | null>(null), [chosen, setChosen] = useState(asked.get('id') ?? ''), [making, setMaking] = useState(asked.get('new') === '1');
  const [error, setError] = useState(''), [notice, setNotice] = useState<Notice | null>(null), [open, setOpen] = useState<string[]>(asked.get('add') === '1' ? ['new-person'] : []);
  const [guest, setGuest] = useState<EventCollection[]>([]), [contacts, setContacts] = useState<SavedContact[]>([]), noticeAt = useRef<HTMLDivElement>(null);
  const why = useCallback((e: unknown) => e instanceof PlanProblem ? PLAN_STRINGS[lang][e.code] : (e as Error).message, [lang]);
  const load = useCallback(async () => { try { setPlans(await store.load()); setError(''); } catch (e) { setError(why(e)); } }, [store, why]);
  const hidden = 'contractlock:guest-plan-not-mine:' + account;
  useEffect(() => { queueMicrotask(() => {
    void load(); setContacts(readContactsDirectory(privateStore(account)));
    if (account) { let no: string[] = []; try { no = JSON.parse(localStorage.getItem(hidden) ?? '[]') as string[]; } catch { /* nothing was put away */ } setGuest(guestPlans().filter(c => !no.includes(c.id))); }
  }); }, [load, account, hidden]);
  // The address says which plan this is, so a reload or a copied link comes back to it (NL-32).
  const shown = !making && plans ? (plans.find(x => x.id === chosen) ?? plans[0])?.id : undefined;
  useEffect(() => { if (shown && location.pathname === '/events') { const want = '/events?plan=1&id=' + encodeURIComponent(shown); if (location.pathname + location.search !== want) window.history.replaceState(null, '', want); } }, [shown]);
  // A half-written form is the only thing here that is not saved yet.
  useEffect(() => { if (!open.length) return; const hold = (e: BeforeUnloadEvent) => { if (document.querySelector('form[data-touched=true]')) e.preventDefault(); }; window.addEventListener('beforeunload', hold); return () => window.removeEventListener('beforeunload', hold); }, [open.length]);
  // What just happened is said where the reader is looking, and read out.
  useEffect(() => { if (notice && notice.kind !== 'saved') noticeAt.current?.scrollIntoView({block: 'nearest'}); }, [notice]);

  const toggle = (id: string, on: boolean) => { setOpen(o => on ? [...o.filter(x => x !== id), id] : o.filter(x => x !== id)); if (on) setNotice(null); };
  /** Runs one change against the plan as it is now. Returns the message to show in the form when it did not work. */
  const run = async (work: () => Promise<EventCollection[]>, then?: () => void) => { try { setPlans(await work()); setError(''); then?.(); return ''; } catch (e) { if (e instanceof PlanProblem && e.code === 'gone') void load(); return why(e); } };

  if (!plans) return <main className={s.page} id="content" tabIndex={-1}><h1 className="sr-only">{payer.plan}</h1>{error ? <p className="error" role="alert">{fill(t.cantLoad, {why: error})} <button type="button" className="help-link" onClick={() => void load()}>{t.retry}</button></p> : <Skeleton cards={2} lines={3} />}</main>;
  const mine = guest[0] && <div className={s.next} role="note"><div><p>{fill(say.guest, {name: guest[0].title})}</p></div><div className={s.acts}>
    <button type="button" className={s.fill} onClick={async () => { const one = guest[0], bad = await run(() => store.add(one), () => { keepGuestPlans(guestPlans().filter(c => c.id !== one.id)); setGuest(g => g.slice(1)); setChosen(one.id); setMaking(false); }); if (bad) setError(bad); }}>{say.guestKeep}</button>
    <button type="button" className={s.line} onClick={() => { try { localStorage.setItem(hidden, JSON.stringify([...(JSON.parse(localStorage.getItem(hidden) ?? '[]') as string[]), guest[0].id])); } catch { /* asked again next time */ } setGuest(g => g.slice(1)); }}>{say.guestNo}</button></div></div>;
  const c = plans.find(x => x.id === chosen) ?? plans[0];
  if (!c || making) return <main className={s.page} id="content" tabIndex={-1}>
    {c && <button type="button" className={s.back} onClick={() => setMaking(false)}>{say.back}</button>}
    {mine}{error && <p className="error" role="alert">{error}</p>}
    <NewPlan say={say} account={account} make={async plan => run(() => store.add(plan), () => { setChosen(plan.id); setMaking(false); setOpen([]); setNotice(null); window.scrollTo({top: 0}); })} />
  </main>;

  const change = (fn: (x: EventCollection) => EventCollection, then?: () => void) => run(() => store.change(c.id, fn), then);
  const money = (n: number) => formatMoney(n, c.currency), days = inOrder(c.subEvents), dates = days.map(d => d.eventDate).filter(isDay), undated = days.length - dates.length;
  const span = dates.length > 1 ? `${showDay(dates[0])} – ${showDay(dates.at(-1))}` : dates.length ? showDay(dates[0]) : isDay(c.startDate) ? showDay(c.startDate) : '';
  const getYes = (v: EventVendor) => { rememberVendor(c.id, v.id); if (handToEditor(planScope(c, v, say, say.trades, d => showDay(d)), '/events?plan=1&id=' + c.id)) router.push('/?guided=1'); };
  const learn = (v: EventVendor) => { if (notBooked(v)) return; const next = upsertDirectoryContact(contacts, {name: v.vendorName, contactPerson: v.contactPerson, category: v.category, phone: v.contactPhone, email: v.contactEmail, city: c.city}); setContacts(next); writeContactsDirectory(privateStore(account), next); };
  const what = (x: DayChange[]) => x.map(y => { const show = (v: string) => !v ? say.unset : y.what === 'date' && isDay(v) ? showDay(v) : v; return fill({date: say.wDate, time: say.wTime, place: say.wPlace, guests: say.wGuests}[y.what], {from: show(y.from), to: show(y.to)}); }).join(', ');
  const askAbout = (n: Extract<Notice, {kind: 'day'}>) => { carryAsk({plan: c.id, topic: n.day.title.slice(0, 120), text: fill(say.askText, {day: n.day.title, what: what(n.changes)}), people: n.people.map(v => v.id)}); router.push('/events?id=' + encodeURIComponent(c.id)); };
  const download = () => saveFile(new Blob(['\ufeff' + buildSubEventsCsv(c, days)], {type: 'text/csv;charset=utf-8'}), buildSubEventsCsvFilename(c.title));

  const saveDay = (d: SubEvent, next: SubEvent) => change(x => putDay(x, next), () => {
    toggle(d.id, false); const changes = dayChanges(d, next), who = touched(c, d.id); setNotice(changes.length && who.length ? {kind: 'day', day: next, changes, people: who} : {kind: 'saved'});
  });
  const dropDay = (d: SubEvent) => change(x => removeDay(x, d.id), () => {
    const theirs = c.vendors.filter(v => v.subEventId === d.id).map(v => v.id);
    toggle(d.id, false); setNotice({kind: 'removed', text: fill(say.removed, {name: d.title}), undo: async () => { const bad = await change(x => { const back = putDay(x, d); return {...back, vendors: back.vendors.map(v => theirs.includes(v.id) && v.subEventId === null ? {...v, subEventId: d.id} : v)}; }, () => setNotice(null)); if (bad) setError(bad); }});
  });
  const dropPerson = (v: EventVendor) => change(x => ({...x, vendors: x.vendors.filter(y => y.id !== v.id)}), () => {
    toggle(v.id, false); setNotice({kind: 'removed', text: fill(say.removed, {name: notBooked(v) ? roleOf(v) : v.vendorName}), more: v.projectId ? say.removedDeal : undefined, undo: async () => { const at = c.vendors.findIndex(y => y.id === v.id), bad = await change(x => ({...x, vendors: [...x.vendors.slice(0, at), v, ...x.vendors.slice(at)]}), () => setNotice(null)); if (bad) setError(bad); }});
  });

  return (
    <main className={s.page} id="content" tabIndex={-1}>
      {account && c.vendors.length > 0 && <Link className={s.back} href={'/events?id=' + encodeURIComponent(c.id)}>{payer.backEvent}</Link>}
      {!account && <div className={s.next} role="note"><div><p>{say.here}</p></div><Link className={s.fill} href="/auth/sign-in?return_to=%2Fevents%3Fplan%3D1">{say.signIn}</Link></div>}
      {mine}
      <div className={s.titleRow}>
        <div><h1>{c.title}</h1><p className={s.lead}>{[span, c.city].filter(Boolean).join(' · ')}{undated > 0 && dates.length > 0 && <><br />{undated === 1 ? say.noDates1 : fill(say.noDatesN, {n: undated})}</>}</p></div>
        <div className={s.acts}>
          {plans.length > 1 && <label className="sr-label"><span className="sr-only">{payer.which}</span><select value={c.id} onChange={e => { if (document.querySelector('form[data-touched=true]')) { setError(say.unsaved); return; } setChosen(e.target.value); setOpen([]); setNotice(null); setError(''); }}>{plans.map(x => <option key={x.id} value={x.id}>{x.title}</option>)}</select></label>}
          {!open.includes('plan') && <button type="button" className="secondary" onClick={() => toggle('plan', true)}>{say.changeEvent}</button>}
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div ref={noticeAt} role="status">
        {notice?.kind === 'removed' && <div className={s.next}><div><p><strong>{notice.text}</strong> {notice.more}</p></div><button type="button" className={s.line} onClick={() => void notice.undo()}>{say.undo}</button></div>}
        {notice?.kind === 'day' && <DayNotice n={notice} what={what(notice.changes)} say={say} ask={account ? () => askAbout(notice) : null} close={() => setNotice(null)} />}
        {notice?.kind === 'saved' && <span className="sr-only">{say.saved}</span>}
      </div>
      {open.includes('plan') && <PlanForm c={c} say={say} close={() => toggle('plan', false)} save={next => change(x => ({...x, ...next}), () => { toggle('plan', false); setNotice({kind: 'saved'}); })} />}

      <section className={s.block} aria-labelledby="days-h">
        <h2 id="days-h">{say.days}</h2>
        {!days.length && <p className={s.lead}>{say.noDays}</p>}
        {days.length > 0 && <ul className={s.rows}>{days.map(d => {
          const people = c.vendors.filter(v => v.subEventId === d.id), over = isDay(d.eventDate) && d.eventDate < today();
          if (open.includes(d.id)) return <li key={d.id} className={s.editing}><DayForm d={d} say={say} close={() => toggle(d.id, false)} remove={() => dropDay(d)} save={next => saveDay(d, next)} /></li>;
          return <li key={d.id} className={s.dayRow}>
            {isDay(d.eventDate) ? <p className={s.date}>{showDay(d.eventDate)}</p>
              // Six days to date is six taps, not six forms. A year being typed digit by digit is not a date yet.
              : <DateOf label={fill(say.dateOf, {day: d.title})} save={eventDate => void saveDay(d, {...d, eventDate}).then(bad => bad && setError(bad))} />}
            <div><h3>{d.title}</h3><p>{[d.timeSlot, d.venueName ? [d.venueName, d.venueAddress].filter(Boolean).join(', ') : say.noPlace, d.guestCount === 1 ? say.guests1 : d.guestCount > 1 ? fill(say.guestsN, {n: d.guestCount}) : ''].filter(Boolean).join(', ')}</p>
              {people.length > 0 && <p>{fill(say.onIt, {who: people.map(v => notBooked(v) ? `${roleOf(v)} (${say.toBook})` : v.vendorName).join(', ')})}</p>}
              {d.coordinatorName && <p>{say.coord} {d.coordinatorPhone ? <a href={'tel:' + d.coordinatorPhone.replace(/[^\d+]/g, '')}>{d.coordinatorName}</a> : d.coordinatorName}</p>}</div>
            <p className={d.status === 'planning' && !over ? s.soft : ''}>{d.status === 'completed' ? say.done : over ? say.passed : d.status === 'planning' ? say.planning : say.fixed}</p>
            <button type="button" className="secondary" onClick={() => toggle(d.id, true)}>{say.change}<span className="sr-only">: {d.title}</span></button>
          </li>;
        })}</ul>}
        {open.includes('new-day') ? <DayForm d={{id: '', collectionId: c.id, sortOrder: c.subEvents.length, title: '', eventDate: '', timeSlot: '', venueName: '', venueAddress: '', guestCount: 0, coordinatorName: '', coordinatorPhone: '', status: 'planning', notes: ''}} say={say} close={() => toggle('new-day', false)} save={next => { const id = makeId('sub'); return change(x => putDay(x, {...next, id}), () => { toggle('new-day', false); setNotice({kind: 'saved'}); }); }} />
          : c.subEvents.length < 40 && <button type="button" className={s.line + ' ' + s.add} onClick={() => toggle('new-day', true)}>{say.addDay}</button>}
      </section>

      <section className={s.block} aria-labelledby="people-h">
        <h2 id="people-h">{say.people}</h2>
        {!c.vendors.length && !open.includes('new-person') && <p className={s.lead}>{say.noPeople}</p>}
        {c.vendors.length > 0 && <ul className={s.rows}>{c.vendors.map(v => {
          const none = notBooked(v), m = vendorMoney(v, c.currency), at = days.find(d => d.id === v.subEventId)?.title ?? say.allDays, phone = v.contactPhone || v.whatsappNumber;
          if (open.includes(v.id)) return <li key={v.id} className={s.editing}><PersonForm v={none ? {...v, vendorName: ''} : v} c={c} days={days} say={say} contacts={contacts} close={() => toggle(v.id, false)} remove={() => dropPerson(v)}
            save={next => change(x => putPerson(x, next), () => { toggle(v.id, false); learn(next); setNotice({kind: 'saved'}); })} /></li>;
          return <li key={v.id} className={s.personRow}>
            <div><h3>{none ? roleOf(v) : v.vendorName}</h3><p>{none ? <><span className={s.missing}>{say.whoIsIt}</span> · {at}</> : [say.trades[v.category], at].join(' · ')}</p>{phone && <p><a href={'tel:' + phone.replace(/[^\d+]/g, '')}>{say.call} {phone}<span className="sr-only"> ({v.contactPerson || v.vendorName})</span></a></p>}</div>
            <p className={s.price}>{m.fee > 0 || m.paid > 0 ? m.fee > 0 ? fill(t.paidOf, {in: money(m.paid), total: money(m.fee)}) : `${say.noPrice} · ${fill(say.paid, {cur: money(m.paid)}).replace(/[()]/g, '')}` : none ? '' : say.noPrice}</p>
            <div className={s.acts}>
              {none ? <button type="button" className="secondary" onClick={() => toggle(v.id, true)}>{say.book}<span className="sr-only">: {roleOf(v)}</span></button> : <>
                {v.projectId ? <Link className="secondary" href={'/?project=' + v.projectId}>{payer.openDeal}<span className="sr-only">: {v.vendorName}</span></Link> : <button type="button" className="secondary" onClick={() => getYes(v)}>{payer.getYes}<span className="sr-only">: {v.vendorName}</span></button>}
                <button type="button" className={s.plain} onClick={() => toggle(v.id, true)}>{say.change}<span className="sr-only">: {v.vendorName}</span></button></>}
            </div>
          </li>;
        })}</ul>}
        {open.includes('new-person') ? <PersonForm v={{id: '', collectionId: c.id, subEventId: null, category: 'other', vendorName: '', contactPerson: '', contactPhone: '', contactEmail: '', whatsappNumber: '', agreedFee: 0, advancePaid: 0, paymentDueDate: '', utrReference: '', agreementStatus: 'draft', clauseSummary: '', deliverables: ''}} c={c} days={days} say={say} contacts={contacts} close={() => toggle('new-person', false)}
          save={next => { const one = {...next, id: makeId('vnd')}; return change(x => putPerson(x, one), () => { toggle('new-person', false); learn(one); setNotice({kind: 'saved'}); }); }} />
          : c.vendors.length < 120 && <button type="button" className={(c.vendors.length ? s.line : s.fill) + ' ' + s.add} onClick={() => toggle('new-person', true)}>{say.addPerson}</button>}
      </section>

      <Foot key={c.id} c={c} say={say} another={() => { setMaking(true); setNotice(null); window.scrollTo({top: 0}); }} download={download}
        remove={() => run(() => store.remove(c.id), () => { setChosen(''); setOpen([]); setNotice(null); window.scrollTo({top: 0}); })} />
    </main>
  );
}

/** A day moved and people are paid for it: they do not know yet, and this is the moment to ask them. */
function DayNotice({n, what, say, ask, close}: {n: Extract<Notice, {kind: 'day'}>; what: string; say: Say; ask: (() => void) | null; close: () => void}) {
  const deals = n.people.some(v => v.projectId), text = fill(say.askText, {day: n.day.title, what});
  return <div className={s.next}><div><p><strong>{fill(say.told, {day: n.day.title, what})}</strong> {say.toldBody}</p></div>
    <div className={s.acts}>
      {ask && deals && <button type="button" className={s.fill} onClick={ask}>{say.askThem}</button>}
      {n.people.filter(v => !(ask && v.projectId)).map(v => <a key={v.id} className={s.line} href={waLink(v.whatsappNumber || v.contactPhone, text)} target="_blank" rel="noreferrer">{fill(say.tellWho, {who: v.vendorName})}</a>)}
      <button type="button" className={s.plain} onClick={close}>{say.notNow}</button>
    </div></div>;
}

function Foot({c, say, another, download, remove}: {c: EventCollection; say: Say; another: () => void; download: () => void; remove: () => Promise<string>}) {
  const [sure, setSure] = useState(false), [busy, setBusy] = useState(false), [bad, setBad] = useState(''), first = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (sure) first.current?.focus(); }, [sure]);
  return <section className={s.block}>
    <div className={s.acts}>
      <button type="button" className="secondary" onClick={another}>{say.another}</button>
      {c.subEvents.length > 0 && <button type="button" className="secondary" onClick={download}>{say.download}</button>}
      {!sure && <button type="button" className={s.plain} onClick={() => setSure(true)}>{say.delete}</button>}
    </div>
    {sure && <div className={s.alarm} role="alertdialog" aria-label={say.delete}><p>{fill(say.deleteSure, {name: c.title})}</p>{bad && <p role="alert"><strong>{bad}</strong></p>}<div className={s.acts}>
      <button type="button" className="secondary" ref={first} onClick={() => setSure(false)}>{say.keep}</button>
      <button type="button" className="primary danger" disabled={busy} onClick={async () => { setBusy(true); setBad(await remove()); setBusy(false); }}>{say.deleteYes}</button></div></div>}
  </section>;
}

/** UX-14: where the day is typed last (2027-02-1…), "1" is already a date: it is saved once the typing has stopped, or the box is left. */
function DateOf({label, save}: {label: string; save: (date: string) => void}) {
  const later = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(later.current), []);
  const take = (v: string) => { clearTimeout(later.current); if (v && !badYear(v)) save(v); };
  return <input className={s.date} type="date" aria-label={label} onChange={e => { const v = e.target.value; clearTimeout(later.current); later.current = setTimeout(() => take(v), 900); }} onBlur={e => take(e.target.value)} />;
}

/** One form, saved when the person says so. It keeps what was typed when saving fails, and says why. */
function Form({say, title, close, remove, submit, check, children}: {say: Say; title: string; close: () => void; remove?: () => Promise<string>; submit: () => Promise<string>; /** What is wrong with it, before anything is sent. */ check: () => string; children: ReactNode}) {
  const [busy, setBusy] = useState(false), [bad, setBad] = useState(''), [touched, setTouched] = useState(false), at = useRef<HTMLFormElement>(null), head = useId();
  useEffect(() => { at.current?.querySelector<HTMLElement>('input:not([type=radio]),select,textarea')?.focus({preventScroll: true}); at.current?.scrollIntoView({block: 'nearest'}); }, []);
  const go = async (work: () => Promise<string>) => { setBusy(true); setBad(''); const why = await work(); setBad(why); setBusy(false); };
  return <form ref={at} className={s.planForm} data-touched={touched} noValidate aria-labelledby={head} onChange={() => setTouched(true)} onSubmit={(e: FormEvent) => { e.preventDefault(); if (busy) return; const why = check(); if (why) setBad(why); else void go(submit); }}
    onKeyDown={e => { if (e.key === 'Escape' && !touched) close(); }}>
    <h3 id={head}>{title}</h3>
    {children}
    {bad && <p className={s.problem} role="alert">{bad}</p>}
    <div className={s.acts}><button className={s.fill} disabled={busy}>{busy ? say.saving : say.save}</button><button type="button" className={s.line} onClick={close}>{say.cancel}</button>{remove && <button type="button" className={s.plain} disabled={busy} onClick={() => void go(remove)}>{say.remove}</button>}</div>
  </form>;
}

function NewPlan({say, account, make}: {say: Say; account: string | null; make: (c: EventCollection) => Promise<string>}) {
  const place = usePlace(), [kind, setKind] = useState<CollectionKind | ''>(''), [title, setTitle] = useState(''), [city, setCity] = useState(''), [first, setFirst] = useState(''), [money, setMoney] = useState(''), [busy, setBusy] = useState(false), [bad, setBad] = useState(''), name = useRef<HTMLInputElement>(null);
  const currency = money || place.currency;
  useEffect(() => { if (kind) { name.current?.focus({preventScroll: true}); name.current?.scrollIntoView({block: 'center'}); } }, [kind]);
  return <>
    <div className={s.block}><h1>{say.newPlan}</h1><p className={s.lead}>{say.newPlanBody}</p></div>
    {!kind ? <ul className={s.ways}>{COLLECTION_BLUEPRINTS.map(b => <li key={b.kind}><button type="button" onClick={() => setKind(b.kind)}><strong>{say.kinds[b.kind].name}</strong><span>{say.kinds[b.kind].body}</span></button></li>)}</ul>
      : <form className={s.planForm} noValidate onSubmit={async e => { e.preventDefault(); if (badYear(first)) { setBad(say.badDate); return; } setBusy(true); setBad(await make(newPlan(kind, {title: title.trim() || say.kinds[kind].title, city: city.trim(), startDate: first, currency, rules: placeRules(place.code)}, say))); setBusy(false); }}>
        <div className={s.titleRow}><h2>{say.kinds[kind].name}</h2><button type="button" className={s.plain} onClick={() => setKind('')}>{say.otherKind}</button></div>
        <div className={s.pickers}>
          <label>{say.eventName}<input ref={name} maxLength={160} value={title} placeholder={say.kinds[kind].title} onChange={e => setTitle(e.target.value)} /></label>
          <label>{say.firstDay}<input type="date" value={first} onChange={e => setFirst(e.target.value)} /></label>
          <label>{say.city}<input maxLength={120} value={city} autoComplete="address-level2" onChange={e => setCity(e.target.value)} /></label>
          <Money say={say} value={currency} set={setMoney} />
        </div>
        {bad && <p className={s.problem} role="alert">{bad}</p>}
        <div className={s.acts}><button className={s.fill} disabled={busy}>{busy ? say.saving : say.start}</button></div>
        {!account && <p className={s.lead}>{say.here}</p>}
      </form>}
  </>;
}
const Money = ({say, value, set}: {say: Say; value: string; set: (v: string) => void}) => { const {lang} = useWords(); return <label>{say.money}<select value={value} onChange={e => set(e.target.value)}>{currencyList.map(x => <option key={x.code} value={x.code}>{x.code} · {currencyName(x, lang)}</option>)}</select></label>; };

function PlanForm({c, say, close, save}: {c: EventCollection; say: Say; close: () => void; save: (next: Partial<EventCollection>) => Promise<string>}) {
  const [f, setF] = useState({title: c.title, city: c.city, currency: c.currency, primaryContactName: c.primaryContactName, primaryContactPhone: c.primaryContactPhone}), put = (x: Partial<typeof f>) => setF(o => ({...o, ...x}));
  return <Form say={say} title={say.changeEvent} close={close} check={() => f.title.trim() ? '' : say.needName} submit={() => save({...f, title: f.title.trim(), city: f.city.trim()})}>
    <div className={s.pickers}>
      <label>{say.eventName}<input required maxLength={160} value={f.title} onChange={e => put({title: e.target.value})} /></label>
      <label>{say.city}<input maxLength={120} value={f.city} onChange={e => put({city: e.target.value})} /></label>
      <Money say={say} value={f.currency} set={currency => put({currency})} />
      <label>{say.host}<input maxLength={120} value={f.primaryContactName} autoComplete="name" onChange={e => put({primaryContactName: e.target.value})} /></label>
      <label>{say.hostPhone}<input type="tel" maxLength={40} value={f.primaryContactPhone} autoComplete="tel" onChange={e => put({primaryContactPhone: e.target.value})} /></label>
    </div>
  </Form>;
}

function DayForm({d, say, close, save, remove}: {d: SubEvent; say: Say; close: () => void; save: (next: SubEvent) => Promise<string>; remove?: () => Promise<string>}) {
  const [f, setF] = useState(d), [guests, setGuests] = useState(d.guestCount ? String(d.guestCount) : ''), put = (x: Partial<SubEvent>) => setF(o => ({...o, ...x}));
  const count = typedAmount(guests), states = [['planning', say.planning], [f.status === 'locked' ? 'locked' : 'confirmed', say.fixed], ['completed', say.done]] as const;
  return <Form say={say} title={d.title || say.addDay} close={close} remove={remove} check={() => !f.title.trim() ? say.needName : badYear(f.eventDate) ? say.badDate : count === null ? say.notNumber : ''}
    submit={() => save({...f, title: f.title.trim(), timeSlot: f.timeSlot.trim(), venueName: f.venueName.trim(), guestCount: Math.min(100000, Math.round(count ?? 0))})}>
    <div className={s.pickers}>
      <label>{say.dayName}<input required maxLength={160} value={f.title} placeholder={say.dayNamePh} onChange={e => put({title: e.target.value})} /></label>
      <label>{say.date}<input type="date" value={f.eventDate} onChange={e => put({eventDate: e.target.value})} /></label>
      <label>{say.time}<input maxLength={80} value={f.timeSlot} placeholder={say.timePh} onChange={e => put({timeSlot: e.target.value})} /></label>
      <label>{say.place}<input maxLength={160} value={f.venueName} placeholder={say.placePh} onChange={e => put({venueName: e.target.value})} /></label>
      <label>{say.guests}<input inputMode="numeric" maxLength={12} value={guests} onChange={e => setGuests(e.target.value)} /></label>
      <label>{say.state}<select value={f.status} onChange={e => put({status: e.target.value as SubEvent['status']})}>{states.map(([v, words]) => <option key={v} value={v}>{words}</option>)}</select></label>
      <label>{say.coord}<input maxLength={120} value={f.coordinatorName} onChange={e => put({coordinatorName: e.target.value})} /></label>
      <label>{say.hostPhone}<input type="tel" maxLength={40} value={f.coordinatorPhone} onChange={e => put({coordinatorPhone: e.target.value})} /></label>
    </div>
  </Form>;
}

function PersonForm({v, c, days, say, contacts, close, save, remove}: {v: EventVendor; c: EventCollection; days: SubEvent[]; say: Say; contacts: SavedContact[]; close: () => void; save: (next: EventVendor) => Promise<string>; remove?: () => Promise<string>}) {
  const [f, setF] = useState(v), [fee, setFee] = useState(v.agreedFee ? String(v.agreedFee) : ''), [paid, setPaid] = useState(v.advancePaid ? String(v.advancePaid) : ''), put = (x: Partial<EventVendor>) => setF(o => ({...o, ...x})), list = useId();
  const a = typedAmount(fee), b = typedAmount(paid), over = a && b && b > a ? vendorMoney({agreedFee: a, advancePaid: b}, c.currency).over : 0, cur = currencyMark(c.currency);
  /** Someone used before: their number comes with the name, unless one is already written here. */
  const named = (vendorName: string) => { const known = contacts.find(x => x.name.toLowerCase() === vendorName.trim().toLowerCase()); put({vendorName, ...(known ? {contactPhone: f.contactPhone || known.phone, contactEmail: f.contactEmail || known.email, contactPerson: f.contactPerson || known.contactPerson, ...(f.category === 'other' && known.category in say.trades ? {category: known.category as VendorCategory} : {})} : {})}); };
  return <Form say={say} title={v.vendorName || (v.id ? say.book : say.addPerson)} close={close} remove={remove} check={() => !f.vendorName.trim() ? say.needName : a === null || b === null ? say.notNumber : badYear(f.paymentDueDate) ? say.badDate : ''}
    submit={() => save({...f, vendorName: f.vendorName.trim(), agreedFee: a ?? 0, advancePaid: b ?? 0, /* One number, unless two were already kept. */ whatsappNumber: v.whatsappNumber && v.whatsappNumber !== v.contactPhone ? f.whatsappNumber : f.contactPhone})}>
    {f.projectId && <p>{say.dealRules}</p>}
    <div className={s.pickers}>
      <label>{say.personName}<input required maxLength={160} value={f.vendorName} list={list} autoComplete="off" onChange={e => named(e.target.value)} /></label>
      <datalist id={list}>{contacts.slice(0, 60).map(x => <option key={x.id} value={x.name} />)}</datalist>
      <label>{say.trade}<select value={f.category} onChange={e => put({category: e.target.value as VendorCategory})}>{Object.entries(say.trades).map(([k, words]) => <option key={k} value={k}>{words}</option>)}</select></label>
      <label>{say.phone}<input type="tel" maxLength={40} value={f.contactPhone} onChange={e => put({contactPhone: e.target.value})} /></label>
      <label>{say.forDay}<select value={f.subEventId ?? ''} onChange={e => put({subEventId: e.target.value || null})}><option value="">{say.allDays}</option>{days.map(d => <option key={d.id} value={d.id}>{d.title}</option>)}</select></label>
      <label>{fill(say.price, {cur})}<input inputMode="decimal" maxLength={24} value={fee} onChange={e => setFee(e.target.value)} /></label>
      <label>{fill(say.paid, {cur})}<input inputMode="decimal" maxLength={24} value={paid} onChange={e => setPaid(e.target.value)} /></label>
      <label>{say.payBy}<input type="date" value={f.paymentDueDate} onChange={e => put({paymentDueDate: e.target.value})} /></label>
      {(b ?? 0) > 0 && <label>{say.ref}<input maxLength={80} value={f.utrReference} onChange={e => put({utrReference: e.target.value})} /></label>}
    </div>
    {over > 0 && <p className={s.missing} role="status">{fill(say.overPaid, {amount: formatMoney(over, c.currency)})}</p>}
    <label>{say.willDo}<textarea rows={3} maxLength={2000} value={f.deliverables} placeholder={say.willDoPh} onChange={e => put({deliverables: e.target.value})} /></label>
    <details open={!!(v.contactPerson || v.contactEmail || v.clauseSummary)}><summary>{say.more}</summary>
      <div className={s.pickers}>
        <label>{say.contact}<input maxLength={120} value={f.contactPerson} onChange={e => put({contactPerson: e.target.value})} /></label>
        <label>{say.email}<input type="email" maxLength={160} value={f.contactEmail} onChange={e => put({contactEmail: e.target.value})} /></label>
      </div>
      <label>{say.terms}<textarea rows={2} maxLength={1200} value={f.clauseSummary} onChange={e => put({clauseSummary: e.target.value})} /></label>
    </details>
  </Form>;
}
