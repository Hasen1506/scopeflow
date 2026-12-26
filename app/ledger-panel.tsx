'use client';
import {useCallback, useEffect, useRef, useState} from 'react';
import {FilePlus2, Gift, Inbox, RefreshCw, RotateCcw, ShieldCheck, ShieldAlert, PackageCheck} from 'lucide-react';
import {coSummary, deliveriesOf, requestsOf, describeEntry, type Agreement, type ChangeOrder, type LedgerEntry} from '@/lib/ledger';
import {formatMoney, label, type Item, type Scope} from '@/lib/scope';
import {amountStep, itemsTotal} from '@/lib/money';
import {formatInZone, formatDay} from '@/lib/time';
import {ItemsEditor} from './items-editor';
import {useChangeNotice} from './workspace/client-notices';
import {ChangeDesk} from './change-desk';
import type {AiStatus} from './scope-check';
import {api, post, Skeleton} from './ui';
import {changeOrderProblems, changeOrderNudges, nextForm, type LedgerForm} from '@/lib/ledger-form';
import RateCardPicker from './components/slots/rate-card-picker';
import {RetainerPanel} from './retainer-panel';
import {focusFirstField, restoreFocus, useConfirm} from './a11y';

export type LedgerView = {
  open: boolean; reason: string | null; superseding: {version: number; status: string} | null; change_orders_wait: string | null;
  baseline: {version: number; signer: string | null; decided: string | null; content: Scope} | null;
  agreement: Agreement | null; entries: LedgerEntry[];
  chain: {intact: true; head: string; count: number} | {intact: false; at: number; reason: string};
};
type CoPrefill = Partial<Pick<ChangeOrder, 'title' | 'reason' | 'request_quote' | 'add_items' | 'remove_item_ids' | 'fee_delta' | 'days_delta' | 'revisions_delta' | 'bank_delta' | 'revises' | 'rate_card' | 'request_seq'>>;
type Form = LedgerForm;
// The viewer's own calendar date, not UTC's (feedback that arrived this morning in Chennai is dated today).
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/** The record starts with its latest entries; the rest is one press away. */
const SHOWN_ENTRIES = 4;

export function LedgerPanel({projectId, reviewUrl, timeZone = null, client = '', ai = null, onView, onLoadError, openChangeOrder = 0, reload = 0, onMoney, record = true}: {/** False where the page lists the record itself. */ record?: boolean; /** What is owed changed here (a retainer's month started): the project's figures are read again. */ onMoney?: () => void; projectId: string; client?: string; ai?: AiStatus | null; reviewUrl: string | null; timeZone?: string | null; onView?: (view: LedgerView) => void; onLoadError?: (message: string) => void; openChangeOrder?: number; reload?: number}) {
  const [noticesAt, setNoticesAt] = useState(0), clientNotice = useChangeNotice(projectId, noticesAt + reload);
  const who = client.trim() || 'your client';
  const [view, setView] = useState<LedgerView | null>(null);
  const [form, setForm] = useState<Form>(null);
  const [coSeed, setCoSeed] = useState<CoPrefill>({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  // P4: the refresh button shows that it is working.
  const [refreshing, setRefreshing] = useState(false);
  const [roundNote, setRoundNote] = useState('');
  const [allEntries, setAllEntries] = useState(false);
  const pendingWrite = useRef<{signature:string;id:string}|null>(null);
  // LT-08: withdrawals in flight (optimistic: the CO shows as withdrawn at once; a second click is ignored).
  const [withdrawing, setWithdrawing] = useState<number[]>([]);
  const withdrawInflight = useRef(new Set<number>());
  // True while the open form holds input that has not been recorded.
  const dirty = useRef(false);
  const formArea = useRef<HTMLDivElement>(null);
  const handledSignal = useRef(0);
  // UX-C46: the control that opened the current form gets focus back when the form closes.
  const opener = useRef<HTMLElement | null>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  // UX-C41: discard and withdraw are confirmed in an in-app dialog, not window.confirm.
  const [confirm, confirmDialog] = useConfirm();
  const setDirty = useCallback((value: boolean) => { dirty.current = value; }, []);

  const load = useCallback(async () => {
    setError('');
    try { setView(await api(`/api/scopes/${projectId}/ledger`)); } catch (e) { setError((e as Error).message); }
  }, [projectId]);
  useEffect(() => {
    let live = true;
    api(`/api/scopes/${projectId}/ledger`).then(v => { if (live) setView(v); }, e => { if (live) setError((e as Error).message); });
    return () => { live = false; };
  }, [projectId]);

  // Something else on the page wrote to the ledger (a payment recorded in the Payment step): read it again.
  useEffect(() => { if (reload) queueMicrotask(() => void load()); }, [reload, load]);
  // The project page reads the agreement for its Payment step and stage tracker.
  useEffect(() => { if (view) onView?.(view); }, [view, onView]);
  // UX-C20: the Payment step also needs to know when the ledger never loaded (its own error stays in this panel).
  useEffect(() => { if (!view) onLoadError?.(error); }, [view, error, onLoadError]);
  // A "Record change order" press elsewhere on the page (or on a Projects card) opens the form once per press,
  // unless another form with typed input is open.
  useEffect(() => {
    if (!openChangeOrder || handledSignal.current === openChangeOrder || !view?.baseline || !view.agreement || view.change_orders_wait || dirty.current) return;
    handledSignal.current = openChangeOrder;
    queueMicrotask(() => { opener.current = document.activeElement as HTMLElement | null; setCoSeed({}); setForm('change_order'); setError(''); setNotice(''); requestAnimationFrame(() => formArea.current?.scrollIntoView?.({block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'})); focusFirstField(formArea.current); });
  }, [openChangeOrder, view]);

  async function submit(kind: string, payload: unknown, requestId?: string) {
    if (busy) return false;
    if (!view?.baseline) { setError(view?.reason || 'The ledger opens once the client approves the latest version.'); return false; }
    const signature=JSON.stringify({kind,baseline_version:view.baseline.version,payload});
    if(pendingWrite.current?.signature!==signature)pendingWrite.current={signature,id:requestId??crypto.randomUUID()};
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await api(`/api/scopes/${projectId}/ledger`, post({kind, baseline_version: view.baseline.version, payload, request_id:pendingWrite.current.id}));
      pendingWrite.current=null;
      dirty.current = false;
      setView(result); setForm(null); restoreFocus(opener.current, toolbar.current?.querySelector('button'));
      if (kind === 'change_order') setNoticesAt(n => n + 1);
      setNotice(kind === 'change_order' ? `${(payload as ChangeOrder).title} is on ${who}’s link to approve${result.withdrawn ? `. It replaces CO-${result.withdrawn}` : ''}.` : kind === 'request_answer' ? `Answered. ${who} sees it on their link.` : 'Recorded on the ledger.');
      return true;
    } catch (e) { setError((e as Error).message); return false; } finally { setBusy(false); }
  }

  // AGR-05: the delivery goes through the acceptance route, which writes the signed entry and the dates invoicing reads.
  async function deliver(p: {delivered_on: string; milestone_id: string | null; evidence: string}) {
    if (busy) return false;
    setBusy(true); setError(''); setNotice('');
    try {
      await api(`/api/scopes/${projectId}/acceptance`, post(p));
      dirty.current = false; setForm(null); restoreFocus(opener.current, toolbar.current?.querySelector('button'));
      await load(); setNotice('Delivery recorded. Your client can accept it, or say what is missing, on their review link.');
      return true;
    } catch (e) { setError((e as Error).message); return false; } finally { setBusy(false); }
  }

  // LT-08: one fast, idempotent request; the UI updates before the server answers and rolls back on failure.
  async function withdraw(seq: number) {
    if (withdrawInflight.current.has(seq) || !view?.baseline) return;
    withdrawInflight.current.add(seq);
    setWithdrawing(w => [...w, seq]); setError(''); setNotice('');
    try {
      const result = await api(`/api/scopes/${projectId}/ledger`, post({kind: 'settle', baseline_version: view.baseline.version, payload: {ref_seq: seq, outcome: 'withdrawn'}}));
      setView(result); setNotice(`CO-${seq} withdrawn.`);
    } catch (e) { setError((e as Error).message); } finally { withdrawInflight.current.delete(seq); setWithdrawing(w => w.filter(x => x !== seq)); }
  }

  const fullOrder = (seed: CoPrefill): ChangeOrder => ({title: '', reason: '', request_quote: '', add_items: [], remove_item_ids: [], fee_delta: 0, days_delta: 0, revisions_delta: 0, ...seed});
  if (!view) return <section className="ledger section-gap"><h4 className="h-sub">Agreement ledger</h4>{error ? <p className="error" role="alert">{error}</p> : <Skeleton lines={3} cards={1} label="Loading ledger…" />}</section>;
  const a = view.agreement, base = view.baseline?.content;
  const cur = a?.currency ?? 'USD';
  const own = view.baseline ? view.entries.filter(e => e.baseline_version === view.baseline!.version) : [];
  const waitingCos = a?.change_orders.filter(c => c.status === 'proposed') ?? [];
  // The answer is on the record too, but this is where the next move is made: offer something else, or let it go.
  const refusedCos = (a?.change_orders ?? []).filter((c, _, all) => c.status === 'declined' && !all.some(x => x.seq > c.seq && x.title === c.title)).slice(-3).reverse();
  const items = base ? [...(a?.items ?? []), ...(a?.removed ?? [])] : [];
  const deliveries = deliveriesOf(own);
  // Toolbar buttons only open or switch forms; they never close one or discard typed input (see lib/ledger-form.ts).
  const discard = () => confirm({title: 'Discard the form you started?', body: 'Nothing from it has been recorded.', confirmLabel: 'Discard', cancelLabel: 'Keep editing', danger: true});
  const openForm = async (f: Exclude<Form, null>, seed: CoPrefill = {}) => {
    const from = document.activeElement as HTMLElement | null;
    const reseed = Object.keys(seed).length > 0;
    // Ask first (asynchronously) only when the switch would throw typed input away; nextForm keeps the rule.
    const ok = form && dirty.current && (form !== f || reseed) ? await discard() : true;
    const next = nextForm(form, f, {dirty: dirty.current, reseed, confirmDiscard: () => ok});
    if (next.reset) { opener.current = from; setCoSeed(seed); setForm(next.form); dirty.current = false; setError(''); setNotice(''); }
    requestAnimationFrame(() => formArea.current?.scrollIntoView?.({block: 'nearest', behavior: 'smooth'}));
    if (next.form) focusFirstField(formArea.current);
  };
  const closeForm = async () => {
    if (dirty.current && !(await discard())) return;
    dirty.current = false; setForm(null); setError('');
    restoreFocus(opener.current, toolbar.current?.querySelector('button'));
  };
  const toggle = (f: Exclude<Form, null>) => 'secondary' + (form === f ? ' selected' : '');

  return (
    <section className="ledger section-gap">
      {!view.open && <p className="muted-box">{view.reason}</p>}
      {a && base && (
        <>
          <ChangeDesk projectId={projectId} scope={base} agreement={a} requests={requestsOf(own)} who={who} busy={busy} ai={ai} wait={view.change_orders_wait}
            onPropose={co => submit('change_order', fullOrder(co as CoPrefill))} onAnswer={(seq, answer, note) => submit('request_answer', {request_seq: seq, answer, note})}
            onMore={co => void openForm('change_order', co as CoPrefill)} onLogRound={note => { /* U1: a revision round is a permanent signed entry: always open the form to review it first */ setRoundNote(note); void openForm('revision_round'); }} />
          {waitingCos.length > 0 && <ul className="receipt-list waiting-cos" aria-label={`Waiting for ${who}`} data-testid="waiting-cos">{waitingCos.map(co => <li key={co.seq}>
            <span><strong>{co.title}</strong> · {coSummary({...co, add_items: []}, cur, a.items) || coSummary(co, cur, a.items)}<span className="fine block">Waiting for {who}{reviewUrl && <> on <a className="help-link" href={reviewUrl} target="_blank" rel="noreferrer">their link</a></>} · CO-{co.seq}</span>{!withdrawing.includes(co.seq) && clientNotice(co.seq)}</span>
            {withdrawing.includes(co.seq) ? <span className="quiet">Withdrawing…</span> : <span className="actions">
              <button className="link-button" disabled={busy} onClick={() => openForm('change_order', {title: co.title, reason: co.reason, request_quote: co.request_quote, add_items: co.add_items, remove_item_ids: co.remove_item_ids, fee_delta: co.fee_delta, days_delta: co.days_delta, revisions_delta: co.revisions_delta, ...(co.bank_delta ? {bank_delta: co.bank_delta} : {}), ...(co.request_seq ? {request_seq: co.request_seq} : {}), revises: co.seq})}>Revise<span className="sr-only"> CO-{co.seq}</span></button>
              <button className="link-button" onClick={async () => { if (await confirm({title: `Withdraw CO-${co.seq}?`, body: co.title, consequence: 'The client will no longer be able to approve it. The withdrawal stays on the signed record.', confirmLabel: `Withdraw CO-${co.seq}`, cancelLabel: 'Keep it', danger: true})) void withdraw(co.seq); }}>Withdraw<span className="sr-only"> CO-{co.seq}</span></button>
            </span>}
          </li>)}</ul>}
          {refusedCos.length > 0 && <ul className="receipt-list waiting-cos" aria-label={`${who} said no`} data-testid="refused-cos">{refusedCos.map(co => <li key={co.seq}>
            <span><strong>{co.title}</strong> · {coSummary({...co, add_items: []}, cur, a.items) || coSummary(co, cur, a.items)}<span className="fine block">{who} said no{co.comment ? `: “${co.comment}”` : '.'} The agreement stays as it was. · CO-{co.seq}</span></span>
            {!view.change_orders_wait && <span className="actions"><button className="link-button" disabled={busy} onClick={() => openForm('change_order', {title: co.title, reason: co.reason, request_quote: co.request_quote, add_items: co.add_items, remove_item_ids: co.remove_item_ids, fee_delta: co.fee_delta, days_delta: co.days_delta, revisions_delta: co.revisions_delta, ...(co.bank_delta ? {bank_delta: co.bank_delta} : {})})}>Change and send again</button></span>}
          </li>)}</ul>}
          <h4 className="h-sub section-gap">The agreement now</h4>
          <div className="agreement-grid">
            <div><span>{a.months ? 'Monthly fee' : 'Current fee'}</span><strong className="money-fig">{formatMoney(a.months ? a.fee_base : a.fee, cur)}</strong>{!a.months && a.fee !== a.fee_base && <em>was {formatMoney(a.fee_base, cur)}</em>}</div>
            <div><span>Delivery</span><strong>{formatDay(a.due) || 'Not set'}</strong>{a.days_shift !== 0 && <em>{a.days_shift > 0 ? '+' : ''}{a.days_shift} days{a.due_base ? ` from ${formatDay(a.due_base)}` : ''}</em>}</div>
            <div><span>Revision rounds</span><strong className={a.rounds_over ? 'over' : ''}>{a.revisions_used} / {a.revisions_allowed}</strong><meter aria-label="Revision rounds used" aria-valuetext={`${a.revisions_used} of ${a.revisions_allowed}`} min={0} max={Math.max(1, a.revisions_allowed)} className={a.rounds_over || a.revisions_used >= a.revisions_allowed ? 'over' : undefined} value={Math.min(a.revisions_used, Math.max(1, a.revisions_allowed))} /></div>
            {a.bank && <div><span>Revision {a.bank.unit === 'hours' ? 'hours' : 'budget'}</span><strong className={(a.bank.over ? 'over ' : '') + (a.bank.unit === 'hours' ? '' : 'money-fig money-pair')}>{a.bank.unit === 'hours' ? `${a.bank.used}h / ${a.bank.allowed}h` : `${formatMoney(a.bank.used, cur)} / ${formatMoney(a.bank.allowed, cur)}`}</strong><meter aria-label={`Revision ${a.bank.unit === 'hours' ? 'hours' : 'budget'} used`} aria-valuetext={a.bank.unit === 'hours' ? `${a.bank.used} of ${a.bank.allowed} hours` : `${formatMoney(a.bank.used, cur)} of ${formatMoney(a.bank.allowed, cur)}`} min={0} max={Math.max(1, a.bank.allowed)} className={a.bank.over || a.bank.left === 0 ? 'over' : undefined} value={Math.min(a.bank.used, Math.max(1, a.bank.allowed))} />{a.bank.over > 0 && <em>{a.bank.unit === 'hours' ? `${a.bank.over}h over` : `${formatMoney(a.bank.over, cur)} over`}{a.bank.overage_value > 0 ? ` · ${formatMoney(a.bank.overage_value, cur)} billable` : ''}</em>}</div>}
            {a.goodwill.length > 0 && <div><span>Goodwill absorbed</span><strong className="money-fig">{formatMoney(a.goodwill_value, cur)}</strong>{a.goodwill_hours > 0 && <em>{a.goodwill_hours}h unbilled</em>}</div>}
          </div>
          {a.bank && a.bank.left === 0 && (
            <div className="muted-box warn-box">
              {a.bank.over ? `The revision ${a.bank.unit === 'hours' ? 'hours are' : 'budget is'} overdrawn by ${a.bank.unit === 'hours' ? a.bank.over + 'h' : formatMoney(a.bank.over, cur)}${a.bank.overage_value ? `, ${formatMoney(a.bank.overage_value, cur)} at the agreed overage rate` : ''}.` : `The revision ${a.bank.unit === 'hours' ? 'hours are' : 'budget is'} used up.`}
              <div className="actions gap-top"><button className="secondary" onClick={() => openForm('change_order', {title: a.bank!.unit === 'hours' ? 'Top up revision hours' : 'Top up revision budget', reason: 'The revision bank in the approved scope is used up.', bank_delta: a.bank!.unit === 'hours' ? 5 : 0, fee_delta: a.bank!.overage_value || 0})}>Draft a top-up change order</button></div>
            </div>
          )}
          {a.revisions_used >= a.revisions_allowed && !a.bank && (
            <div className="muted-box warn-box">
              {a.rounds_over ? `${a.rounds_over} round${a.rounds_over > 1 ? 's' : ''} over the allowance.` : 'The included revision rounds are used up.'} The next round of feedback is new work.
              <div className="actions gap-top"><button className="secondary" onClick={() => openForm('change_order', {title: 'Additional revision round', reason: 'All included revision rounds have been used.', revisions_delta: 1})}>Draft a change order for an extra round</button></div>
            </div>
          )}
          {base.engagement === 'retainer' && base.retainer && <RetainerPanel projectId={projectId} items={a.items} onChanged={() => { void load(); onMoney?.(); }} />}
          {view.superseding && <p className="muted-box" role="note" data-testid="ledger-superseding">{view.change_orders_wait ? `Version ${view.baseline!.version} still applies. ${view.change_orders_wait}` : `Your client did not approve version ${view.superseding.version}, so version ${view.baseline!.version} still applies.`}</p>}
          {deliveries.length > 0 && <ul className="receipt-list section-gap" aria-label="Deliveries" data-testid="owner-deliveries">{deliveries.map(d => <li key={d.seq}>
            <span><strong>{base.milestones?.find(m => m.id === d.milestone_id)?.title ?? 'Delivery'}</strong> · {formatDay(d.delivered)}{d.state === 'objected' && <span className="quiet"> · “{d.reason}”</span>}</span>
            <span className={d.state === 'accepted' ? 'ok-text' : d.state === 'objected' ? 'warn-text' : 'quiet'}>{d.state === 'accepted' ? `Accepted by ${d.by}, ${formatDay(d.on)}` : d.state === 'objected' ? `Not accepted by ${d.by}, ${formatDay(d.on)}` : d.state === 'recorded' ? `You recorded acceptance on ${formatDay(d.on)}; your client can still answer` : 'Waiting for your client'}</span>
          </li>)}</ul>}
          <div className="actions section-gap" ref={toolbar}>
            <button type="button" className={toggle('delivery')} aria-pressed={form === 'delivery'} disabled={busy} onClick={() => openForm('delivery')}><PackageCheck size={16} />Record a delivery</button>
          </div>
          <details className="disclosure more-to-record">
            <summary>Record something else <span className="quiet">· a round of changes, something they sent, work you did for free</span></summary>
            <div className="actions">
              <button type="button" className={toggle('revision_round')} aria-pressed={form === 'revision_round'} disabled={busy} onClick={() => openForm('revision_round')}><RotateCcw size={16} />Revision round</button>
              {!!base.client_inputs?.length && <button type="button" className={toggle('client_input')} aria-pressed={form === 'client_input'} disabled={busy} onClick={() => openForm('client_input')}><Inbox size={16} />Client input received</button>}
              <button type="button" className={toggle('goodwill')} aria-pressed={form === 'goodwill'} disabled={busy} onClick={() => openForm('goodwill')}><Gift size={16} />Goodwill</button>
              <button type="button" className={toggle('change_order')} aria-pressed={form === 'change_order'} disabled={busy || !!view.change_orders_wait} onClick={() => openForm('change_order')}><FilePlus2 size={16} />Change order</button>
            </div>
          </details>
          <div ref={formArea}>
            {form === 'change_order' && <ChangeOrderForm key={JSON.stringify(coSeed)} seed={coSeed} agreement={a} scope={base} projectId={projectId} busy={busy} error={error} onInvalid={setError} onDirty={setDirty} onSubmit={(p, id) => submit('change_order', p, id)} onCancel={closeForm} />}
            {form === 'revision_round' && <RoundForm key={roundNote} busy={busy} error={error} used={a.revisions_used} allowed={a.revisions_allowed} bank={a.bank} currency={cur} seedNote={roundNote} onDirty={setDirty} onSubmit={p => submit('revision_round', p)} onCancel={closeForm} />}
            {form === 'client_input' && <InputForm busy={busy} error={error} inputs={(base.client_inputs ?? []).filter(i => !a.delays.some(d => d.input_id === i.id))} onDirty={setDirty} onSubmit={p => submit('client_input', p)} onCancel={closeForm} />}
            {form === 'delivery' && <DeliveryForm busy={busy} error={error} milestones={base.milestones ?? []} onDirty={setDirty} onSubmit={deliver} onCancel={closeForm} />}
            {form === 'goodwill' && <GoodwillForm busy={busy} error={error} currency={cur} onDirty={setDirty} onSubmit={p => submit('goodwill', p)} onCancel={closeForm} />}
          </div>
        </>
      )}
      {error && !form && <p className="error" role="alert">{error}</p>}
      {notice && <p className="muted-box" role="status">{notice}</p>}
      {record && (view.open || !view.chain.intact || view.chain.count > 0) && <>
      <div className="small-title section-gap">
        <h4 className="h-sub">Signed record</h4>
        <span className="actions">
          {view.chain.intact
            ? view.chain.count > 0 && <span className="chain ok" title={`Chain head ${view.chain.head}`}><ShieldCheck size={14} />{view.chain.count} {view.chain.count === 1 ? 'entry' : 'entries'} · {view.chain.head.slice(0, 8)}</span>
            : <span className="chain bad"><ShieldAlert size={14} />Record check failed at entry {view.chain.at}</span>}
          <button className="icon" aria-label="Refresh the record" disabled={refreshing} aria-busy={refreshing || undefined} onClick={async () => { setRefreshing(true); try { await load(); } finally { setRefreshing(false); } }}><RefreshCw size={14} className={refreshing ? 'spin' : undefined} /></button>
        </span>
      </div>
        {view.entries.length === 0 && view.open && <p className="fine empty-ledger">Nothing after the approval yet. Changes, deliveries and payments appear here, each one signed.</p>}
        {view.entries.length > 0 && <ol className="timeline">
          {[...view.entries].reverse().slice(0, allEntries ? undefined : SHOWN_ENTRIES).map(e => {
            const found = a?.change_orders.find(c => c.seq === e.seq);
            const co = found && withdrawing.includes(found.seq) ? {...found, status: 'withdrawn' as const} : found;
            const stale = view.baseline && e.baseline_version !== view.baseline.version;
            return (
              <li key={e.seq} className={'kind-' + e.kind}>
                <div className="small-title">
                  <span>{describeEntry(e, cur, items, base?.client_inputs ?? [])}</span>
                  {co && <span className={'tag status-' + (co.status === 'proposed' ? 'pending' : co.status === 'approved' ? 'approved' : 'changes_requested')}>{label(co.status)}</span>}
                </div>
                <span className="fine">Entry {e.seq} · {formatInZone(e.created, timeZone)} · {e.actor === 'client' ? 'client' : e.actor === 'system' ? 'ContractLock (Razorpay)' : 'you'}{stale || !view.baseline ? ` · on version ${e.baseline_version}` : ''}</span>
              </li>
            );
          })}
        </ol>}
        {view.entries.length > SHOWN_ENTRIES && <button type="button" className="link-button" aria-expanded={allEntries} onClick={() => setAllEntries(v => !v)}>{allEntries ? 'Show the latest only' : `Show all ${view.entries.length} entries`}</button>}
      </>}
      {confirmDialog}
    </section>
  );
}

/** UX-C34: a change shown with its sign (+₹6,000, −3 days, no change). */
function signed(n: number, fmt: (abs: number) => string) {
  return n === 0 ? 'No change' : (n > 0 ? '+' : '−') + fmt(Math.abs(n));
}

function InlineError({error}: {error: string}) {
  return error ? <p className="error" role="alert">{error}</p> : null;
}

function ChangeOrderForm({seed, agreement, scope, projectId, busy, error, onInvalid, onDirty, onSubmit, onCancel}: {seed: CoPrefill; agreement: Agreement; scope: Scope; projectId: string; busy: boolean; error: string; onInvalid: (message: string) => void; onDirty: (dirty: boolean) => void; onSubmit: (p: ChangeOrder, requestId: string) => Promise<boolean>; onCancel: () => void}) {
  const [title, setTitle] = useState(seed.title ?? '');
  const [reason, setReason] = useState(seed.reason ?? '');
  const [quote, setQuote] = useState(seed.request_quote ?? '');
  const [add, setAdd] = useState<Item[]>(seed.add_items ?? []);
  const [remove, setRemove] = useState<string[]>(seed.remove_item_ids ?? []);
  const [rateCard, setRateCard] = useState<ChangeOrder['rate_card']>(seed.rate_card);
  const [fee, setFee] = useState(String(seed.fee_delta ?? 0));
  const [days, setDays] = useState(String(seed.days_delta ?? 0));
  const [rounds, setRounds] = useState(String(seed.revisions_delta ?? 0));
  const [bankDelta, setBankDelta] = useState(String(seed.bank_delta ?? 0));
  // One id per drafted change order, so a retried submit cannot record it twice.
  const [requestId] = useState(() => crypto.randomUUID());
  const cur = agreement.currency;
  const payload: ChangeOrder = {title, reason, request_quote: quote, add_items: add, remove_item_ids: remove, fee_delta: Number(fee) || 0, days_delta: Math.round(Number(days) || 0), revisions_delta: Math.round(Number(rounds) || 0), ...(agreement.bank && Number(bankDelta) ? {bank_delta: Number(bankDelta)} : {}), ...(seed.revises ? {revises: seed.revises} : {}), ...(seed.request_seq ? {request_seq: seed.request_seq} : {}), ...(rateCard ? {rate_card: rateCard} : {})};
  const nudges = changeOrderNudges(payload);
  const itemTotal = itemsTotal(add, cur).total; // R4-02: qty × unit_price lines count like on the client page
  const fingerprint = JSON.stringify(payload);
  const [initial] = useState(fingerprint);
  useEffect(() => { onDirty(fingerprint !== initial); }, [fingerprint, initial, onDirty]);
  function record() {
    const problems = changeOrderProblems(payload);
    if (problems.length) { onInvalid(problems.join(' · ')); return; }
    void onSubmit(payload, requestId);
  }
  return (
    <form className="ledger-form" aria-label={seed.revises ? `Revise CO-${seed.revises}` : 'New change order'} onSubmit={e => { e.preventDefault(); record(); }}>
      {seed.revises && <p className="muted-box">Recording this withdraws CO-{seed.revises} and proposes the revised change order in its place, in one step.</p>}
      <RateCardPicker currency={agreement.currency} projectId={projectId} onPick={draft => { setTitle(draft.title); setReason(r => r || draft.reason); setAdd(a => [...a, ...draft.add_items]); setFee(f => String(Math.round(((Number(f) || 0) + draft.fee_delta) * 100) / 100)); setRateCard(draft.rate_card); }} />
      <label>Change order title<input required minLength={3} maxLength={160} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Instagram templates" /></label>
      <label>Client’s request, in their words <span className="quiet">· optional</span><textarea rows={2} maxLength={2000} value={quote} onChange={e => setQuote(e.target.value)} /></label>
      <label>Why this is a change <span className="quiet">· optional</span><input maxLength={2000} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Social templates are listed as outside this scope" /></label>
      <ItemsEditor items={add} currency={cur} onChange={setAdd} />
      {agreement.items.length > 0 && (
        <fieldset className="items"><legend>Remove from the agreement</legend>
          {agreement.items.map(i => (
            <label key={i.id} className="check-row"><input type="checkbox" checked={remove.includes(i.id)} onChange={e => setRemove(r => e.target.checked ? [...r, i.id] : r.filter(x => x !== i.id))} />{i.title}{i.source !== 'baseline' && <span className="quiet"> (CO-{i.source})</span>}</label>
          ))}
        </fieldset>
      )}
      <div className="three-col">
        <label>Fee change ({cur})<input type="number" step={amountStep(cur)} aria-describedby="co-minus-hint" value={fee} onChange={e => setFee(e.target.value)} /><span className="fine block">{signed(Number(fee) || 0, v => formatMoney(v, cur))}</span></label>
        <label>Schedule change (days)<input type="number" step="1" aria-describedby="co-minus-hint" value={days} onChange={e => setDays(e.target.value)} /><span className="fine block">{signed(Math.round(Number(days) || 0), v => `${v} day${v === 1 ? '' : 's'}`)}</span></label>
        <label>Revision rounds change<input type="number" step="1" aria-describedby="co-minus-hint" value={rounds} onChange={e => setRounds(e.target.value)} /><span className="fine block">{signed(Math.round(Number(rounds) || 0), v => `${v} round${v === 1 ? '' : 's'}`)}</span></label>
      </div>
      <p id="co-minus-hint" className="fine pull-up">Use a minus for a reduction, e.g. −3 days or a lower fee.</p>
      {agreement.bank && <label>Revision {agreement.bank.unit === 'hours' ? 'hours added' : `budget added (${cur})`} <span className="quiet">· {agreement.bank.left} left now</span><input type="number" step={agreement.bank.unit === 'hours' ? '0.25' : '0.01'} value={bankDelta} onChange={e => setBankDelta(e.target.value)} /></label>}
      {itemTotal > 0 && Number(fee) !== itemTotal && <p className="fine">Added deliverables are priced at {formatMoney(itemTotal, cur)}. <button type="button" className="link-button" onClick={() => setFee(String(itemTotal))}>Use as fee change</button></p>}
      {nudges.map(n => <p key={n} className="muted-box warn-box" role="note">{n}</p>)}
      <p className="muted-box">Client will see: <strong>{title || 'Untitled'}</strong>{coSummary(payload, cur, agreement.items) ? ' · ' + coSummary(payload, cur, agreement.items) : ''}. New fee {formatMoney(agreement.fee + payload.fee_delta, cur)}{scope.tax_pct ? ` + ${scope.tax_label || 'Tax'} ${scope.tax_pct}% = ${formatMoney(Math.round((agreement.fee + payload.fee_delta) * (100 + scope.tax_pct)) / 100, cur)}` : ''}.</p>
      <InlineError error={error} />
      <div className="actions"><button type="submit" className="primary" disabled={busy}>{busy ? 'Saving…' : seed.revises ? `Record revision of CO-${seed.revises}` : 'Record for client review'}</button><button type="button" className="secondary" disabled={busy} onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

function RoundForm({busy, error, used, allowed, bank, currency, seedNote, onDirty, onSubmit, onCancel}: {busy: boolean; error: string; used: number; allowed: number; bank: Agreement['bank']; currency: string; seedNote: string; onDirty: (dirty: boolean) => void; onSubmit: (p: unknown) => Promise<boolean>; onCancel: () => void}) {
  const [initialDate] = useState(today);
  const [date, setDate] = useState(initialDate);
  const [note, setNote] = useState(seedNote);
  const [spent, setSpent] = useState('');
  // U2: typed input is guarded by the "discard?" dialog like the other forms.
  const typed = date !== initialDate || note !== seedNote || !!spent;
  useEffect(() => { onDirty(typed); }, [typed, onDirty]);
  return (
    <form className="ledger-form" onSubmit={e => { e.preventDefault(); void onSubmit({feedback_date: date, note, ...(bank ? {used: Number(spent) || 0} : {})}); }}>
      {bank
        ? <p className="fine">{bank.unit === 'hours' ? `${bank.left}h of ${bank.allowed}h` : `${formatMoney(bank.left, currency)} of ${formatMoney(bank.allowed, currency)}`} left in the revision bank.</p>
        : <p className="fine">This will be round {used + 1} of {allowed} included.{used + 1 > allowed ? ' It is over the allowance, so consider a change order instead.' : ''}</p>}
      {bank && <label>{bank.unit === 'hours' ? 'Hours this round took' : `Cost of this round (${currency})`}<input type="number" required min={0} step={bank.unit === 'hours' ? '0.25' : amountStep(currency)} value={spent} onChange={e => setSpent(e.target.value)} /></label>}
      <div className="two-col"><label>Feedback received<input type="date" required value={date} onChange={e => setDate(e.target.value)} /></label><label>Note <span className="quiet">· optional</span><input maxLength={2000} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Logo colour feedback" /></label></div>
      <InlineError error={error} />
      <div className="actions"><button type="submit" className="primary" disabled={busy}>Log revision round</button><button type="button" className="secondary" disabled={busy} onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

function InputForm({busy, error, inputs, onDirty, onSubmit, onCancel}: {busy: boolean; error: string; inputs: {id: string; title: string; due: string}[]; onDirty: (dirty: boolean) => void; onSubmit: (p: unknown) => Promise<boolean>; onCancel: () => void}) {
  const [initialId] = useState(inputs[0]?.id ?? '');
  const [initialDate] = useState(today);
  const [id, setId] = useState(initialId);
  const [date, setDate] = useState(initialDate);
  const [shift, setShift] = useState(true);
  const [note, setNote] = useState('');
  // U2: typed input is guarded by the "discard?" dialog like the other forms.
  const typed = id !== initialId || date !== initialDate || !shift || !!note;
  useEffect(() => { onDirty(typed); }, [typed, onDirty]);
  const chosen = inputs.find(i => i.id === id);
  const late = chosen?.due && date > chosen.due ? Math.round((Date.parse(date) - Date.parse(chosen.due)) / 86400000) : 0;
  if (!inputs.length) return <p className="fine">Every client input has been recorded.</p>;
  return (
    <form className="ledger-form" onSubmit={e => { e.preventDefault(); void onSubmit({input_id: id, received: date, shift, note}); }}>
      <div className="two-col">
        <label>What arrived<select value={id} onChange={e => setId(e.target.value)}>{inputs.map(i => <option key={i.id} value={i.id}>{i.title}{i.due ? ` (due ${formatDay(i.due)})` : ''}</option>)}</select></label>
        <label>Received on<input type="date" required value={date} onChange={e => setDate(e.target.value)} /></label>
      </div>
      {late > 0 && <label className="check-row"><input type="checkbox" checked={shift} onChange={e => setShift(e.target.checked)} />{late} day{late > 1 ? 's' : ''} late: move the delivery date by the same amount</label>}
      <label>Note <span className="quiet">· optional</span><input maxLength={2000} value={note} onChange={e => setNote(e.target.value)} /></label>
      <InlineError error={error} />
      <div className="actions"><button type="submit" className="primary" disabled={busy}>Record</button><button type="button" className="secondary" disabled={busy} onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

function DeliveryForm({busy, error, milestones, onDirty, onSubmit, onCancel}: {busy: boolean; error: string; milestones: {id: string; title: string}[]; onDirty: (dirty: boolean) => void; onSubmit: (p: {delivered_on: string; milestone_id: string | null; evidence: string}) => Promise<boolean>; onCancel: () => void}) {
  const [initialDate] = useState(today);
  const [date, setDate] = useState(initialDate);
  const [milestone, setMilestone] = useState('');
  const [note, setNote] = useState('');
  const typed = date !== initialDate || !!milestone || !!note;
  useEffect(() => { onDirty(typed); }, [typed, onDirty]);
  return (
    <form className="ledger-form" aria-label="Record a delivery" onSubmit={e => { e.preventDefault(); void onSubmit({delivered_on: date, milestone_id: milestone || null, evidence: note}); }}>
      <p className="fine">This records that you handed the work over. Your client then accepts it, or says what is missing, on their review link.</p>
      <div className="two-col">
        <label>Delivered on<input type="date" required max={initialDate} value={date} onChange={e => setDate(e.target.value)} /></label>
        {milestones.length > 0 && <label>What was delivered<select value={milestone} onChange={e => setMilestone(e.target.value)}><option value="">The whole project</option>{milestones.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}</select></label>}
      </div>
      <label>Note for the client <span className="quiet">· optional</span><input maxLength={1000} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Final files in the shared folder" /></label>
      <InlineError error={error} />
      <div className="actions"><button type="submit" className="primary" disabled={busy}>Record delivery</button><button type="button" className="secondary" disabled={busy} onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

function GoodwillForm({busy, error, currency, onDirty, onSubmit, onCancel}: {busy: boolean; error: string; currency: string; onDirty: (dirty: boolean) => void; onSubmit: (p: unknown) => Promise<boolean>; onCancel: () => void}) {
  const [title, setTitle] = useState('');
  const [value, setValue] = useState('');
  const [hours, setHours] = useState('');
  const [note, setNote] = useState('');
  const [visible, setVisible] = useState(true);
  const typed = !!(title || value || hours || note);
  useEffect(() => { onDirty(typed); }, [typed, onDirty]);
  return (
    <form className="ledger-form" onSubmit={e => { e.preventDefault(); void onSubmit({title, value: Number(value) || 0, hours: Number(hours) || 0, note, visible}); }}>
      <p className="fine">Work you did outside the scope without charging. Logging it makes the generosity visible, and gives you a basis for the next conversation about fees.</p>
      <label>What you did<input required minLength={3} maxLength={160} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Extra logo concept" /></label>
      <div className="two-col"><label>Value ({currency})<input type="number" min={0} step={amountStep(currency)} required value={value} onChange={e => setValue(e.target.value)} /></label><label>Hours <span className="quiet">· optional</span><input type="number" min={0} step="0.25" value={hours} onChange={e => setHours(e.target.value)} /></label></div>
      <label>Note <span className="quiet">· optional</span><input maxLength={2000} value={note} onChange={e => setNote(e.target.value)} /></label>
      <label className="check-row"><input type="checkbox" checked={visible} onChange={e => setVisible(e.target.checked)} />Show this to the client (unchecked entries stay private but still count in the record’s fingerprint)</label>
      <InlineError error={error} />
      <div className="actions"><button type="submit" className="primary" disabled={busy}>Log goodwill</button><button type="button" className="secondary" disabled={busy} onClick={onCancel}>Cancel</button></div>
    </form>
  );
}
