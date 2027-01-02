// Retainers with monthly quotas (SF-05, owner: WS-05). Pure and isomorphic: the workspace, the
// client page, the statement and the server all fold the same entries the same way.
//
// A retainer scope has `engagement: 'retainer'` and `retainer: {period, quotas, carry_over}`
// (lib/scope.ts). Its ledger records `period_open` (quotas granted, with any carried-over balance),
// `usage` (n units of a quota item) and `period_close` (the period's statement lines). Usage past
// a quota is billed through an automatically proposed change order that carries `overage`.
// The scope fee is the fee for one period.
import type {ChangeOrder, CoStatus, LedgerEntry, PeriodClose, PeriodOpen, Settle, Usage} from './ledger';
import {itemsOf, type Scope} from './scope';
import {sumMinor, toMinor} from './minor';
import {pctOfMinor} from './ledger-math';

export type RetainerLine = {item_id: string; title: string; unit: string; quota: number; carried: number; allowance: number; used: number; over: number; left: number; /** AGR-02: units of `left` the next month already counts as carried over, while this one is still open. */ moved?: number};
export type RetainerOverageCo = {seq: number; status: CoStatus; item_id: string; qty: number; fee_delta: number; usage_seq: number};
export type RetainerPeriod = {period: string; starts: string; ends: string; open_seq: number; closed_seq: number | null; lines: RetainerLine[]; overage_cos: RetainerOverageCo[]};
export type RetainerView = {period: 'monthly'; carry_over: 'none' | 'cap'; current: string | null; periods: RetainerPeriod[]};

const r4 = (n: number) => Math.round(n * 10000) / 10000;

/** AGR-01: the months started under the retainer versions a newer one replaced, and what was agreed for them. */
export type EarlierMonth = {version: number; carry_over: 'none' | 'cap'; /** The fee of the month in minor units, or null when that version was in another currency. */ fee_minor: number | null; /** The tax that version named. */ tax?: EarlierTax; period: RetainerPeriod};
export type EarlierTax = {label: string; pct: number};
export type EarlierRetainer = {months: EarlierMonth[]; /** Their approved change orders: each is charged once. */ changes_minor: number; /** The same by version, with its tax. */ changes?: {fee_minor: number; tax: EarlierTax}[]};
/** Those months as money: `at` lists how many were at which fee, oldest first. */
export type EarlierMoney = {months: number; fee_minor: number; at: {months: number; fee_minor: number}[]; /** The part of `fee_minor` agreed at another tax rate than the current version's, by rate. Only when there is any. */ taxed?: (EarlierTax & {fee_minor: number})[]};

/**
 * AGR-01: what the replaced versions add to the current one. A month both versions opened is one month, at the
 * newer fee; until the newer version opens its first month, that is the old one's month still open.
 * `pct`: the current version's tax rate. What was agreed at another rate keeps that one, as the client signed it.
 */
export function earlierMoney(state: RetainerView, earlier: EarlierRetainer, pct?: number): EarlierMoney {
  const last = earlier.months.at(-1)?.period, open = !state.periods.length && last?.closed_seq === null ? last.period : null;
  const at: EarlierMoney['at'] = [], taxed: NonNullable<EarlierMoney['taxed']> = [];
  const taxAt = (tax: EarlierTax | undefined, fee_minor: number) => {
    if (!tax || pct === undefined || tax.pct === pct || !fee_minor) return;
    const same = taxed.find(x => x.pct === tax.pct && x.label === tax.label);
    if (same) same.fee_minor += fee_minor; else taxed.push({...tax, fee_minor});
  };
  for (const m of earlier.months) {
    if (m.fee_minor === null || m.period.period === open || state.periods.some(p => p.period === m.period.period)) continue;
    taxAt(m.tax, m.fee_minor);
    const same = at.at(-1);
    if (same?.fee_minor === m.fee_minor) same.months++; else at.push({months: 1, fee_minor: m.fee_minor});
  }
  for (const c of earlier.changes ?? []) taxAt(c.tax, c.fee_minor);
  return {months: at.reduce((n, x) => n + x.months, 0), fee_minor: sumMinor([earlier.changes_minor, ...at.map(x => x.fee_minor * x.months)]), at, ...(taxed.length ? {taxed} : {})};
}
/** Why the current version cannot open `period` after what a replaced version recorded, or null. */
export function earlierBlocks(earlier: EarlierRetainer, period: string): string | null {
  const same = earlier.months.find(m => m.period.period === period);
  if (same) return same.period.closed_seq ? `Period ${period} is closed: it was closed under version ${same.version}.` : null;
  return earlier.months.some(m => m.period.period > period) ? 'A later period is already open.' : null;
}

/**
 * LEFT-4: a month before the one in which the client first approved a retainer cannot be started, because each month
 * started adds its fee. `since` is that approval's date in the project's zone. Months already on the record stay.
 */
export function beforeRetainer(period: string, since: string | null): string | null {
  return since && period < periodOf(since) ? `The client approved this retainer in ${periodOf(since)}, so ${period} cannot be started. Put work done before that in a change order.` : null;
}

/** The calendar month a date falls in ('2026-10-14' → '2026-10'). */
export function periodOf(date: string): string { return date.slice(0, 7); }
/** First and last day of a monthly period. */
export function periodBounds(period: string): {starts: string; ends: string} {
  const [y, m] = period.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {starts: `${period}-01`, ends: `${period}-${String(last).padStart(2, '0')}`};
}

type CoLike = ChangeOrder & {seq: number; status: CoStatus};

/** What the month after `from` still has unused of what it took from `item`, taken back (AGR-02). */
function takeBack(periods: RetainerPeriod[], from: number, item: string, want: number): number {
  const line = periods[from].lines.find(l => l.item_id === item), next = periods[from + 1], to = next?.lines.find(l => l.item_id === item);
  want = Math.min(want, line?.moved ?? 0);
  if (!line || !to || next.closed_seq !== null || want <= 0) return 0;
  const free = r4(to.left - (to.moved ?? 0));
  const got = r4(Math.min(want, free + (want > free ? takeBack(periods, from + 1, item, r4(want - free)) : 0)));
  to.carried = r4(to.carried - got); to.allowance = r4(to.allowance - got); to.left = r4(to.left - got);
  line.moved = r4(line.moved! - got);
  return got;
}
/** Counts `qty` against a month and returns how much of it is past the allowance. */
function spend(periods: RetainerPeriod[], at: number, item: string, qty: number): number {
  const line = periods[at].lines.find(l => l.item_id === item);
  if (!line) return 0;
  let free = r4(Math.max(0, line.left - (line.moved ?? 0)));
  if (qty > free) free = r4(free + takeBack(periods, at, item, r4(qty - free)));
  const over = r4(Math.max(0, qty - free));
  line.used = r4(line.used + qty);
  line.over = r4(line.over + over);
  line.left = r4(Math.max(0, line.allowance - line.used + line.over));
  if (!line.moved) delete line.moved;
  return over;
}

/** Folds the retainer entries of one baseline. `change_orders` are the folded change orders (for overage status). */
export function retainerState(baseline: Scope, entries: LedgerEntry[], change_orders: CoLike[] = []): RetainerView {
  const r = baseline.retainer!;
  const items = new Map(itemsOf(baseline).map(i => [i.id, i]));
  const periods: RetainerPeriod[] = [];
  const byKey = new Map<string, RetainerPeriod>();
  for (const e of entries) {
    if (!e.payload) continue;
    if (e.kind === 'period_open') {
      const p = e.payload as PeriodOpen;
      const view: RetainerPeriod = {
        period: p.period, starts: p.starts, ends: p.ends, open_seq: e.seq, closed_seq: null, overage_cos: [],
        lines: p.quotas.map(q => {
          const item = items.get(q.item_id);
          const allowance = r4(q.qty + q.carried);
          return {item_id: q.item_id, title: item?.title ?? q.item_id, unit: item?.unit ?? '', quota: q.qty, carried: q.carried, allowance, used: 0, over: 0, left: allowance};
        }),
      };
      // AGR-02: units carried from a month that is still open can be used once, in either month.
      const prev = periods.at(-1);
      if (prev && prev.closed_seq === null) for (const q of p.quotas) {
        const line = prev.lines.find(l => l.item_id === q.item_id);
        if (line?.left && q.carried > 0) line.moved = r4(Math.min(q.carried, line.left));
      }
      periods.push(view); byKey.set(p.period, view);
    } else if (e.kind === 'usage') {
      const u = e.payload as Usage;
      const at = periods.findIndex(p => p.period === u.period);
      if (at >= 0) spend(periods, at, u.item_id, u.qty);
    } else if (e.kind === 'period_close') {
      const c = e.payload as PeriodClose, view = byKey.get(c.period);
      if (!view) continue;
      view.closed_seq = e.seq;
      // A closed month reads as it was closed; nothing is taken from it or given to it any more.
      for (const l of view.lines) {
        const closed = c.lines.find(x => x.item_id === l.item_id);
        if (closed) Object.assign(l, {carried: closed.carried, allowance: r4(closed.quota + closed.carried), used: closed.used, over: closed.over, left: closed.carry_out});
        delete l.moved;
      }
    }
  }
  for (const co of change_orders) {
    if (!co.overage) continue;
    byKey.get(co.overage.period)?.overage_cos.push({seq: co.seq, status: co.status, item_id: co.overage.item_id, qty: co.overage.qty, fee_delta: co.fee_delta, usage_seq: co.overage.usage_seq});
  }
  return {period: r.period, carry_over: r.carry_over, current: periods.at(-1)?.period ?? null, periods};
}

/**
 * The quotas a new period grants, with the carry-over from the month before it. AGR-01: that month may be one of
 * a replaced version, and what such a version already gave out of this same month comes off (carried units first).
 */
export function openingQuotas(baseline: Scope, state: RetainerView, period: string, earlier: EarlierRetainer = {months: [], changes_minor: 0}): PeriodOpen['quotas'] {
  const r = baseline.retainer!;
  const own = state.periods.findLast(p => p.period < period), before = earlier.months.findLast(m => m.period.period < period);
  const previous = own && (!before || own.period >= before.period.period) ? own : before?.carry_over === 'cap' ? before.period : undefined;
  const same = earlier.months.find(m => m.period.period === period)?.period;
  return r.quotas.map(q => {
    const prev = previous?.lines.find(l => l.item_id === q.item_id), given = same?.lines.find(l => l.item_id === q.item_id);
    const carried = r.carry_over === 'cap' && prev ? r4(Math.min(prev.left, q.qty)) : 0;
    const spent = given ? r4(given.used - given.over) : 0;
    return {item_id: q.item_id, qty: r4(Math.max(0, q.qty - Math.max(0, spent - carried))), carried: r4(Math.max(0, carried - spent))};
  });
}

/** How many of `qty` new units go past the allowance (0 while within quota). One overage event per usage entry. */
export function overageOf(state: RetainerView, usage: Pick<Usage, 'period' | 'item_id' | 'qty'>): number {
  const periods = structuredClone(state.periods), at = periods.findIndex(p => p.period === usage.period);
  return at < 0 ? 0 : spend(periods, at, usage.item_id, usage.qty);
}

/** The lines a `period_close` entry records. */
export function closingLines(state: RetainerView, period: string): PeriodClose['lines'] {
  const p = state.periods.find(x => x.period === period);
  return (p?.lines ?? []).map(l => ({item_id: l.item_id, quota: l.quota, carried: l.carried, used: l.used, over: l.over, carry_out: l.left}));
}

export type RetainerStatement = {
  period: string; starts: string; ends: string; closed: boolean; currency: string;
  retainer_fee_minor: number;
  lines: (RetainerLine & {usage: {seq: number; date: string; qty: number; note: string}[]})[];
  overage: {seq: number; title: string; status: CoStatus; item_id: string; qty: number; fee_delta_minor: number}[];
  overage_approved_minor: number; overage_pending_minor: number;
  /** Other approved change orders with a price, on the month that was open when the client approved them. Left out when there are none. */
  changes?: {seq: number; title: string; fee_delta_minor: number}[];
  subtotal_minor: number;
  tax: {label: string; pct: number; amount_minor: number};
  total_incl_tax_minor: number;
};

/** The period a change order belongs to: the one open when it was approved, else the next one opened, else the last. */
function periodOfChange(periods: RetainerPeriod[], entries: LedgerEntry[], co: number): RetainerPeriod | undefined {
  const at = entries.find(e => e.kind === 'settle' && (e.payload as Settle | null)?.ref_seq === co)?.seq ?? co;
  return periods.find(p => p.closed_seq === null || p.closed_seq > at) ?? periods.at(-1);
}

/**
 * Monthly retainer statement data (SF-05; WS-03 renders it as a statement and invoice). The
 * subtotal is the period fee plus approved change orders (overage of the period, and any other change
 * approved while it was open), so the months together add up to the agreement; tax uses the scope's rate.
 */
export function retainerStatement(baseline: Scope, entries: LedgerEntry[], change_orders: CoLike[], period: string): RetainerStatement | null {
  if (baseline.engagement !== 'retainer' || !baseline.retainer) return null;
  const state = retainerState(baseline, entries, change_orders);
  const p = state.periods.find(x => x.period === period);
  if (!p) return null;
  const cur = baseline.currency;
  const usage = entries.filter(e => e.kind === 'usage' && e.payload && (e.payload as Usage).period === period);
  const overage = p.overage_cos.map(o => ({seq: o.seq, title: change_orders.find(c => c.seq === o.seq)?.title ?? `CO-${o.seq}`, status: o.status, item_id: o.item_id, qty: o.qty, fee_delta_minor: toMinor(o.fee_delta, cur)}));
  const approved = overage.filter(o => o.status === 'approved').reduce((s, o) => s + o.fee_delta_minor, 0);
  const pending = overage.filter(o => o.status === 'proposed').reduce((s, o) => s + o.fee_delta_minor, 0);
  const changes = change_orders.filter(c => c.status === 'approved' && !c.overage && c.fee_delta && periodOfChange(state.periods, entries, c.seq) === p)
    .map(c => ({seq: c.seq, title: c.title, fee_delta_minor: toMinor(c.fee_delta, cur)}));
  const fee = toMinor(baseline.fee, cur);
  const subtotal = sumMinor([fee, approved, ...changes.map(c => c.fee_delta_minor)]);
  const pct = baseline.tax_pct ?? 0;
  const tax = pct ? pctOfMinor(subtotal, pct) : 0;
  return {
    period: p.period, starts: p.starts, ends: p.ends, closed: p.closed_seq !== null, currency: cur,
    retainer_fee_minor: fee,
    lines: p.lines.map(l => ({...l, usage: usage.filter(e => (e.payload as Usage).item_id === l.item_id).map(e => { const u = e.payload as Usage; return {seq: e.seq, date: u.date, qty: u.qty, note: u.note}; })})),
    overage, overage_approved_minor: approved, overage_pending_minor: pending, ...(changes.length ? {changes} : {}),
    subtotal_minor: subtotal,
    tax: {label: baseline.tax_label || 'Tax', pct, amount_minor: tax},
    total_incl_tax_minor: subtotal + tax,
  };
}

/** "11/12 posts used" for counters. */
export function counterLabel(line: Pick<RetainerLine, 'used' | 'allowance' | 'title' | 'unit'>): string {
  return `${line.used}/${line.allowance} ${line.unit || line.title} used`;
}
