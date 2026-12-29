'use client';
import {useId, useState} from 'react';
import {Check, Copy, MessageCircleQuestion} from 'lucide-react';
import {useAppLang} from '../components/app-lang-provider';
import {fill, SIDE_STRINGS} from '@/lib/i18n/side-strings';
import {formatMoney} from '@/lib/scope';
import {exponentOf} from '@/lib/minor';
import {formatDay, localDay} from '@/lib/time';
import {waLink} from '@/lib/whatsapp-share';
import {middle, type PointView, type Said} from '@/lib/side-record';
import type {Side} from './use-side';
import s from './side.module.css';

export type Carry = {title: string; fee: number; days: number; quote: string; point: number};
type Shared = {
  side: Side; who: string; currency: string; readonly?: boolean;
  /** The other side's link, to tell them something waits there. */ link: string | null;
  /** Changes that already carry out a settled question. */ carried?: {seq: number; point_seq?: number; status: string}[];
  /** With an agreement in force a settled point becomes a change they confirm; before that it goes into the draft. */
  onChange?: ((c: Carry) => Promise<boolean>) | null; onDraft?: ((c: Carry) => void) | null;
};
const stepOf = (cur: string) => { const d = exponentOf(cur); return d ? (1 / 10 ** d).toFixed(d) : '1'; };
const num = (v: string) => v.trim() === '' || !Number.isFinite(Number(v)) ? undefined : Number(v);

/** One thing at a time, until both say the same: what is asked, what was answered, and what comes of it. */
export function PointsPanel({...x}: Shared) {
  const {lang} = useAppLang(), t = SIDE_STRINGS[lang], v = {who: x.who}, [asking, setAsking] = useState(false);
  const points = [...(x.side.view?.points ?? [])].sort((a, b) => rank(a) - rank(b) || b.last.seq - a.last.seq);
  return (
    <div className={s.panel} data-testid="points">
      <p className="quiet">{fill(t.askBody, v)}</p>
      {!x.readonly && !asking && <div className="actions"><button type="button" className="secondary" onClick={() => setAsking(true)}><MessageCircleQuestion size={16} aria-hidden="true" />{fill(t.ask, v)}</button></div>}
      {asking && <AskForm {...x} onDone={() => setAsking(false)} />}
      {x.side.error && <p className="error" role="alert">{x.side.error}</p>}
      {points.length > 0 && <ol className={s.points}>{points.map(p => <PointCard key={p.seq} p={p} {...x} />)}</ol>}
    </div>
  );
}
const rank = (p: PointView) => p.state === 'open' ? (p.turn === 'owner' ? 0 : 1) : p.state === 'refused' ? 2 : 3;

function AskForm({side, who, currency, onDone}: Shared & {onDone: () => void}) {
  const {lang} = useAppLang(), t = SIDE_STRINGS[lang], [requestId] = useState(() => crypto.randomUUID());
  const [topic, setTopic] = useState(''), [text, setText] = useState(''), [amount, setAmount] = useState(''), [is, setIs] = useState<'extra' | 'total'>('extra'), [price, setPrice] = useState(false), [options, setOptions] = useState('');
  async function send(e: React.FormEvent) {
    e.preventDefault();
    const a = num(amount);
    if (await side.add('point', {topic, text, amount_is: is, wants_price: price && a === undefined, options: options.split('\n').map(o => o.trim()).filter(Boolean).slice(0, 4), ...(a === undefined ? {} : {amount: a})}, requestId)) onDone();
  }
  return (
    <form className={s.form} onSubmit={send} data-testid="ask-form">
      <label>{t.topic}<input autoFocus required minLength={2} maxLength={120} value={topic} placeholder={t.topicPh} onChange={e => setTopic(e.target.value)} /></label>
      <label>{t.text}<textarea required minLength={3} maxLength={2000} rows={3} value={text} placeholder={t.textPh} onChange={e => setText(e.target.value)} /></label>
      <div className={s.two}>
        <label>{fill(t.amount, {cur: currency})}<input type="number" inputMode="decimal" step={stepOf(currency)} value={amount} onChange={e => setAmount(e.target.value)} /></label>
        {num(amount) !== undefined ? <label>{t.amountIs}<select value={is} onChange={e => setIs(e.target.value as 'extra')}><option value="extra">{t.extra}</option><option value="total">{t.total}</option></select></label>
          : <label className="check-row"><input type="checkbox" checked={price} onChange={e => setPrice(e.target.checked)} />{t.wantsPrice}</label>}
      </div>
      <label>{t.options}<textarea rows={2} maxLength={840} value={options} placeholder={t.optionsPh} onChange={e => setOptions(e.target.value)} /></label>
      <div className="actions"><button className="primary" disabled={side.busy}>{side.busy ? t.sending : fill(t.send, {who})}</button><button type="button" className="secondary" onClick={onDone}>{t.cancel}</button></div>
    </form>
  );
}

function PointCard({p, side, who, currency, readonly, link, carried = [], onChange, onDraft}: Shared & {p: PointView}) {
  const {lang} = useAppLang(), t = SIDE_STRINGS[lang], [offering, setOffering] = useState(false), [text, setText] = useState(''), [amount, setAmount] = useState(''), [copied, setCopied] = useState(false);
  const money = (n: number) => formatMoney(n, currency), says = (x: Said) => x.by === 'owner' ? t.youSaid : x.name || who, mid = middle(p, currency), id = useId();
  const [ids] = useState(() => new Map<string, string>());
  const reply = async (body: Record<string, unknown>) => {
    const key = JSON.stringify(body); if (!ids.has(key)) ids.set(key, crypto.randomUUID());
    if (await side.add('point_reply', {ref_seq: p.seq, to_seq: p.last.seq, ...body}, ids.get(key)!)) { setOffering(false); setText(''); setAmount(''); }
  };
  const co = carried.find(c => c.point_seq === p.seq && (c.status === 'proposed' || c.status === 'approved'));
  const message = link ? `${fill(t.message, {topic: p.topic})}\n${link}` : '';
  const before = p.said.slice(0, -1);
  return (
    <li id={'point-' + p.seq} className={s.point} data-state={p.state} data-turn={p.turn ?? ''}>
      <div className={s.itemHead}><strong>{p.topic}</strong>
        <span className={'tag status-' + (p.state === 'settled' ? 'approved' : p.turn === 'owner' ? 'changes_requested' : 'pending')}>{p.state === 'settled' ? <><Check size={12} aria-hidden="true" /> {t.settled}</> : p.state === 'refused' ? t.refused : p.turn === 'owner' ? t.yourTurn : fill(t.waiting, {who})}</span></div>
      {p.state === 'settled' ? <p className={s.outcome}>{p.outcome!.text}{p.outcome!.amount !== null && <> · <b>{money(p.outcome!.amount)}</b></>}</p>
        : <Line x={p.last} name={says(p.last)} money={money} t={t} />}
      {before.length > 0 && <details className={s.before}><summary>{fill(t.earlier, {n: before.length})}</summary>{before.map(x => <Line key={x.seq} x={x} name={says(x)} money={money} t={t} on={formatDay(localDay(x.on), lang)} />)}</details>}
      {!readonly && p.state !== 'settled' && !offering && <div className="actions">
        {p.last.by === 'client' && p.last.reply !== 'no' && <button type="button" className="primary" disabled={side.busy} onClick={() => void reply({reply: 'agree'})}>{t.agree}</button>}
        {mid !== null && p.turn === 'owner' && <button type="button" className="secondary" disabled={side.busy} onClick={() => void reply({reply: 'offer', amount: mid})}>{fill(t.meet, {amount: money(mid)})}</button>}
        <button type="button" className="secondary" disabled={side.busy} onClick={() => setOffering(true)}>{t.offer}</button>
        {p.turn === 'owner' && p.state === 'open' && <button type="button" className="secondary" disabled={side.busy} onClick={() => void reply({reply: 'no'})}>{t.no}</button>}
      </div>}
      {offering && <form className={s.form} onSubmit={e => { e.preventDefault(); const a = num(amount); void reply({reply: 'offer', text: text.trim(), ...(a === undefined ? {} : {amount: a})}); }}>
        <div className={s.two}><label>{t.reply}<input autoFocus maxLength={2000} required={num(amount) === undefined} value={text} onChange={e => setText(e.target.value)} /></label><label>{fill(t.amount, {cur: currency})}<input type="number" inputMode="decimal" step={stepOf(currency)} value={amount} onChange={e => setAmount(e.target.value)} /></label></div>
        <div className="actions"><button className="primary" disabled={side.busy}>{side.busy ? t.sending : fill(t.send, {who})}</button><button type="button" className="secondary" onClick={() => setOffering(false)}>{t.cancel}</button></div></form>}
      {p.turn === 'client' && p.state === 'open' && link && <p className={s.tell}><a href={waLink('', message)} target="_blank" rel="noreferrer">{fill(t.tellThem, {who})}</a><button type="button" className="link-button" onClick={async () => { try { await navigator.clipboard.writeText(message); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { /* the WhatsApp link still works */ } }}><Copy size={13} aria-hidden="true" /> {copied ? t.copied : t.copyLink}</button></p>}
      {p.state === 'settled' && (co ? <p className="fine flush">{fill(t.onChange, {seq: co.seq})}</p> : !readonly && (onChange || onDraft) && <CarryOut key={id} p={p} who={who} currency={currency} t={t} busy={side.busy} onChange={onChange} onDraft={onDraft} />)}
    </li>
  );
}
function Line({x, name, money, t, on}: {x: Said; name: string; money: (n: number) => string; t: typeof SIDE_STRINGS.en; on?: string}) {
  const word = x.reply === 'no' ? t.no : x.reply === 'agree' ? t.agree : '';
  return <p className={s.said} data-by={x.by}><b>{name}{on ? `, ${on}` : ''}</b><span>{x.text || word}{x.amount !== null && <> <strong>{money(x.amount)}</strong></>}</span></p>;
}
/** The settled words, ready to become part of the agreement. The figure is shown and can be put right first. */
function CarryOut({p, who, currency, t, busy, onChange, onDraft}: {p: PointView; who: string; currency: string; t: typeof SIDE_STRINGS.en; busy: boolean; onChange: Shared['onChange']; onDraft: Shared['onDraft']}) {
  const [open, setOpen] = useState(false), [title, setTitle] = useState(p.topic), [fee, setFee] = useState(p.amount_is === 'extra' && p.outcome!.amount !== null ? String(p.outcome!.amount) : ''), [days, setDays] = useState(''), [sending, setSending] = useState(false), [done, setDone] = useState(false);
  const carry = (): Carry => ({title: title.trim(), fee: num(fee) ?? 0, days: Math.round(num(days) ?? 0), quote: p.outcome!.text, point: p.seq});
  if (done) return <p className="chain ok" role="status">{t.inDraft}</p>;
  if (!open) return <div className="actions"><button type="button" className="primary" onClick={() => setOpen(true)}>{onChange ? t.makeChange : t.toDraft}</button></div>;
  return <form className={s.form} onSubmit={async e => { e.preventDefault(); if (onChange) { setSending(true); await onChange(carry()); setSending(false); } else if (onDraft) { onDraft(carry()); setDone(true); } }}>
    <div className={s.three}><label>{t.adds}<input required minLength={3} maxLength={160} value={title} onChange={e => setTitle(e.target.value)} /></label><label>{fill(t.price, {cur: currency})}<input autoFocus type="number" inputMode="decimal" required step={stepOf(currency)} value={fee} onChange={e => setFee(e.target.value)} /></label>{onChange && <label>{t.days}<input type="number" inputMode="numeric" step="1" placeholder="0" value={days} onChange={e => setDays(e.target.value)} /></label>}</div>
    {onChange && <p className="fine flush">{fill(t.needsYes, {who})}</p>}
    <div className="actions"><button className="primary" disabled={busy || sending}>{sending ? t.sending : onChange ? t.sendChange : t.toDraft}</button><button type="button" className="secondary" onClick={() => setOpen(false)}>{t.cancel}</button></div>
  </form>;
}
