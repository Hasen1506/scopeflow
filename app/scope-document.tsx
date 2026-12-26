'use client';
import {Fragment, type ReactNode} from 'react';
import {taxWord} from '@/lib/i18n/entries';
import {Check, FileText} from 'lucide-react';
import {formatMoney, isMonthly, itemsOf, money, senderPays, type Scope} from '@/lib/scope';
import type {SheetNow} from './scope-sheet';
import {fxLine, itemPriceView, schedule, totals} from '@/lib/money';
import {formatDay} from '@/lib/time';
import {tEn, type Translate} from '@/lib/i18n';
import type {LineId} from '@/lib/write-asks';

// The scope as both sides read it: the owner's live sheet, the client's page and a countersigner's page are this
// one component (WS-07, WS-09). The labels follow the reader's language (SF-09); everything the creator wrote and
// every amount is shown exactly as written. With `now` it is the agreement as it stands, changes included; the
// deposit and the payment schedule stay the ones that were signed, and the changes are billed on their own (M9).
// With `line` the writer changes it in place (app/look/write-page.tsx): each line is handed over with its name, and so is
// a line that is not there yet (null). Without it, nothing about the sheet is different.
export type SheetLine = (id: LineId, shown: ReactNode) => ReactNode;
const asIs: SheetLine = (_id, shown) => shown;
export function ScopeDocument({scope, version = 1, status = 'pending', t = tEn, now = null, line, heading: Title = 'h1'}: {scope: Scope; version?: number; status?: string; t?: Translate; now?: SheetNow | null; line?: SheetLine; /** The client's page has the title as its one level-one heading (L17). */ heading?: 'h1' | 'h2'}) {
  const tt = totals(scope), signed = totals(now?.signed ?? scope), plan = schedule(now?.signed ?? scope, signed.total), unplanned = now ? tt.total - signed.total : 0;
  const L = line ?? asIs, set = !!line; // `set`: the groups are there even while empty, for a line that is being added
  const rounds = (n: number) => n === 1 ? t('doc.roundOne') : t('doc.rounds', {count: n});
  return (
    <section className="paper">
      <div className="paper-head"><span className="eyebrow">{t(now ? 'doc.agreementToday' : 'doc.scopeOfWork')}</span><span>V.{String(version).padStart(2, '0')}{now && ` ${t(now.changes === 1 ? 'doc.plusChange' : 'doc.plusChanges', {count: now.changes})}`}</span></div>
      {L('title', <Title className="paper-title">{scope.title || t('doc.untitled')}</Title>)}
      {L('client', <p className="quiet">{t('doc.preparedFor', {client: scope.client || t('doc.yourClient')})}</p>)}
      <div className="rule" />
      <p className="eyebrow doc-making">{t('doc.making')}</p>
      {itemsOf(scope).map(i => {
        const pv = itemPriceView(i, scope.currency);
        return <Fragment key={i.id}>{L(`item:${i.id}`, <div className="deliverable"><Check size={18} /><span>
          <span>{i.title}</span>{(i.qty > 1 || i.unit) && <span className="item-qty">× {i.qty}{i.unit ? ' ' + i.unit : ''}</span>}
          {i.acceptance && <span className="item-accept-line">{t('doc.doneWhen', {criteria: i.acceptance})}</span>}
          {now?.added[i.id] !== undefined && <span className="item-accept-line">{t('doc.addedBy', {seq: now.added[i.id]})}</span>}
        </span>{pv && <span className="item-price"><span>{formatMoney(pv.line, scope.currency)}</span>{pv.each != null && <span className="item-price-note">{t('doc.priceEach', {amount: formatMoney(pv.each, scope.currency)})}</span>}{pv.forAll != null && <span className="item-price-note">{t('doc.priceForAll', {qty: pv.forAll})}</span>}</span>}</div>)}</Fragment>;
      })}
      {L('items', null)}
      {!!now?.removed.length && <p className="fine section-gap">{t('doc.takenOut', {items: now.removed.join(', ')})}</p>}
      <div className="scope-stats">{L('fee', <div><span>{t(isMonthly(scope) ? 'doc.monthlyFee' : now ? 'doc.feeToday' : 'doc.projectFee')}</span><strong>{money(scope)}</strong>{now && now.signed.fee !== scope.fee && <span className="fine">{t('doc.feeWas', {amount: money(now.signed)})}</span>}</div>)}{L('revisions', scope.revisions > 0 && <div><span>{t('doc.revisions')}</span><strong>{rounds(scope.revisions)}</strong></div>)}</div>
      {isMonthly(scope) && <p className="fine section-gap" data-testid="per-month">{t(scope.retainer!.carry_over === 'cap' ? 'doc.perMonthCarry' : 'doc.perMonth')}</p>}
      {L('payer', senderPays(scope) && <p className="fine section-gap" data-testid="sender-pays">{t('doc.senderPays')}</p>)}
      {(set || tt.tax_pct > 0 || tt.deposit_pct > 0 || scope.payment_terms) && <div className="section-gap terms">
        {L('tax', tt.tax_pct > 0 && <><p className="terms-line"><span>{t('doc.taxLine', {label: taxWord(tt.tax_label, t), rate: tt.tax_pct})}</span><strong>{formatMoney(tt.tax, scope.currency)}</strong></p><p className="terms-line"><span>{t('doc.totalIncl', {label: taxWord(tt.tax_label, t)})}</span><strong>{formatMoney(tt.total, scope.currency)}</strong></p></>)}
        {L('deposit', tt.deposit_pct > 0 && <p className="terms-line"><span>{t('doc.depositLine', {pct: tt.deposit_pct})}</span><strong>{formatMoney(signed.deposit, scope.currency)}</strong></p>)}
        {L('terms', scope.payment_terms && <p className="line-list section-gap"><strong>{t('doc.paymentTerms')}</strong><br />{scope.payment_terms}</p>)}
      </div>}
      {L('milestones', plan.length > 0 && <div className="section-gap terms"><p className="eyebrow">{t('doc.schedule')}</p>{plan.map(l => <p className="terms-line" key={l.id}><span>{l.title} ({l.pct}%){l.due ? ` · ${t('doc.due', {date: formatDay(l.due, t.lang)})}` : ''}</span><strong>{formatMoney(l.amount, scope.currency)}</strong></p>)}
        {Math.abs(unplanned) > 0.004 && <p className="terms-line"><span>{t('doc.changesOnTop')}</span><strong>{formatMoney(unplanned, scope.currency)}</strong></p>}</div>)}
      {L('fx', scope.fx && <p className="fine section-gap">{fxLine(scope, tt.total)}. {t('doc.fxFixed')}</p>)}
      {L('bank', scope.revision_bank && <p className="section-gap"><strong>{t(scope.revision_bank.unit === 'hours' ? 'doc.revisionHours' : 'doc.revisionBudget')}</strong><br />{scope.revision_bank.unit === 'hours' ? t('doc.hoursIncluded', {hours: scope.revision_bank.amount}) : t('doc.budgetIncluded', {amount: formatMoney(scope.revision_bank.amount, scope.currency)})}{scope.revision_bank.overage_rate ? t('doc.overage', {rate: formatMoney(scope.revision_bank.overage_rate, scope.currency)}) : ''}</p>)}
      {L('due', scope.due && <p className="section-gap"><strong>{t('doc.delivery')}</strong><br />{formatDay(scope.due, t.lang)}{now && now.signed.due && now.signed.due !== scope.due && <span className="fine block">{t('doc.dueWas', {date: formatDay(now.signed.due, t.lang)})}</span>}</p>)}
      {L('inputs', !!scope.client_inputs?.length && <div className="section-gap"><p className="eyebrow">{t('doc.clientProvides')}</p>{scope.client_inputs.map(c => <p className="line-list" key={c.id}>{c.title}{c.due ? <span className="quiet"> · {t('doc.by', {date: formatDay(c.due, t.lang)})}</span> : null}</p>)}</div>)}
      {L('exclusions', scope.exclusions && <div className="section-gap"><p className="eyebrow">{t('doc.outside')}</p><p className="line-list">{scope.exclusions}</p></div>)}
      {L('notes', scope.notes && <div className="section-gap note"><FileText size={20} /><div><strong>{t('doc.working')}</strong><p className="line-list">{scope.notes}</p></div></div>)}
      <div className="paper-footer"><span>{t('doc.prepared')}</span><span>{t('status.' + status)}</span></div>
    </section>
  );
}
