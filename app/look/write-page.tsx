'use client';
import Link from 'next/link';
import {useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode} from 'react';
import {flushSync} from 'react-dom';
import {ArrowUpRight, BookUser, Check, Pencil, Plus} from 'lucide-react';
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from '@/components/ui/select';
import {LANGS, LANG_NAMES} from '@/lib/i18n/core';
import {currencyList} from '@/lib/currency';
import {describedBy, errorId} from '@/lib/a11y';
import {amountProblem, clampNumber, scopeFieldCopy, toLineTotal, toPerUnit, withLinePrice, withUnitPrice} from '@/lib/editor';
import {typedAmount} from '@/lib/event-plan';
import {finishesLine} from '@/lib/line-keys';
import {computable, totals} from '@/lib/money';
import {sameContent} from '@/lib/same-content';
import {DEPOSIT_SCHEDULE_CONFLICT, formatMoney, hasDepositScheduleConflict, itemsOf, newId, type Item, type Scope} from '@/lib/scope';
import {asksFor, lineOfField, missing, type Ask, type LineId, type Pick} from '@/lib/write-asks';
import type {WorkKey} from '@/lib/i18n/work';
import ContactDirectoryPicker from '../components/contact-directory-picker';
import {ClientInputsEditor, PriceField, QtyInput} from '../items-editor';
import {SaveBarHeight} from '../save-bar-height';
import {FxEditor, MilestonesEditor, RevisionBankEditor} from '../terms-editor';
import {Paper} from '../ui';
import {usePlace} from '../use-place';
import {useWork} from '../use-work';
import {editorFields, sayCopy} from '../workspace/editor';
import {EMAIL, type Ws} from '../workspace/state';
import s from './look.module.css';
import {localToday} from '@/lib/time';

/** What a line of the agreement is called on its button, and on the button that adds it. */
const NAME: Record<Exclude<LineId, `item:${string}`>, WorkKey> = {
  title: 'Name', client: 'Who it is with', items: 'Work', fee: 'Price', revisions: 'Rounds of changes', payer: 'Who pays', tax: 'Tax', deposit: 'Advance', terms: 'When it is paid',
  milestones: 'Instalments', fx: 'Second currency', bank: 'Hours or a budget for changes', due: 'Date', inputs: 'What you need from them', exclusions: 'What is not included', notes: 'Other terms', language: 'Language of their page',
};
const MAIN = ['deposit', 'milestones', 'tax', 'due', 'exclusions', 'notes'] as const, MORE = ['terms', 'revisions', 'inputs', 'bank', 'fx', 'payer', 'language'] as const;
const ERROR_OF: Partial<Record<LineId, string[]>> = {items: ['deliverables'], tax: ['tax_pct', 'tax_label'], deposit: ['deposit_pct'], terms: ['payment_terms'], bank: ['revision_bank'], inputs: ['client_inputs'], fee: ['fee', 'currency']};
const ids60 = () => Array.from({length: 60}, () => newId());
type Held = {ask: Ask; base: Scope; text: string; ids: string[]};
type Step = {id: string; before: Scope; after: Scope};

/** Money as people write it ("80,000", "1.5 lakh"). What cannot be read as a number stays on the screen and is said, never guessed. */
function AmountInput({value, onValue, invalid, by, id, label}: {value: number; onValue: (v: number) => void; invalid?: boolean; by?: string; id?: string; label?: string}) {
  const [raw, setRaw] = useState(Number.isFinite(value) && value ? String(value) : ''), [seen, setSeen] = useState(value);
  if (!Object.is(value, seen)) { setSeen(value); if (!Object.is(typedAmount(raw) ?? NaN, value)) setRaw(Number.isFinite(value) && value ? String(value) : ''); }
  return <input id={id} aria-label={label} data-scope-field="fee" inputMode="decimal" autoComplete="off" maxLength={40} value={raw} aria-invalid={invalid} aria-describedby={by} onChange={e => { setRaw(e.target.value); const v = typedAmount(e.target.value) ?? NaN; setSeen(v); onValue(v); }} />;
}

/**
 * Writing an agreement on the agreement (NL-53): the client's own sheet, where each line opens on its own, beside one
 * question at a time about what is still open. Saving, the checks and the record are the ones every other form uses.
 */
export function WritePage({w}: {w: Ws}) {
  const {w: L, say, currency, t} = useWork(), place = usePlace();
  const {draft, active, fees, problems, fieldErrs, busy, blockReason, signedIn, loading} = w;
  const [open, setOpen] = useState<LineId | null>(null), [held, setHeld] = useState<Held | null>(null), [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set()), [past, setPast] = useState<Step[]>([]);
  const [needed, setNeeded] = useState(false), [asking, setAsking] = useState(!active), [all, setAll] = useState(false), [more, setMore] = useState(false), [fresh, setFresh] = useState<LineId | null>(null), [contacts, setContacts] = useState(false);
  const root = useRef<HTMLDivElement>(null), card = useRef<HTMLElement>(null);
  const own = scopeFieldCopy(draft), copy = sayCopy(own, say), today = localToday();

  const openAsks = useMemo(() => asksFor(draft, today, say).filter(a => !skipped.has(a.id)), [draft, today, say, skipped]);
  const same = (line: LineId) => line === open || (line === 'items' && !!open?.startsWith('item:'));
  const ask = held?.ask ?? (asking ? openAsks.find(a => !same(a.line)) : undefined), left = openAsks.length, must = missing(draft);
  const text = held?.text ?? '';

  // ---- Moving about: the field that opened has the focus; a closed line gives it back to its button ----------
  const focusIn = (box: () => HTMLElement | null | undefined) => { const el = box(); el?.focus({preventScroll: true}); el?.scrollIntoView({block: 'nearest'}); };
  const focusLine = (id: LineId) => focusIn(() => root.current?.querySelector<HTMLElement>(`[data-line="${id}"] :is(input,textarea,select,button)`));
  const focusCard = () => focusIn(() => card.current?.querySelector<HTMLElement>('[data-first],[aria-invalid=true]') ?? card.current?.querySelector<HTMLElement>('h2'));
  // An empty page is opened to be written on, so the first answer can be typed straight away; a revision starts at what to do.
  useEffect(() => { if (active || (ask?.id === 'title' && !draft.title)) focusCard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** A new line of work that was left empty is not kept. */
  const tidy = () => { if (!open?.startsWith('item:')) return; const items = itemsOf(draft), it = items.find(i => 'item:' + i.id === open); if (it && !it.title.trim() && it.price == null && it.unit_price == null && !it.acceptance.trim()) w.setItems(items.filter(i => i !== it)); };
  const openLine = (id: LineId) => { tidy(); flushSync(() => { setHeld(null); setOpen(id); setAll(false); }); focusLine(id); };
  const close = () => { const was = open; tidy(); flushSync(() => setOpen(null)); if (was) focusIn(() => root.current?.querySelector<HTMLElement>(`[data-line="${was}"]`) ?? root.current?.querySelector<HTMLElement>('[data-add]')); };
  const keys = (e: KeyboardEvent) => {
    if (!finishesLine({key: e.key, taken: e.defaultPrevented, inside: e.currentTarget.contains(e.target as Node), composing: e.nativeEvent.isComposing, input: e.target instanceof HTMLInputElement ? e.target.type : null})) return;
    if (e.key === 'Escape') e.stopPropagation(); else e.preventDefault();
    close();
  };

  // ---- Answers ----------------------------------------------------------------------------------------------
  /** Puts a whole new draft in place through the same doors as the form, so its errors clear and its copy is kept. */
  const put = (next: Scope) => {
    w.setDraft(next);
    if (next.items && next.items !== draft.items) w.setItems(next.items);
    for (const k of ['title', 'client', 'fee', 'due', 'notes', 'exclusions', 'revisions', 'client_inputs'] as const) if (next[k] !== draft[k]) w.field(k, next[k]);
    w.setIsSample(false); w.setNotice('');
  };
  const typed = (value: string) => {
    if (!ask) return;
    const h: Held = {...(held ?? {ask, base: draft, ids: ids60()}), text: value};
    setHeld(h); setNeeded(false);
    if (ask.kind === 'amount') { put({...h.base, fee: typedAmount(value) ?? NaN}); return; }
    if (ask.kind === 'date') { if (value === '' || /^\d{4}-\d{2}-\d{2}$/.test(value)) put({...h.base, due: value}); return; }
    put(value.trim() ? ask.write!(h.base, value, h.ids) : h.base);
  };
  const on = (a: Ask, before: Scope, after: Scope, forget: boolean) => {
    flushSync(() => { setPast(p => [...p, {id: a.id, before, after}]); if (forget) setSkipped(x => new Set(x).add(a.id)); setHeld(null); setNeeded(false); setFresh(sameContent(before, after) ? null : a.line); });
    focusCard();
  };
  const stillOpen = (a: Ask, d: Scope) => asksFor(d, today, say).some(x => x.id === a.id);
  const next = () => {
    if (!ask) return;
    // Their own words count as an answer even when they do not contain a word we would recognise; only nothing usable is sent back.
    const unusable = ask.must || ask.kind === 'amount' || ask.kind === 'date' ? stillOpen(ask, draft) : sameContent(held?.base ?? draft, draft);
    if ((ask.must || text.trim()) && unusable) { setNeeded(true); focusCard(); return; }
    on(ask, held?.base ?? draft, draft, stillOpen(ask, draft));
  };
  const pick = (p: Pick) => {
    if (!ask) return;
    const before = held?.base ?? draft;
    if (p.open) { flushSync(() => { setSkipped(x => new Set(x).add(ask.id)); if (held) put(before); }); openLine(p.open); return; }
    const after = p.apply ? p.apply(before, say) : before;
    put(after); on(ask, before, after, !!p.skip || stillOpen(ask, after));
  };
  const last = past.at(-1), canGoBack = !!last && !held && sameContent(draft, last.after);
  const back = () => { if (!last) return; flushSync(() => { put(last.before); setPast(p => p.slice(0, -1)); setSkipped(x => { const n = new Set(x); n.delete(last.id); return n; }); setOpen(null); }); focusCard(); };

  // ---- Saving: what is needed first; a refusal opens the line it is about ------------------------------------
  const showNeeded = () => { flushSync(() => { tidy(); setHeld(null); setOpen(null); setAsking(true); setNeeded(true); }); focusCard(); };
  const save = () => {
    if (must.length || (openAsks.some(a => a.id === 'fee') && !active)) { showNeeded(); return; }
    void w.save();
  };
  const badItem: LineId = `item:${(itemsOf(draft).find(i => i.title.trim().length < 2) ?? itemsOf(draft)[0])?.id}`;
  const refused = useRef(w.refusals), go = useRef({openLine, showNeeded, must, badItem});
  useEffect(() => { go.current = {openLine, showNeeded, must, badItem}; });
  useEffect(() => {
    // UX-09: each refused save counts, also one with fewer problems than the last; a problem that clears while typing does not.
    if (refused.current === w.refusals) return;
    refused.current = w.refusals;
    const first = Object.keys(fieldErrs)[0];
    if (!first) return;
    const line = lineOfField(first);
    // After the save's own focus call, which looks for the field before this line is open.
    requestAnimationFrame(() => { if (go.current.must.length) go.current.showNeeded(); else if (!line) setAll(true); else go.current.openLine(line === 'items' ? go.current.badItem : line); });
  }, [fieldErrs, w.refusals]);
  useEffect(() => { if (!fresh) return; const x = setTimeout(() => setFresh(null), 1600); return () => clearTimeout(x); }, [fresh]);

  const toggle = <button type="button" className="help-link" aria-pressed={all} onClick={() => { tidy(); setOpen(null); setHeld(null); setAll(a => !a); }}>{all ? L('Back to the page') : L('Show all details')}</button>;
  if (all) return (
    <div className={active ? undefined : s.write} ref={root}>
      <div className={s.forms}><div>{toggle}</div><div className={s.whole}>{editorFields(w)}</div></div>
      {!active && <aside className={s.live}><Paper scope={computable(w.preview)} version={1} status="draft" t={t} /></aside>}
    </div>
  );

  // ---- The fields of one line --------------------------------------------------------------------------------
  const optional = w.optional, conflict = hasDepositScheduleConflict(draft), feeProblem = problems.fee || amountProblem(draft.fee, draft.currency, 'The fee');
  const refusedFor = (id: LineId) => (ERROR_OF[id] ?? [id]).map(k => fieldErrs[k]).find(Boolean);
  const err = (id: LineId) => { const x = refusedFor(id); return x ? <span id={errorId('line-' + id)} className="error-text">{say(x === 'Invalid input' ? 'Check this line.' : x)}</span> : null; };
  const bad = (id: LineId) => ({'aria-invalid': !!refusedFor(id), 'aria-describedby': describedBy(refusedFor(id) && errorId('line-' + id))});
  const area = (id: 'exclusions' | 'notes', label: string, placeholder: string) => <label>{label}<textarea data-scope-field={id} maxLength={3000} rows={4} placeholder={placeholder} value={draft[id]} {...bad(id)} onChange={e => w.field(id, e.target.value)} /></label>;
  const drop: Partial<Record<LineId, () => void>> = {
    revisions: () => w.field('revisions', 0), tax: () => { optional('tax_pct', undefined); optional('tax_label', undefined); }, deposit: () => optional('deposit_pct', undefined), terms: () => optional('payment_terms', undefined), milestones: () => optional('milestones', undefined),
    fx: () => optional('fx', undefined), bank: () => optional('revision_bank', undefined), due: () => w.field('due', ''), inputs: () => w.field('client_inputs', []), exclusions: () => w.field('exclusions', ''), notes: () => w.field('notes', ''),
  };
  const there: Record<Exclude<LineId, `item:${string}`>, boolean> = {
    title: true, client: true, items: true, fee: true, revisions: draft.revisions > 0, payer: draft.payer === 'sender', tax: !!draft.tax_pct, deposit: !!draft.deposit_pct, terms: !!draft.payment_terms, milestones: !!draft.milestones?.length,
    fx: !!draft.fx, bank: !!draft.revision_bank, due: !!draft.due, inputs: !!draft.client_inputs?.length, exclusions: !!draft.exclusions.trim(), notes: !!draft.notes.trim(), language: !!draft.language,
  };
  const emailBad = !!w.clientEmail.trim() && !EMAIL.test(w.clientEmail.trim()), emailShown = emailBad && (w.emailTouched || w.clientEmail.includes('@'));
  const emailField = <label>{copy.email} <span className="quiet">· {L('optional')}</span><input type="email" maxLength={254} autoComplete="off" placeholder={copy.emailPlaceholder} value={w.clientEmail} aria-invalid={emailShown} aria-describedby={describedBy(emailShown ? errorId('write-email') : 'write-email-hint')} onBlur={() => w.setEmailTouched(true)} onChange={e => { w.setClientEmail(e.target.value); w.setSendFallback(null); }} />{emailShown ? <span id={errorId('write-email')} className="error-text">{L('Enter a full address like name@example.com, or leave it empty.')}</span> : <span id="write-email-hint" className="field-hint">{copy.emailHint}</span>}</label>;
  const contactsLink = <button type="button" className="link-button" onClick={() => setContacts(true)}><BookUser size={14} aria-hidden="true" /> {L('Pick from your contacts')}</button>;
  const currencyField = <div className="field-stack"><label htmlFor="write-currency">{L('Currency')}</label><Select value={draft.currency} onValueChange={v => w.field('currency', v as Scope['currency'])}><SelectTrigger id="write-currency" className="w-full"><SelectValue /></SelectTrigger><SelectContent>{currencyList.map(x => <SelectItem key={x.code} value={x.code}>{x.code} · {currency(x)}</SelectItem>)}</SelectContent></Select></div>;

  const fields = (id: LineId): ReactNode => {
    if (id.startsWith('item:')) { const it = itemsOf(draft).find(i => 'item:' + i.id === id); return it ? <ItemFields item={it} currency={draft.currency} hints={copy} bad={!!fieldErrs.deliverables && it.title.trim().length < 2} onChange={n => w.setItems(itemsOf(draft).map(i => i.id === it.id ? n : i))} /> : null; }
    switch (id) {
      case 'title': return <label>{copy.title}<input data-scope-field="title" maxLength={160} value={draft.title} {...bad(id)} onChange={e => w.field('title', e.target.value)} /></label>;
      case 'client': return <><label>{copy.counterparty}<input data-scope-field="client" maxLength={120} value={draft.client} {...bad(id)} onChange={e => w.field('client', e.target.value)} /></label>{contactsLink}{emailField}</>;
      case 'fee': return <><div className="two-col"><label>{copy.fee}<AmountInput value={draft.fee} onValue={v => w.field('fee', v)} invalid={!!feeProblem || !!fieldErrs.fee} by={describedBy(!!(feeProblem || fieldErrs.fee) && errorId('line-fee'))} /></label>{currencyField}</div>
        {(feeProblem || fieldErrs.fee) && <span id={errorId('line-fee')} className="error-text">{Number.isNaN(draft.fee) ? L('Write it as a number, like 25000.') : say(feeProblem || fieldErrs.fee)}</span>}
        {!feeProblem && fees.message && <p className="fine" role="status">{say(fees.message)}{fees.status !== 'partial' && <> <button type="button" className="help-link" onClick={() => w.field('fee', fees.item_total)}>{L('Use itemised total')}</button></>}</p>}</>;
      case 'revisions': return <label>{L('Rounds of changes included in the price')}<input data-scope-field="revisions" type="number" min={0} max={50} inputMode="numeric" value={Number.isNaN(draft.revisions) ? '' : draft.revisions} {...bad(id)} onChange={e => w.field('revisions', clampNumber(Math.round(e.target.valueAsNumber), 0, 50))} /></label>;
      case 'payer': return <label>{L('Who pays')}<select data-scope-field="payer" value={draft.payer ?? ''} onChange={e => optional('payer', e.target.value === 'sender' ? 'sender' : undefined)}><option value="">{L('They pay me (I do the work)')}</option><option value="sender">{L('I pay them (I am hiring, renting or buying)')}</option></select></label>;
      case 'tax': return <div className="two-col"><label>{L('Tax rate (%)')}<input type="number" min={0} max={100} step="0.01" inputMode="decimal" value={draft.tax_pct ?? ''} {...bad(id)} onChange={e => { optional('tax_pct', e.target.value === '' ? undefined : clampNumber(e.target.valueAsNumber, 0, 100)); if (!draft.tax_label) optional('tax_label', place.tax); }} /></label><label>{L('Tax name')}<input data-scope-field="tax_label" maxLength={24} placeholder={place.tax} value={draft.tax_label ?? ''} onChange={e => optional('tax_label', e.target.value)} /></label></div>;
      case 'deposit': return <><label>{L('How much of it is paid before the start (%)')}<input type="number" min={0} max={100} inputMode="numeric" value={draft.deposit_pct ?? ''} {...bad(id)} aria-invalid={conflict || !!refusedFor(id)} onChange={e => optional('deposit_pct', e.target.value === '' ? undefined : clampNumber(e.target.valueAsNumber, 0, 100))} /></label>
        <div className={s.acts}>{[25, 30, 50].map(n => <button key={n} type="button" className={s.chip} aria-pressed={draft.deposit_pct === n} onClick={() => optional('deposit_pct', n)}>{n}%{draft.fee > 0 && Number.isFinite(draft.fee) && ` · ${formatMoney(totals({...computable(w.preview), deposit_pct: n}).deposit, draft.currency)}`}</button>)}</div>{conflict && clash}</>;
      case 'terms': return <label>{L('When it is paid')}<textarea data-scope-field="payment_terms" maxLength={500} rows={2} placeholder={L('e.g. Balance in 15 days')} value={draft.payment_terms ?? ''} {...bad(id)} onChange={e => optional('payment_terms', e.target.value)} /></label>;
      case 'milestones': return <><MilestonesEditor scope={draft} onChange={m => optional('milestones', m)} />{conflict && clash}</>;
      case 'fx': return <FxEditor scope={draft} onChange={x => optional('fx', x)} />;
      case 'bank': return <RevisionBankEditor scope={draft} onChange={b => optional('revision_bank', b)} />;
      case 'due': return <label>{copy.due}<input data-scope-field="due" type="date" value={draft.due} {...bad(id)} onChange={e => { const v = e.target.value; if (v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v)) w.field('due', v); }} /></label>;
      case 'inputs': return <ClientInputsEditor inputs={draft.client_inputs ?? []} onChange={x => w.field('client_inputs', x)} copy={own} />;
      case 'exclusions': return area('exclusions', L('What is not included'), copy.exclusionsPlaceholder);
      case 'notes': return area('notes', copy.notes, copy.notesPlaceholder);
      case 'language': return <label>{L('Language of your client’s page')}<select className="lang-names" data-scope-field="language" value={draft.language ?? ''} onChange={e => w.field('language', (e.target.value || undefined) as Scope['language'])}><option value="">{L('Your client’s browser decides')}</option>{LANGS.map(l => <option key={l} value={l} lang={l}>{LANG_NAMES[l]}</option>)}</select><span className="field-hint">{L('Buttons, labels and emails. Your own words stay as you write them.')}</span></label>;
    }
    return null;
  };
  const clash = <div className="muted-box warn-box" role="alert"><p>{say(DEPOSIT_SCHEDULE_CONFLICT)}</p><div className="actions gap-top"><button type="button" className="secondary" onClick={() => optional('deposit_pct', undefined)}>{L('Clear deposit')}</button></div></div>;
  const nameOf = (id: LineId) => id.startsWith('item:') ? itemsOf(draft).find(i => 'item:' + i.id === id)?.title || L('Work') : L(NAME[id as keyof typeof NAME]);
  const editing = (id: LineId) => {
    const item = id.startsWith('item:'), off = item ? () => { w.setItems(itemsOf(draft).filter(i => 'item:' + i.id !== id)); setOpen(null); } : drop[id] && (there[id as keyof typeof there] ? () => { drop[id]!(); setOpen(null); } : null);
    return <div key={`edit-${id}`} className={s.edit} data-line={id} role="group" aria-label={nameOf(id)} onKeyDown={keys}>{fields(id)}{id !== 'fee' && err(id)}<div className={s.acts}><button type="button" className="secondary" onClick={close}>{L('Done')}</button>{off && <button type="button" className={s.plain} onClick={() => { off(); focusIn(() => root.current?.querySelector<HTMLElement>('[data-add]')); }}>{L('Take this line out')}</button>}</div></div>;
  };
  const addWork = () => { const it: Item = {id: newId(), title: '', qty: 1, unit: '', price: null, acceptance: ''}; flushSync(() => w.setItems([...itemsOf(draft), it])); openLine(`item:${it.id}`); };
  const line = (id: LineId, shown: ReactNode) => {
    if (id === 'items') return <>{fieldErrs.deliverables && <p className="error-text">{say(fieldErrs.deliverables)}</p>}<button type="button" className={s.addWork} data-add onClick={addWork}><Plus size={16} aria-hidden="true" />{must.includes('items') ? L('Add the work') : L('Add another line of work')}</button></>;
    if (open === id) return editing(id);
    if (!shown) return null;
    const gap = (id === 'title' || id === 'client') && must.includes(id);
    return <div key={`line-${id}`} className={s.tap} data-gap={gap || undefined} data-fresh={fresh === id || undefined} data-bad={!!refusedFor(id) || undefined}>{id === 'payer' ? <p className="fine section-gap">{L('You are the one paying. Their page says they are not being asked for money.')}</p> : shown}<button type="button" data-line={id} aria-label={L('Change: {what}', {what: nameOf(id)})} onClick={() => openLine(id)}><Pencil size={16} aria-hidden="true" /></button></div>;
  };

  // ---- One question ------------------------------------------------------------------------------------------
  const unread = ask?.kind === 'amount' && !!text.trim() && typedAmount(text) === null, needText = unread ? L('Write it as a number, like 25000.') : ask?.id === 'title' ? L('Write at least 3 letters.') : ask?.id === 'client' ? L('Write at least 2 letters.') : ask?.id === 'fee' ? L('Write the price, or say that no money changes hands.') : L('Write something first.');
  // The keyboard comes up by itself only where an answer has to be typed; elsewhere it would cover the choices.
  const says = {'data-first': ask?.must || ask?.kind === 'amount' || undefined, 'aria-labelledby': 'ask-h', 'aria-describedby': describedBy(!!ask?.why && 'ask-why', (needed || unread) && 'ask-need'), 'aria-invalid': needed || unread};
  const enter = (e: KeyboardEvent) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && !(e.target instanceof HTMLTextAreaElement && !e.metaKey && !e.ctrlKey)) { e.preventDefault(); next(); } };
  const choicesFirst = ask?.kind === 'text' && ask.picks.some(p => !p.skip);
  const choices = !!ask?.picks.length && !text.trim() && <div className={s.picks}>{ask.picks.map(p => <button key={p.label} type="button" className={s.chip} onClick={() => pick(p)}>{say(p.label)}</button>)}</div>;
  const question = ask ? (
    <section className={s.ask} ref={card} aria-labelledby="ask-h" key={ask.id}>
      <p className={s.count}>{ask.must ? must.length === 1 ? L('One thing is needed') : must.length ? L('{n} things are needed', {n: must.length}) : L('That is all that is needed') : left === 1 ? L('Last question') : L('{n} questions left', {n: left})}</p>
      <h2 id="ask-h" tabIndex={-1}>{say(ask.ask)}</h2>
      {ask.why && <p id="ask-why">{say(ask.why)}</p>}
      {ask.adds && <blockquote>{say(ask.adds)}</blockquote>}
      {choicesFirst && choices}
      {ask.kind !== 'pick' && <div className={s.reply}>
        {ask.kind === 'text' && (ask.must ? <input value={text} maxLength={160} placeholder={ask.hint && say(ask.hint)} autoComplete="off" {...says} onChange={e => typed(e.target.value)} onKeyDown={enter} /> : <textarea rows={2} maxLength={500} placeholder={choicesFirst ? L('Or in your own words') : L('In your own words')} value={text} {...says} onChange={e => typed(e.target.value)} onKeyDown={enter} />)}
        {ask.kind === 'lines' && <textarea rows={3} maxLength={3000} placeholder={ask.hint && say(ask.hint)} value={text} {...says} onChange={e => typed(e.target.value)} onKeyDown={enter} />}
        {ask.kind === 'amount' && <div className={s.money}><input inputMode="decimal" autoComplete="off" maxLength={40} value={text} {...says} onChange={e => typed(e.target.value)} onKeyDown={enter} /><Select value={draft.currency} onValueChange={v => { if (held) setHeld({...held, base: {...held.base, currency: v as Scope['currency']}}); w.field('currency', v as Scope['currency']); }}><SelectTrigger aria-label={L('Currency')} className="w-full"><SelectValue>{draft.currency}</SelectValue></SelectTrigger><SelectContent>{currencyList.map(x => <SelectItem key={x.code} value={x.code}>{x.code} · {currency(x)}</SelectItem>)}</SelectContent></Select></div>}
        {ask.kind === 'date' && <input type="date" value={text} {...says} onChange={e => typed(e.target.value)} onKeyDown={enter} />}
        {(needed || unread) && <p id="ask-need" className={s.need} role="alert">{needText}</p>}
        {ask.id === 'client' && <>{contactsLink}{text.trim().length > 1 && emailField}</>}
      </div>}
      {!choicesFirst && choices}
      {(ask.kind !== 'pick' || canGoBack) && <div className={s.acts}>
        {ask.kind !== 'pick' && (ask.must || text.trim() || !ask.picks.some(p => p.skip)) && <button type="button" className={ask.must || text.trim() ? s.fill : s.line} onClick={next}>{ask.must || text.trim() ? L('Next') : L('Skip')}</button>}
        {canGoBack && <button type="button" className={s.plain} onClick={back}>{L('Back to the question before')}</button>}
      </div>}
    </section>
  ) : (
    <section className={s.ask} data-done={asking && !left || undefined} ref={card} aria-labelledby="ask-h">
      <h2 id="ask-h" tabIndex={-1}>{!asking ? L('Tap a line to change it') : left ? L('Finish the line you opened') : L('That is everything')}</h2>
      <p>{!asking ? L('They get a new link and say yes again. Until then the version you have still stands.') : left ? L('The next question comes after it.') : L('Read the page once, as if you were them. Tap any line to change it.')}</p>
      {(canGoBack || (!asking && left > 0)) && <div className={s.acts}>{!asking && left > 0 && <button type="button" className={s.line} onClick={() => { flushSync(() => setAsking(true)); focusCard(); }}>{left === 1 ? L('See the one open question') : L('See the {n} open questions', {n: left})}</button>}{canGoBack && <button type="button" className={s.plain} onClick={back}>{L('Back to the question before')}</button>}</div>}
    </section>
  );

  const chips = (list: readonly (typeof MAIN[number] | typeof MORE[number])[]) => list.filter(id => !there[id] && open !== id).map(id => <button key={id} type="button" className={s.chip} onClick={() => openLine(id)}><Plus size={16} aria-hidden="true" />{L(NAME[id])}</button>);
  const needsAccount = !signedIn && !loading && !active, names: Record<'title' | 'client' | 'items', string> = {title: L('a name'), client: L('who it is with'), items: L('what the work is')};
  const note = must.length ? L('Still missing: {list}.', {list: must.map(m => names[m]).join(', ')}) : left ? left === 1 ? L('One question is open. You can save without answering it.') : L('{n} questions are open. You can save without answering them.', {n: left}) : L('Nothing is missing.');
  return (
    <div className={s.onPage} ref={root}>
      <div className={s.askSide}>{question}</div>
      <div className={s.sheetSide}>
        <Paper scope={computable(w.preview)} version={active ? active.version + (w.changed ? 1 : 0) : 1} status={active && !w.changed ? active.status : 'draft'} t={t} line={line} />
        {open === 'language' && <div className={s.under}>{editing('language')}</div>}
        <div className={s.extras} role="group" aria-label={L('Add a line')}><h2>{L('Add a line')}</h2><div className={s.picks}>{chips(MAIN)}{more ? chips(MORE) : <button type="button" className={s.chip} aria-expanded={false} onClick={() => setMore(true)}>{L('More')}</button>}</div></div>
        <p>{toggle}</p>
        {w.supersede && <div className="muted-box warn-box" role="alert"><p><strong>{L('This replaces an approved agreement.')}</strong> {L('Version {v} has {n} on its record (approved change orders, revision rounds or delays). Once your client approves the new version, it becomes the agreement and those no longer apply.', {v: w.supersede.version ?? active?.version ?? '', n: w.supersede.count})}</p>{w.supersede.months && <p data-testid="retainer-ends">{L('It ends the monthly retainer: the new price covers everything, including the months already started, and what was paid counts toward it. If months are still unpaid, add them to the new price, or start a new project instead.')}</p>}<div className="actions gap-top"><button type="button" className="secondary" disabled={busy} onClick={w.startFromAgreement}>{L('Start from the current agreement')}</button><button type="button" className="primary" disabled={busy} onClick={() => w.save(true)}>{L('Save and replace the agreement')}</button><button type="button" className="secondary" disabled={busy} onClick={() => w.setSupersede(null)}>{L('Cancel')}</button></div></div>}
        <div className={s.saveBar} data-wait={must.length > 0 || undefined}><SaveBarHeight />
          {needsAccount ? <Link className="primary" href="/auth/sign-up?return_to=%2F%3Fdraft%3D1">{L('Create a free account to get the link')}<ArrowUpRight size={17} aria-hidden="true" /></Link>
            : <button type="button" className="primary" onClick={save} disabled={busy || !!blockReason} aria-describedby="write-note" aria-keyshortcuts="Control+S Meta+S">{busy ? L('Saving…') : active ? L('Save new version') : L('Save and make the link')}<ArrowUpRight size={17} aria-hidden="true" /></button>}
          <p id="write-note" data-quiet={!needsAccount && !blockReason && !must.length || undefined}>{needsAccount ? <>{L('Your draft comes with you. Have an account?')} <Link className="help-link" href="/auth/sign-in?return_to=%2F%3Fdraft%3D1">{L('Sign in')}</Link></> : blockReason ? say(blockReason) : <>{!must.length && !left && <Check size={16} aria-hidden="true" />}{note}</>}</p>
          {signedIn && !active && w.draftSync === 'error' && <p role="status">{L('Could not reach your account. The draft is still on this page; retrying.')}</p>}
        </div>
      </div>
      <ContactDirectoryPicker open={contacts} onOpenChange={setContacts} onSelect={c => {
        if (held?.ask.id === 'client' || (!open && ask?.id === 'client')) typed(c.name); else w.field('client', c.name);
        if (c.email) w.setClientEmail(c.email);
      }} />
    </div>
  );
}

/** One thing in the work: what, how many, for how much, and when it counts as done. */
function ItemFields({item, currency, hints, bad, onChange}: {item: Item; currency: string; hints: ReturnType<typeof sayCopy>; bad: boolean; onChange: (i: Item) => void}) {
  const {w: L} = useWork(), [each, setEach] = useState(item.unit_price != null), set = (p: Partial<Item>) => onChange({...item, ...p});
  return <>
    <label>{L('What')}<input data-item-title={item.id} maxLength={200} placeholder={hints.deliverablePlaceholder} value={item.title} aria-invalid={bad} onChange={e => set({title: e.target.value})} /></label>
    <div className="item-meta">
      <label className="item-meta-field"><span className="item-meta-label">{L('Qty')}</span><QtyInput value={item.qty} onChange={qty => set({qty})} /></label>
      <label className="item-meta-field"><span className="item-meta-label">{L('Unit')}</span><input maxLength={40} placeholder={hints.unitPlaceholder} value={item.unit} onChange={e => set({unit: e.target.value})} /></label>
      <PriceField item={item} name={item.title || L('untitled item')} currency={currency} perUnit={each}
        onLine={v => onChange(withLinePrice(item, v))} onUnit={v => onChange(withUnitPrice(item, v))}
        onMode={to => { const next = to ? toPerUnit(item, currency) : toLineTotal(item, currency); if (!next) return; setEach(to); onChange(next); }} />
    </div>
    <label>{L('Done when')} <span className="quiet">· {L('optional')}</span><input data-item-accept={item.id} maxLength={1000} placeholder={hints.acceptancePlaceholder} value={item.acceptance} onChange={e => set({acceptance: e.target.value})} /></label>
  </>;
}
