'use client';
import {useDeferredValue, useEffect, useId, useMemo, useState} from 'react';
import {ArrowRight} from 'lucide-react';
import {CHAT_MAX, draftFromChat, type ChatDraft} from '@/lib/from-chat';
import {formatMoney, type Scope} from '@/lib/scope';
import {formatDay} from '@/lib/time';
import {providerName} from '@/lib/llm-names';
import {api, post} from './ui-core';
import {useAppLang} from './components/app-lang-provider';

/**
 * Paste a WhatsApp chat, an email or notes and go on with the agreement in them. Read on this device; each
 * value shows the message it came from, and what nobody wrote is named instead of filled in.
 */
export function FromChat({currency, defaults, onStart, onRead, ai, compact = false}: {
  currency: string; defaults?: Partial<Scope>;
  onStart: (scope: Scope, message: string) => void;
  /** The draft as it is read, for a page that shows the sheet beside the box. */
  onRead?: (draft: ChatDraft | null) => void;
  /** Signed in and switched on: the longer reading, by the named provider, only when asked for. */
  ai?: {provider: string | null} | null; compact?: boolean;
}) {
  const {strings} = useAppLang(), S = strings.chat, id = useId();
  const [text, setText] = useState(''), [client, setClient] = useState<string | undefined>(), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const settled = useDeferredValue(text);
  const read = useMemo(() => (settled.trim() ? draftFromChat(settled, {client, currency, defaults, today: localToday(), monthFirst: typeof navigator !== 'undefined' && /-(US|PH)$/i.test(navigator.language)}) : null), [settled, client, currency, defaults]);
  useEffect(() => { onRead?.(read); }, [onRead, read]);
  const useful = !!read && !!(read.found.work || read.found.price);
  const names: Record<ChatDraft['missing'][number], string> = S.rows;
  const f = read?.found;
  const rows = !read || !f ? [] : [
    f.work && {k: S.rows.work, v: read.scope.items!.map(i => i.title).join(' · '), q: f.work},
    f.price && {k: S.rows.price, v: formatMoney(f.price.value, read.scope.currency) + (read.priceAgreed ? ' · ' + S.agreed : ''), q: f.price},
    f.deposit && {k: S.rows.deposit, v: f.deposit.value + '%', q: f.deposit},
    f.due && {k: S.rows.due, v: formatDay(f.due.value), q: f.due},
    f.revisions && {k: S.rows.revisions, v: String(f.revisions.value), q: f.revisions},
    f.excluded && {k: S.rows.excluded, v: f.excluded.value, q: f.excluded},
  ].filter(x => !!x);
  const readWithAi = async () => {
    setBusy(true); setError('');
    try { const r = await api('/api/draft', post({brief: text.trim().slice(0, CHAT_MAX), kind: 'chat', currency: read?.scope.currency ?? currency})); onStart(r.draft, S.readyAi); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className={'from-chat' + (compact ? ' is-compact' : '')}>
      <label htmlFor={id}>{S.label}</label>
      <textarea id={id} rows={!compact && useful ? 5 : 7} maxLength={CHAT_MAX} value={text} placeholder={S.placeholder} aria-describedby={id + '-note'} onChange={e => { setText(e.target.value); setError(''); }} />
      <p id={id + '-note'} className="fine flush">{S.onDevice}</p>
      {read && read.people.length > 1 && <fieldset className="fc-who"><legend>{S.who}</legend>{read.people.slice(0, 6).map(p => <label key={p}><input type="radio" name={id + '-who'} checked={read.client === p} onChange={() => setClient(p)} />{p}</label>)}</fieldset>}
      <div aria-live="polite">
        {text.trim().length >= 12 && !useful && <p className="muted-box">{S.nothing}</p>}
        {useful && <>
          {!compact && <dl className="fc-found">{rows.map(r => <div key={r.k}><dt>{r.k}</dt><dd><strong>{r.v}</strong><q>{r.q.from ? r.q.from + ': ' : ''}{r.q.quote}</q></dd></div>)}</dl>}
          {read.later.length > 0 && <div className="fc-later"><p><strong>{S.later}</strong></p><ul>{read.later.slice(0, 5).map((l, i) => <li key={i}>{l.text}</li>)}</ul><p className="fine flush">{S.laterNote}</p></div>}
          {read.missing.length > 0 && <p className="fc-missing"><strong>{S.missing}</strong> {read.missing.map(m => names[m]).join(', ')}.</p>}
        </>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button type="button" className="primary" disabled={!useful || busy} onClick={() => read && onStart(read.scope, S.ready)}>{S.open}<ArrowRight size={16} aria-hidden="true" /></button>
        {ai && text.trim().length >= 20 && <button type="button" className="secondary" disabled={busy} aria-busy={busy || undefined} onClick={() => void readWithAi()}>{busy ? S.readingAi : S.readAi.replace('{provider}', providerName(ai.provider))}</button>}
      </div>
    </div>
  );
}
const localToday = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
