'use client';
import {useState} from 'react';
import {Check} from 'lucide-react';
import {api, post} from '@/app/ui-core';
import {Pair} from '@/app/side/files';
import {sayError, type Translate} from '@/lib/i18n';
import {formatMoney} from '@/lib/scope';
import {exponentOf} from '@/lib/minor';
import {formatDay} from '@/lib/time';
import {earlierOf, type KeptView, type PointView, type Said} from '@/lib/side-record';
import type {SideView} from '@/lib/side-record-server';
import {CodeNote, OtpGate, type CodeCheck} from './otp-gate';
import s from '@/app/side/side.module.css';

type Shared = {token: string; /** Whoever decided on the agreement, or ''. */ signer: string; /** Typed once, used in every answer on the page. */ name: string; setName: (v: string) => void; readonly: boolean; t: Translate; onChanged: () => Promise<void>};

/** Does anything on the side record wait for the reader? */
export const sideWaits = (side: SideView | null | undefined) => !!side && (side.points.some(p => p.turn === 'client' && p.state === 'open') || side.items.some(i => !i.answer));

/** Photos and messages the sender kept with this agreement, and the reader's own word on each. */
export function KeptHere({side, check, ...x}: Shared & {side: SideView; check: CodeCheck}) {
  const {t} = x;
  if (!side.items.length && !side.private_entries) return null;
  return (
    <section className={'editor ' + s.panel + ' ' + s.card} aria-labelledby="h-kept" id="kept" data-testid="kept-here">
      <h2 id="h-kept">{t('side.title')}</h2>
      {side.items.length > 0 && <><p className="quiet">{t('side.intro')}</p><ol className={s.items}>{[...side.items].reverse().map(i => <KeptCard key={i.seq + '-' + (i.answer?.seq ?? 0)} i={i} earlier={earlierOf(i, side.items)} check={check} {...x} />)}</ol></>}
      {side.private_entries > 0 && <p className="fine">{t('side.private', {count: side.private_entries})}</p>}
    </section>
  );
}

function KeptCard({i, earlier, check, token, signer, name, setName, readonly, t, onChanged}: Shared & {i: KeptView; earlier: KeptView | null; check: CodeCheck}) {
  const [why, setWhy] = useState<string | null>(null), [again, setAgain] = useState(false);
  const [asking, setAsking] = useState<'right' | 'wrong' | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [requestId] = useState(() => crypto.randomUUID());
  async function answer(value: 'right' | 'wrong', session = '') {
    setError('');
    if (name.trim().length < 2) return setError(t('co.errName'));
    if (value === 'wrong' && (why ?? '').trim().length < 3) return setError(t('side.errWhy'));
    if (check && !session) return setAsking(value);
    setAsking(null); setBusy(true);
    try {
      await api(`/api/review/${token}/side`, post({kind: 'kept_answer', request_id: requestId + value, payload: {ref_seq: i.seq, answer: value, note: value === 'wrong' ? why!.trim() : '', signer: name.trim()}, ...(session ? {otp_session: session} : {})}));
      await onChanged();
    } catch (e) { setError(sayError(e, t)); } finally { setBusy(false); }
  }
  const a = i.answer;
  return (
    <li id={'kept-' + i.seq}>
      <h3 className={s.name}>{i.title}</h3>
      <Pair item={i} earlier={earlier} words={[t('side.before'), t('side.after')]} base={`/api/review/${token}/side/files/`} open={t('side.open', {name: '{name}'})} gone={t('side.gone')} />
      {i.note && <p className={i.what === 'message' ? s.quote : undefined}>{i.said_by && <b>{i.said_by}: </b>}{i.note}</p>}
      <p className="fine flush">{t('side.kept', {date: formatDay(i.created.slice(0, 10), t.lang)})}{i.happened && i.happened !== i.created.slice(0, 10) ? ' · ' + t('side.happened', {date: formatDay(i.happened, t.lang)}) : ''}</p>
      {a && <p className={a.answer === 'right' ? 'chain ok' : undefined} role="status">{a.answer === 'right' ? t('side.saidRight', {signer: a.signer, date: formatDay(a.on.slice(0, 10), t.lang)}) : <strong>{t('side.saidWrong', {signer: a.signer, date: formatDay(a.on.slice(0, 10), t.lang), reason: a.note})}</strong>}</p>}
      {a && !readonly && !again && <button type="button" className="link-button no-print" onClick={() => setAgain(true)}>{t('side.change')}</button>}
      {!readonly && (!a || again) && <div className={'no-print ' + s.answers}>
        {(!signer || why !== null) && <label>{t('delivery.name')}<input autoComplete="name" maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label>}
        {why !== null && <label>{t('side.why')}<textarea autoFocus rows={2} maxLength={2000} value={why} onChange={e => setWhy(e.target.value)} /></label>}
        {error && <p className="error" role="alert">{error}</p>}
        {asking && check ? <OtpGate t={t} token={token} check={check} step="kept" target={i.seq} onVerified={v => void answer(asking, v)} onCancel={() => setAsking(null)} /> : <><CodeNote check={check} t={t} /><div className="actions">{why === null
          ? <>{a?.answer !== 'right' && <button type="button" className="primary" disabled={busy} onClick={() => void answer('right')}>{busy ? t('decide.saving') : t('side.right')}</button>}<button type="button" className="secondary" disabled={busy} onClick={() => { setError(''); setWhy(''); }}>{t('side.wrong')}</button></>
          : <><button type="button" className="primary" disabled={busy} onClick={() => void answer('wrong')}>{busy ? t('decide.saving') : t('point.send')}</button><button type="button" className="secondary" onClick={() => { setWhy(null); setError(''); }}>{t('ask.cancel')}</button></>}</div></>}
      </div>}
    </li>
  );
}

const stepOf = (cur: string) => { const d = exponentOf(cur); return d ? (1 / 10 ** d).toFixed(d) : '1'; };
const num = (v: string) => v.trim() === '' || !Number.isFinite(Number(v)) ? undefined : Number(v);

/** Questions between the two sides, one at a time. `canAsk`: before a decision the reader may ask one of their own. */
export function Points({side, currency, canAsk, ...x}: Shared & {side: SideView; currency: string; canAsk: boolean}) {
  const {t} = x, [asking, setAsking] = useState(false);
  const rank = (p: PointView) => p.state === 'open' ? (p.turn === 'client' ? 0 : 1) : p.state === 'refused' ? 2 : 3;
  const points = [...side.points].sort((a, b) => rank(a) - rank(b) || b.last.seq - a.last.seq);
  if (!points.length && (!canAsk || x.readonly)) return null;
  if (!points.length && !asking) return <p className="no-print"><button type="button" className="link-button" onClick={() => setAsking(true)}>{t('point.ask')}</button></p>;
  return (
    <section className={'editor no-print ' + s.panel + ' ' + s.card} aria-labelledby="h-points" id="points" data-testid="points-here">
      <h2 id="h-points">{t('point.title')}</h2><p className="quiet">{t('point.intro')}</p>
      {points.length > 0 && <ol className={s.points}>{points.map(p => <PointCard key={p.seq + '-' + p.last.seq} p={p} currency={currency} {...x} />)}</ol>}
      {canAsk && !x.readonly && (asking ? <AskForm {...x} onDone={() => setAsking(false)} /> : <button type="button" className="link-button" onClick={() => setAsking(true)}>{t('point.ask')}</button>)}
    </section>
  );
}

function useSend(token: string, t: Translate, onChanged: () => Promise<void>) {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [ids] = useState(() => new Map<string, string>());
  /** The same words sent twice (a double tap, a retry after a dropped line) are one entry. */
  async function send(kind: 'point' | 'point_reply', payload: Record<string, unknown>) {
    const key = JSON.stringify([kind, payload]); if (!ids.has(key)) ids.set(key, crypto.randomUUID());
    setBusy(true); setError('');
    try { await api(`/api/review/${token}/side`, post({kind, payload, request_id: ids.get(key)})); await onChanged(); return true; }
    catch (e) { setError(sayError(e, t)); if ((e as {status?: number}).status === 409) await onChanged().catch(() => undefined); return false; } finally { setBusy(false); }
  }
  return {send, error, setError, busy};
}

function PointCard({p, currency, token, signer, name, setName, readonly, t, onChanged}: Shared & {p: PointView; currency: string}) {
  const {send, error, setError, busy} = useSend(token, t, onChanged);
  const [open, setOpen] = useState(p.wants_price && p.said.length === 1), [text, setText] = useState(''), [amount, setAmount] = useState('');
  const money = (n: number) => formatMoney(n, currency), known = !!signer;
  const reply = (body: Record<string, unknown>) => { if (name.trim().length < 2) return setError(t('co.errName')); void send('point_reply', {ref_seq: p.seq, to_seq: p.last.seq, name: name.trim(), ...body}); };
  const mine = p.turn === 'client', canAgree = p.last.by === 'owner' && p.last.reply !== 'no', first = p.said.length === 1 && p.opened_by === 'owner';
  const line = (x: Said, dated = false) => <p key={x.seq} className={s.said} data-by={x.by}><b>{x.by === 'client' ? x.name : t('point.sender')}{dated ? ', ' + formatDay(x.on.slice(0, 10), t.lang) : ''}</b><span>{x.text || (x.reply === 'no' ? t('point.no') : x.reply === 'agree' ? t('point.agree') : '')}{x.amount !== null && <> <strong>{money(x.amount)}</strong> <span className="quiet">{t(p.amount_is === 'extra' ? 'point.extra' : 'point.total')}</span></>}</span></p>;
  return (
    <li id={'point-' + p.seq} className={s.point} data-state={p.state} data-turn={p.turn ?? ''}>
      <div className={s.itemHead}><h3 className={s.name}>{p.topic}</h3><span className={'tag status-' + (p.state === 'settled' ? 'approved' : mine ? 'changes_requested' : 'pending')}>{p.state === 'settled' ? <><Check size={12} aria-hidden="true" /> {t('point.settled')}</> : p.state === 'refused' ? t('point.refused') : mine ? t('point.yourTurn') : t('point.waiting')}</span></div>
      {p.state === 'settled' ? <><p className={s.outcome}>{p.outcome!.text}{p.outcome!.amount !== null && <> · <b>{money(p.outcome!.amount)}</b></>}</p>{!readonly && <p className="fine flush">{t('point.next')}</p>}</> : line(p.last)}
      {p.said.length > 1 && <details className={s.before}><summary>{t('point.earlier', {count: p.said.length - 1})}</summary>{p.said.slice(0, -1).map(x => line(x, true))}</details>}
      {!readonly && p.state !== 'settled' && (mine || p.state === 'refused') && <div className={s.answers}>
        {!known && <label>{t('delivery.name')}<input autoComplete="name" maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label>}
        {open && <div className={s.two}><label>{t('point.text')}<input autoFocus={!first} maxLength={2000} value={text} onChange={e => setText(e.target.value)} /></label><label>{t('point.amount', {currency})}<input type="number" inputMode="decimal" step={stepOf(currency)} value={amount} onChange={e => setAmount(e.target.value)} /></label></div>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          {open ? <><button type="button" className="primary" disabled={busy} onClick={() => { const a = num(amount); if (text.trim().length < 2 && a === undefined) return setError(t('point.errAnswer')); reply({reply: 'offer', text: text.trim(), ...(a === undefined ? {} : {amount: a})}); }}>{busy ? t('decide.saving') : p.wants_price && first ? t('point.givePrice') : t('point.send')}</button><button type="button" className="secondary" onClick={() => { setOpen(false); setError(''); }}>{t('ask.cancel')}</button></>
            : <>{canAgree && !(p.wants_price && first) && <button type="button" className="primary" disabled={busy} onClick={() => reply({reply: 'agree'})}>{busy ? t('decide.saving') : p.last.amount !== null ? t('point.agreeTo', {amount: money(p.last.amount)}) : t('point.agree')}</button>}
              <button type="button" className="secondary" disabled={busy} onClick={() => setOpen(true)}>{p.wants_price && first ? t('point.givePrice') : t('point.offer')}</button></>}
          {mine && p.state === 'open' && <button type="button" className="secondary" disabled={busy} onClick={() => reply({reply: 'no'})}>{t('point.no')}</button>}
        </div>
        {first && p.options.length > 0 && !open && <><p className="quiet flush">{t('point.pick')}</p><div className="actions">{p.options.map(o => <button key={o} type="button" className="secondary" disabled={busy} onClick={() => reply({reply: 'offer', text: o})}>{o}</button>)}</div></>}
      </div>}
    </li>
  );
}

function AskForm({token, name, setName, t, onChanged, onDone}: Shared & {onDone: () => void}) {
  const {send, error, setError, busy} = useSend(token, t, onChanged), [topic, setTopic] = useState(''), [text, setText] = useState('');
  return (
    <form className={s.form} data-testid="ask-here" onSubmit={e => { e.preventDefault(); if (topic.trim().length < 2 || text.trim().length < 3) return setError(t('point.errAsk')); if (name.trim().length < 2) return setError(t('co.errName')); void send('point', {topic: topic.trim(), text: text.trim(), name: name.trim()}).then(ok => { if (ok) onDone(); }); }}>
      <label>{t('point.askTopic')}<input autoFocus maxLength={120} value={topic} onChange={e => setTopic(e.target.value)} /></label>
      <label>{t('point.askText')}<textarea rows={3} maxLength={2000} value={text} onChange={e => setText(e.target.value)} /></label>
      <label>{t('delivery.name')}<input autoComplete="name" maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions"><button className="primary" disabled={busy}>{busy ? t('decide.saving') : t('point.send')}</button><button type="button" className="secondary" onClick={onDone}>{t('ask.cancel')}</button></div>
    </form>
  );
}
