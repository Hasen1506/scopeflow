'use client';
import {toast} from '../toast';
import {api, post} from '../ui-core';
import {useAppLang} from '../components/app-lang-provider';
import {SIDE_STRINGS} from '@/lib/i18n/side-strings';
import {newId, type Scope} from '@/lib/scope';
import type {Agreement} from '@/lib/ledger';
import {KeptPanel} from './kept';
import {PointsPanel, type Carry} from './points';
import {useSide, type Side} from './use-side';
import type {Ws} from '../workspace/state';

/** The settled words go to the other side as a change; the agreement moves only when they say yes to that. */
async function carryOut(w: Ws, baseline_version: number, c: Carry) {
  const payload = {title: c.title, reason: '', request_quote: c.quote.slice(0, 2000), add_items: [{id: newId(), title: c.title, qty: 1, unit: '', price: c.fee >= 0 ? c.fee : null, acceptance: ''}], remove_item_ids: [], fee_delta: c.fee, days_delta: c.days, revisions_delta: 0, point_seq: c.point};
  try { await api(`/api/scopes/${w.active!.project_id}/ledger`, post({kind: 'change_order', baseline_version, payload, request_id: `point-${c.point}-${baseline_version}`})); w.setLedgerReload(n => n + 1); void w.loadOverview(); return true; }
  catch (e) { toast.error((e as Error).message); return false; }
}
/** What the workspace knows about the open project, in the words of the two panels. */
export function sideProps(w: Ws) {
  const active = w.active!, view = w.ledgerView, agreement: Agreement | null = view?.agreement ?? null;
  const link = active.revoked || w.archived || typeof location === 'undefined' ? null : `${location.origin}/review/${active.token}`;
  return {
    who: active.content.client, currency: active.content.currency, readonly: !!w.archived, link,
    carried: agreement?.change_orders ?? [],
    onChange: agreement && view?.baseline && !view.change_orders_wait ? (c: Carry) => carryOut(w, view.baseline!.version, c) : null,
    onDraft: agreement ? null : (c: Carry) => w.setDraft(d => withPoint(d, c)),
  };
}
/** A settled point as a line of the draft, with its price in the total. */
export const withPoint = (d: Scope, c: Carry): Scope => ({...d, fee: Math.max(0, d.fee + c.fee), items: [...(d.items ?? []), {id: newId(), title: c.title, qty: 1, unit: '', price: c.fee >= 0 ? c.fee : null, acceptance: c.quote.slice(0, 1000)}]});

/** The two panels under one heading: the old look's step. */
export function SideStep({w}: {w: Ws}) {
  const side = useSide(w.active!.project_id, w.ledgerReload);
  return <SideBody side={side} w={w} />;
}
function SideBody({side, w}: {side: Side; w: Ws}) {
  const {lang} = useAppLang(), t = SIDE_STRINGS[lang], p = sideProps(w), waiting = side.view?.points.filter(x => x.turn === 'owner' && x.state === 'open').length ?? 0;
  return (
    <section id="side-record" className="editor flow-step" aria-labelledby="h-side">
      <div className="step-head"><h3 id="h-side">{t.askTitle}</h3>{waiting > 0 && <span className="tag status-changes_requested">{waiting} · {t.yourTurn}</span>}</div>
      <PointsPanel side={side} {...p} />
      <div className="step-head section-gap"><h3>{t.keepTitle}</h3></div>
      <KeptPanel side={side} projectId={w.active!.project_id} who={p.who} readonly={p.readonly} />
    </section>
  );
}
