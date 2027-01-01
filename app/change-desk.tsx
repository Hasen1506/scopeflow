'use client';
import {useEffect, useId, useMemo, useState} from 'react';
import {Copy, Send, Sparkles} from 'lucide-react';
import {checkRequest, shortTitle, type CheckResult} from '@/lib/check';
import {addDays, coTotals, type Agreement, type ChangeOrder, type RequestView} from '@/lib/ledger';
import {exponentOf, fromMinor} from '@/lib/minor';
import {newId, formatMoney, type Scope} from '@/lib/scope';
import {scriptOf, type WorkKey} from '@/lib/i18n/work';
import type {RadarResult} from '@/lib/radar';
import {providerName} from '@/lib/llm-names';
import {api, post} from './ui';
import {useWork} from './use-work';
import type {AiStatus} from './scope-check';
import {localDay} from '@/lib/time';

export type Seed = Partial<ChangeOrder>;
type Shared = {
  projectId: string; scope: Scope; agreement: Agreement; who: string; busy: boolean; ai: AiStatus | null;
  /** Why no change can be proposed right now (a newer version is waiting), or null. */
  wait: string | null;
  onPropose: (co: Seed) => Promise<boolean>;
  onAnswer: (seq: number, answer: 'included' | 'declined', note: string) => Promise<boolean>;
  onMore: (seed: Seed) => void;
  onLogRound: (note: string) => void;
};

const SAYS: Record<CheckResult['verdict'], {text: WorkKey; tone: string}> = {
  out_of_scope: {text: 'Not in the agreement', tone: 'changes_requested'},
  in_scope: {text: 'Already in the agreement', tone: 'approved'},
  revision: {text: 'A round of changes', tone: 'pending'},
  ambiguous: {text: 'Not clear from the agreement', tone: 'pending'},
};

/**
 * "Can you also just…": the one place a request is dealt with. What the client asked for on their link
 * waits here; anything they said elsewhere is pasted in. Each is checked against the agreement on this
 * device, then priced (one tap for the client), or answered as included or not agreed.
 */
export function ChangeDesk({requests, ...shared}: Shared & {requests: RequestView[]}) {
  const [text, setText] = useState(''), {w, day} = useWork();
  const open = requests.filter(q => q.state === 'open'), hint = useId();
  return (
    <div className="change-desk">
      {open.map(q => (
        <article key={q.seq} className="ask-card" id={'request-' + q.seq} data-testid={'request-' + q.seq} aria-label={w('{who} asked for something more', {who: q.name})}>
          <p className="fine flush">{w('{who} asked on {date}', {who: q.name, date: day(localDay(q.created))})}</p>
          <blockquote>{q.text}</blockquote>
          <PriceIt {...shared} text={q.text} request={q} />
        </article>
      ))}
      <div className={'ask-card is-new' + (text.trim() ? ' has-text' : '')}>
        <label>{open.length ? w('Did they ask for anything else?') : w('What did they ask for?')}
          <textarea rows={2} maxLength={2000} value={text} placeholder={w('Can you also just…')} aria-describedby={hint} onChange={e => setText(e.target.value)} /></label>
        {text.trim().length < 6
          ? <p className="fine flush" id={hint}>{w('Paste the message. You see at once whether the agreement covers it, and can send a price for {who} to approve.', {who: shared.who})}</p>
          : <PriceIt {...shared} text={text} request={null} onDone={() => setText('')} />}
      </div>
    </div>
  );
}

function PriceIt({text, request, onDone, projectId, scope, agreement, who, busy, ai, wait, onPropose, onAnswer, onMore, onLogRound}: Shared & {text: string; request: RequestView | null; onDone?: () => void}) {
  // What is said back to them, and kept as the reason, is in the language they wrote in.
  const theirs = scriptOf(text), {w, say, rich, day} = useWork(theirs);
  const quick = useMemo(() => checkRequest(text, scope, agreement), [text, scope, agreement]);
  const [read, setRead] = useState<{text: string; result: RadarResult} | null>(null);
  const [reading, setReading] = useState(false);
  const [typedTitle, setTypedTitle] = useState<string | null>(null);
  const [fee, setFee] = useState('');
  const [days, setDays] = useState('');
  const [error, setError] = useState('');
  const [anyway, setAnyway] = useState(false);
  const [no, setNo] = useState<string | null>(null);
  const [copied, setCopied] = useState('');
  const id = useId(), [itemId] = useState(newId); // one id per card, so a retried send is recognised as the same change
  const result: CheckResult = read?.text === text ? read.result : quick;
  const says = SAYS[result.verdict], cur = agreement.currency, decimals = exponentOf(cur);
  // The owner's own price for something like this (rate card, or an earlier scope), offered and never filled in for them.
  const looksNew = quick.verdict === 'out_of_scope';
  const [usual, setUsual] = useState<{text: string; amount: number; matched: string; source: string} | null>(null);
  useEffect(() => {
    if (!looksNew) return;
    let live = true;
    const timer = setTimeout(() => {
      api(`/api/scopes/${projectId}/radar`, post({message: text.trim(), quality: 'words'}))
        .then(r => { const p = r.suggested?.prices[0], amount = r.suggested?.change_order.fee_delta; if (live && p && amount > 0) setUsual({text, amount, matched: p.matched, source: p.source}); })
        .catch(() => undefined);
    }, 700);
    return () => { live = false; clearTimeout(timer); };
  }, [looksNew, projectId, text]);
  const roundsLeft = result.verdict === 'revision' && result.rounds_left > 0;
  const priced = anyway || !(result.verdict === 'in_scope' || roundsLeft);

  const suggested = result.change_order?.title || shortTitle(text);
  const title = typedTitle ?? suggested;
  const amount = fee.trim() === '' ? null : Number(fee), shift = Math.round(Number(days) || 0);
  // A drafted change keeps its quantity; the price and the name typed here are what the client reads.
  const draft = (): Seed => {
    const from = result.change_order, items = from ? from.add_items ?? [] : [{id: itemId, title, qty: 1, unit: '', price: null, acceptance: ''}];
    return {title: title.trim(), reason: say(from?.reason ?? '', theirs), request_quote: text.trim().slice(0, 2000), remove_item_ids: [],
      add_items: items.map((i, n) => ({...i, ...(typedTitle !== null && n === 0 && items.length === 1 ? {title: title.trim()} : {}), price: items.length === 1 && amount !== null && amount >= 0 ? amount : i.price})),
      fee_delta: amount ?? 0, days_delta: shift, revisions_delta: from?.revisions_delta ?? 0, ...(request ? {request_seq: request.seq} : {})};
  };
  const total = amount === null || !Number.isFinite(amount) ? null : coTotals({...draft(), fee_delta: amount} as ChangeOrder, scope);

  async function send() {
    setError('');
    if (title.trim().length < 3) return setError(w('Name what this adds.'));
    if (amount === null || !Number.isFinite(amount)) { document.getElementById(id + '-fee')?.focus(); return setError(w('Enter the price. Type 0 if it is free but should be on the record.')); }
    if (await onPropose(draft())) onDone?.();
  }
  async function askAi() {
    setReading(true); setError('');
    try { const r = await api(`/api/scopes/${projectId}/radar`, post({message: text.trim(), quality: 'fast'})); setRead({text, result: r.result}); }
    catch (e) { setError((e as Error).message); } finally { setReading(false); }
  }
  const reply = say(result.reply, theirs);
  const copyReply = async () => { try { await navigator.clipboard.writeText(reply); setCopied(w('Copied')); } catch { setCopied(w('Copy failed. Select the text instead.')); } setTimeout(() => setCopied(''), 2500); };

  return (
    <div className="price-it">
      <p className="ask-verdict" role="status"><span className={'tag status-' + says.tone}>{w(says.text)}</span> <span>{say(result.reasons[0])}</span></p>
      {result.verdict !== 'out_of_scope' && <p className="ask-reply">“{reply}” <button type="button" className="link-button" onClick={() => void copyReply()}><Copy size={13} aria-hidden="true" /> {copied || w('Copy reply')}</button></p>}
      {priced && <>
        <div className="ask-fields">
          <label className="ask-title">{w('What it adds')}<input maxLength={160} value={title} onChange={e => setTypedTitle(e.target.value)} /></label>
          <label>{w('Price ({cur})', {cur})}<input id={id + '-fee'} type="number" inputMode="decimal" min={0} step={decimals ? (1 / 10 ** decimals).toFixed(decimals) : '1'} value={fee} onChange={e => { setFee(e.target.value); setError(''); }} aria-describedby={id + '-sees'} /></label>
          {agreement.due && <label>{w('Extra days')}<input type="number" inputMode="numeric" step="1" value={days} placeholder="0" onChange={e => setDays(e.target.value)} /></label>}
        </div>
        {usual?.text === text && fee.trim() === '' && <p className="fine flush"><button type="button" className="link-button" onClick={() => setFee(String(usual.amount))}>{w('Use {amount}', {amount: formatMoney(usual.amount, cur)})}</button> · {usual.source === 'price_history' ? w('your price for “{item}”', {item: usual.matched}) : w('from your rate card, “{item}”', {item: usual.matched})}</p>}
        <p className="fine ask-sees" id={id + '-sees'}>{total
          ? <>{rich(scope.tax_pct && amount ? '{who} sees {amount} with {tax}.' : '{who} sees {amount}.', {who, tax: scope.tax_label || w('tax'), amount: <strong dir={amount ? 'ltr' : undefined}>{amount ? `+${formatMoney(fromMinor(total.total_incl_tax_minor, cur), cur)}` : w('no charge')}</strong>})}{' '}
            {shift && agreement.due ? w('The fee goes from {a} to {b}, delivery from {d} to {e}.', {a: formatMoney(agreement.fee, cur), b: formatMoney(agreement.fee + (amount ?? 0), cur), d: day(agreement.due), e: day(addDays(agreement.due, shift))}) : w('The fee goes from {a} to {b}.', {a: formatMoney(agreement.fee, cur), b: formatMoney(agreement.fee + (amount ?? 0), cur)})}</>
          : w('Nothing changes until {who} says yes on their link.', {who})}</p>
      </>}
      {wait && <p className="muted-box" role="note">{say(wait)}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {no !== null && request && <div className="ask-no">
        <label>{w('Why not? {who} reads this', {who})}<input maxLength={1000} value={no} onChange={e => setNo(e.target.value)} placeholder={w('e.g. There is no room for it before the launch')} /></label>
        <div className="actions"><button type="button" className="primary" disabled={busy} onClick={() => void onAnswer(request.seq, 'declined', no.trim())}>{w('Answer no')}</button><button type="button" className="secondary" onClick={() => setNo(null)}>{w('Cancel')}</button></div>
      </div>}
      {no === null && <div className="actions">
        {priced && <button type="button" className="primary" disabled={busy || !!wait} onClick={() => void send()}><Send size={15} />{busy ? w('Sending…') : w('Send the price to {who}', {who})}</button>}
        {roundsLeft && <button type="button" className="primary" disabled={busy} onClick={() => onLogRound(text.trim().slice(0, 300))}>{w('Count it as round {n} of {m}', {n: agreement.revisions_used + 1, m: agreement.revisions_allowed})}</button>}
        {request && <button type="button" className={result.verdict === 'in_scope' && !anyway ? 'primary' : 'secondary'} disabled={busy} onClick={() => void onAnswer(request.seq, 'included', '')}>{w('It’s included')}</button>}
        {!priced && <button type="button" className="secondary" onClick={() => setAnyway(true)}>{w('Price it instead')}</button>}
        {request && <button type="button" className="secondary" disabled={busy} onClick={() => setNo('')}>{w('Say no')}</button>}
      </div>}
      <p className="ask-more">
        {ai?.enabled && read?.text !== text && <button type="button" className="link-button" disabled={reading} onClick={() => void askAi()}><Sparkles size={13} aria-hidden="true" /> {reading ? w('Reading…') : w('Check with AI ({name})', {name: providerName(ai.provider)})}</button>}
        {read?.text === text && <span className="fine">{read.result.note ?? w('Checked with AI against the clauses of your agreement.')}</span>}
        {!wait && <button type="button" className="link-button" onClick={() => onMore(draft())}>{w('More to change than this')}</button>}
      </p>
    </div>
  );
}
