'use client';
import {useEffect, useId, useMemo, useRef, useState} from 'react';
import {Camera, Check, FileText, NotebookPen, X} from 'lucide-react';
import {useAppLang} from '../components/app-lang-provider';
import {useConfirm} from '../a11y';
import {fill, SIDE_STRINGS} from '@/lib/i18n/side-strings';
import {formatDay, localDay} from '@/lib/time';
import type {Ready} from '@/lib/shrink-image';
import {earlierOf, KEPT_KINDS, SIDE_FILES_PER_ENTRY, type KeptKind, type KeptView} from '@/lib/side-record';
import {PAYER_STRINGS} from '@/lib/i18n/payer-strings';
import {Proof} from './proof';
import {Pair} from './files';
import {readyFiles, type Side} from './use-side';
import s from './side.module.css';

const localToday = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

/** What is kept around this agreement, and a way to keep more. The same panel in both looks. */
export function KeptPanel({side, projectId, who, readonly = false, start = 0, files: given = null}: {side: Side; projectId: string; who: string; readonly?: boolean; /** Raised to open the form from elsewhere on the page. */ start?: number; /** Files that came from somewhere else (shared from the phone). */ files?: File[] | null}) {
  const {lang} = useAppLang(), t = SIDE_STRINGS[lang], p = PAYER_STRINGS[lang], v = {who}, day = (iso: string) => formatDay(localDay(iso), lang);
  const [form, setForm] = useState<'photo' | 'message' | null>(null), [again, setAgain] = useState<KeptView | null>(null), [picked, setPicked] = useState<Ready[]>([]), [left, setLeft] = useState<string[]>([]), [reading, setReading] = useState(false);
  const input = useRef<HTMLInputElement>(null), handled = useRef(0), [confirm, dialog] = useConfirm();
  async function take(list: File[]) {
    if (!list.length) return;
    setReading(true); setForm(f => f ?? 'photo');
    const r = await readyFiles(list, {type: name => fill(t.badType, {name}), size: name => fill(t.badSize, {name})});
    setPicked(p => [...p, ...r.ready].slice(0, SIDE_FILES_PER_ENTRY)); setLeft(r.left); setReading(false);
  }
  const taken = useRef<File[] | null>(null);
  useEffect(() => { if (given?.length && taken.current !== given) { taken.current = given; queueMicrotask(() => void take(given)); } });
  useEffect(() => { if (start && handled.current !== start) { handled.current = start; input.current?.click(); } }, [start]);
  const close = () => { setForm(null); setAgain(null); setPicked([]); setLeft([]); };
  const items = [...(side.view?.items ?? [])].reverse(), base = `/api/scopes/${projectId}/side/files/`;
  const repeat = (i: KeptView) => { setAgain(i); input.current?.click(); };
  return (
    <div className={s.panel} data-testid="kept">
      <p className="quiet">{fill(t.keepBody, v)}</p>
      <input ref={input} type="file" multiple accept="image/*,application/pdf" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={e => { const list = [...e.target.files ?? []]; e.target.value = ''; void take(list); }} />
      {side.view && items.length > 0 && <Proof view={side.view} />}
      {!readonly && !form && <div className="actions"><button type="button" className="primary" onClick={() => { setAgain(null); input.current?.click(); }}><Camera size={16} aria-hidden="true" />{t.addPhotos}</button><button type="button" className="secondary" onClick={() => setForm('message')}><NotebookPen size={15} aria-hidden="true" />{t.addNote}</button></div>}
      {form && <KeepForm key={form + (again?.seq ?? '')} start={form} again={again} who={who} side={side} picked={picked} left={left} reading={reading} onMore={() => input.current?.click()} onDrop={f => setPicked(p => p.filter(x => x !== f))} onDone={close} />}
      {side.error && <p className="error" role="alert">{side.error}</p>}
      {side.view?.state === 'invalid' && <p className="error" role="alert">{fill(t.broken, {reason: side.view.reason ?? ''})}</p>}
      {side.view && !items.length && !form && <p className="muted-box">{t.empty}</p>}
      {items.length > 0 && <ol className={s.items}>{items.map(i => <li key={i.seq} id={'kept-' + i.seq}>
        <div className={s.itemHead}><strong>{i.title}</strong><Strength i={i} t={t} day={day} /></div>
        <Pair item={i} earlier={earlierOf(i, items)} words={[p.before, p.after]} base={base} open={t.open} gone={t.gone} />
        {i.note && <p className={i.what === 'message' ? s.quote : undefined}>{i.said_by && <b>{i.said_by}: </b>}{i.note}</p>}
        {i.answer?.note && <p className={s.quote}>{i.answer.note}</p>}
        <p className="fine flush">{fill(t.kept, {date: day(i.created)})}{i.happened && i.happened !== localDay(i.created) ? ` · ${fill(p.happened, {date: day(i.happened)})}` : ''}{side.view!.dated.includes(i.seq) ? ` · ${t.dated}` : ''}</p>
        {!readonly && !form && i.by === 'owner' && i.what === 'photo' && i.files.length > 0 && !items.some(x => x.again_of === i.seq) && <button type="button" className="link-button" onClick={() => repeat(i)}>{p.takeAgain}<span className="sr-only">: {i.title}</span></button>}
        {!i.shown && !readonly && <button type="button" className="link-button" disabled={side.busy} onClick={async () => { if (await confirm({title: fill(t.showNow, v), body: t.showNowBody, confirmLabel: fill(t.showNow, v), cancelLabel: t.cancel})) await side.add('shown', {ref_seq: i.seq}, crypto.randomUUID()); }}>{fill(t.showNow, v)}</button>}
      </li>)}</ol>}
      {items.length > 0 && <p className="fine">{t.onRecord} {t.theyKeep}</p>}
      {dialog}
    </div>
  );
}

function Strength({i, t, day}: {i: KeptView; t: typeof SIDE_STRINGS.en; day: (iso: string) => string}) {
  if (!i.shown) return <span className="tag">{t.private}</span>;
  if (i.strength === 'agreed') return <span className="tag status-approved"><Check size={12} aria-hidden="true" /> {fill(t.agreed, {name: i.answer!.signer, date: day(i.answer!.on)})}</span>;
  if (i.strength === 'disputed') return <span className="tag status-changes_requested">{fill(t.disputed, {name: i.answer!.signer, date: day(i.answer!.on)})}</span>;
  return i.strength === 'seen' ? <span className="tag status-pending">{t.seen}</span> : null;
}

function KeepForm({start, again, who, side, picked, left, reading, onMore, onDrop, onDone}: {start: 'photo' | 'message'; again: KeptView | null; who: string; side: Side; picked: Ready[]; left: string[]; reading: boolean; onMore: () => void; onDrop: (f: Ready) => void; onDone: () => void}) {
  const {lang} = useAppLang(), t = SIDE_STRINGS[lang], p = PAYER_STRINGS[lang], [today] = useState(localToday), id = useId();
  const [what, setWhat] = useState<KeptKind>(start), [title, setTitle] = useState(again ? fill(p.againTitle, {title: again.title}).slice(0, 160) : start === 'photo' ? fill(t.photosOn, {date: formatDay(today, lang)}) : ''), [note, setNote] = useState(''), [saidBy, setSaidBy] = useState(''), [happened, setHappened] = useState(today), [visible, setVisible] = useState(true);
  const [sending, setSending] = useState(0), [requestId] = useState(() => crypto.randomUUID()), first = useRef<HTMLInputElement>(null);
  useEffect(() => { first.current?.focus({preventScroll: true}); }, []);
  const thumbs = useMemo(() => picked.map(f => ({f, url: f.blob.type.startsWith('image/') ? URL.createObjectURL(f.blob) : ''})), [picked]);
  useEffect(() => () => { for (const x of thumbs) if (x.url) URL.revokeObjectURL(x.url); }, [thumbs]);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const files = picked.length ? await side.upload(picked, setSending) : [];
    if (!files) { setSending(0); return; }
    const ok = await side.add('kept', {title, what: files.length || what !== 'photo' ? what : 'note', note, said_by: what === 'message' ? saidBy : '', happened, files, visible, ...(again && files.length ? {again_of: again.seq} : {})}, requestId);
    setSending(0); if (ok) onDone();
  }
  return (
    <form className={s.form} onSubmit={save} data-testid="keep-form">
      {again && <p className="quiet">{fill(p.againOf, {title: again.title})}</p>}
      {reading && <p className="quiet" role="status">{t.reading}</p>}
      {left.map(l => <p key={l} className="error" role="alert">{l}</p>)}
      {thumbs.length > 0 && <ul className={s.files}>{thumbs.map(({f, url}) => <li key={f.sha256 + f.name} className={url ? undefined : s.paper}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a preview of a file on this device */}
        {url ? <img src={url} alt={f.name} /> : <><FileText size={16} aria-hidden="true" /><span>{f.name}</span></>}
        <button type="button" className={s.drop} aria-label={fill(t.remove, {name: f.name})} onClick={() => onDrop(f)}><X size={14} aria-hidden="true" /></button></li>)}</ul>}
      {start === 'photo' && <button type="button" className="link-button" onClick={onMore}>{t.more}</button>}
      <div className={s.two}>
        <label>{t.name}<input ref={first} required minLength={2} maxLength={160} value={title} placeholder={t.namePh} onChange={e => setTitle(e.target.value)} /></label>
        <label>{t.what}<select value={what} onChange={e => setWhat(e.target.value as KeptKind)}>{KEPT_KINDS.map(k => <option key={k} value={k}>{t.kinds[k]}</option>)}</select></label>
        {what === 'message' && <label>{t.saidBy}<input maxLength={120} value={saidBy} placeholder={who} onChange={e => setSaidBy(e.target.value)} /></label>}
        <label>{t.happened}<input type="date" max={today} value={happened} onChange={e => setHappened(e.target.value)} /></label>
      </div>
      <label>{picked.length || reading ? t.noteLabel : t.noteOnly}<textarea rows={2} maxLength={3000} required={!picked.length && !reading} value={note} placeholder={t.notePh} onChange={e => setNote(e.target.value)} /></label>
      <label className="check-row"><input type="checkbox" checked={visible} aria-describedby={id} onChange={e => setVisible(e.target.checked)} />{fill(t.show, {who})}</label>
      <p className="fine flush" id={id}>{fill(visible ? t.showHint : t.hideHint, {who})}</p>
      <div className="actions"><button className="primary" disabled={side.busy || reading}>{sending ? fill(t.saving, {n: sending, total: picked.length}) : t.save}</button><button type="button" className="secondary" disabled={side.busy} onClick={onDone}>{t.cancel}</button></div>
    </form>
  );
}
