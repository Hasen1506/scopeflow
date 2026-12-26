'use client';
// WS-09 part D: mounts for WS-06's client notifications (H18): "Client emailed · Share on WhatsApp" next to
// change orders and invoices (`ClientNotice`, a named export of the WhatsAppShare slot) and the per-project
// "email my client" switch. On a base without WS-06 the slot has no ClientNotice export: these render
// nothing and make no request, so the workspace is unchanged until WS-06 lands.
import {useEffect, useState, type ComponentType} from 'react';
import * as share from '../components/slots/whatsapp-share';
import {api, post} from '../ui';
import {useWork} from '../use-work';
import {SavedNote, useSavedFlash} from '../saved-status';

type Email = {status: string; at?: string | null} | null;
type ShareInfo = {phone: string | null; lang: string | null; client: string; title: string; link: string};
type Notices = {
  notify_client: boolean; client_email: boolean; share: ShareInfo | null;
  change_orders: {seq: number; title: string; status: string; amount: string | null; email: Email}[];
  invoices: {seq: number; number: string; amount: string; due: string | null; email: Email}[];
};
type NoticeProps = {kind: 'change_order' | 'invoice'; values: Record<string, unknown>; phone?: string | null; lang?: string | null; label?: string; projectId?: string; email: Email};

/** WS-06's ClientNotice when that workstream has landed, else null. */
const ClientNotice = (share as unknown as Record<string, unknown>).ClientNotice as ComponentType<NoticeProps> | undefined;
export const clientNoticesLive = typeof ClientNotice === 'function';

function useNotices(projectId: string, reload: number) {
  const [data, setData] = useState<Notices | null>(null);
  useEffect(() => {
    if (!clientNoticesLive) return;
    let live = true;
    api(`/api/scopes/${encodeURIComponent(projectId)}/notifications`).then((d: Notices) => { if (live) setData(d); }).catch(() => { if (live) setData(null); });
    return () => { live = false; };
  }, [projectId, reload]);
  return [data, setData] as const;
}

/** For the change that waits on the client: whether they were emailed, and a WhatsApp message to send. One request serves the whole list. */
export function useChangeNotice(projectId: string, reload: number) {
  const [data] = useNotices(projectId, reload);
  return function noticeFor(seq: number) {
    const s = data?.share, c = data?.change_orders.find(x => x.seq === seq);
    if (!ClientNotice || !s || !c) return null;
    return <ClientNotice kind="change_order" values={{client: s.client, title: s.title, link: s.link, seq: c.seq, co_title: c.title, amount: c.amount ?? undefined}} phone={s.phone} lang={s.lang} email={c.email} projectId={projectId} />;
  };
}

/** Notices for the project's invoices (Payment step). */
export function ClientNotices({projectId, reload = 0}: {projectId: string; reload?: number}) {
  const [data] = useNotices(projectId, reload), {w} = useWork();
  if (!ClientNotice || !data?.share) return null;
  const s = data.share, base = {client: s.client, title: s.title, link: s.link};
  const rows = data.invoices.map(i => ({key: 'inv-' + i.seq, name: w('Send {n} to your client', {n: i.number}), kind: 'invoice' as const, email: i.email, values: {...base, number: i.number, amount: i.amount, due: i.due ?? undefined}}));
  if (!rows.length) return null;
  return <ul className="receipt-list" aria-label={w('Client notices for invoices')}>
    {/* R3-15: on a phone the notice wraps under the name instead of squeezing into a narrow second column. */}
    {rows.map(r => <li key={r.key} style={{flexWrap: 'wrap', rowGap: 'var(--s1)'}}><span style={{flex: '1 1 8rem'}}>{r.name}</span><ClientNotice kind={r.kind} values={r.values} phone={s.phone} lang={s.lang} email={r.email} projectId={projectId} /></li>)}
  </ul>;
}

/** Project setting: email the client about change orders, invoices and reminders (WS-06 `notify_client`). */
export function NotifyToggle({projectId, disabled}: {projectId: string; disabled?: boolean}) {
  const [data, setData] = useNotices(projectId, 0), {w} = useWork();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const {saved, flash, clear} = useSavedFlash();
  if (!ClientNotice || !data) return null;
  async function set(on: boolean) {
    setBusy(true); setError(''); clear();
    try { await api(`/api/scopes/${encodeURIComponent(projectId)}/notifications`, {...post({notify_client: on}), method: 'PATCH'}); setData(d => d && {...d, notify_client: on}); flash(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  // R3-06: the same rule as /share: without a client email the switch is off, disabled, and says why.
  const canEmail = data.client_email, why = canEmail ? '' : w('Add the client’s email on the project first.'), whyId = `notify-why-${projectId}`;
  return <><label className="check-row"><input type="checkbox" checked={canEmail ? data.notify_client : false} disabled={disabled || busy || !canEmail} aria-describedby={why ? whyId : undefined} onChange={e => void set(e.target.checked)} />{w('Email my client about change orders, invoices and reminders')}{error && <span className="error-text" role="alert">{error}</span>}</label>{why && <p className="fine" id={whyId}>{why}</p>}<SavedNote saved={saved} label={w('Saved')} /></>;
}
