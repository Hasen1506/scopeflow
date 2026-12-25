// Found by the crowd simulation (tests/ws-11-crowd.mjs): sums were rounded to two decimals whatever the currency, so a
// Kuwaiti dinar job of KWD 3,370.329 was shown and billed as 3,370.33. What the record says must add up to the last fils.
import assert from 'node:assert/strict';
import test from 'node:test';
import fc from 'fast-check';
import {scopeSchema} from '../../lib/scope.ts';
import {computeAgreement, paymentsOf, refundableOf} from '../../lib/ledger.ts';
import {fromMinor, toMinor} from '../../lib/minor.ts';
import {invoiceStatuses} from '../../lib/invoice-status.ts';
import {invoicePlan} from '../../lib/reminder-rules.ts';
import {coverSchedule} from '../../lib/statement.ts';
import {recoveredOf} from '../../lib/insights.ts';

const CURRENCIES = ['INR', 'USD', 'JPY', 'KWD', 'BHD'];
const entry = (seq, kind, payload) => ({seq, kind, payload, created: `2026-12-0${1 + (seq % 9)}T10:00:00.000Z`, baseline_version: 1, hash: 'x' + seq, actor: 'owner'});
const scope = (currency, fee) => scopeSchema.parse({title: 'Fit-out drawings', client: 'Al Noor', deliverables: 'Floor plan', fee, currency, revisions: 2, due: '2027-03-01', exclusions: '', notes: ''});

test('fee, paid and refundable are exact in currencies with 0, 2 and 3 decimals', () => {
  fc.assert(fc.property(fc.constantFrom(...CURRENCIES), fc.integer({min: 100000, max: 90000000}), fc.array(fc.integer({min: 1, max: 4000000}), {maxLength: 5}), fc.array(fc.integer({min: 1, max: 9000000}), {maxLength: 6}), (currency, fee, changes, payments) => {
    const major = n => fromMinor(n, currency), content = scope(currency, major(fee)), entries = [];
    for (const c of changes) {
      const seq = entries.length + 1;
      entries.push(entry(seq, 'change_order', {title: 'More', reason: '', add_items: [], remove_item_ids: [], fee_delta: major(c), days_delta: 0, revisions_delta: 0}), entry(seq + 1, 'settle', {ref_seq: seq, outcome: 'approved', signer: 'Al Noor', comment: ''}));
    }
    for (const p of payments) entries.push(entry(entries.length + 1, 'payment_received', {amount: major(p), method: 'bank_transfer', received: '2026-12-10', reference: '', note: ''}));
    const total = fee + changes.reduce((a, b) => a + b, 0), paid = payments.reduce((a, b) => a + b, 0);
    const agreement = computeAgreement(content, 1, entries), money = paymentsOf(entries);
    assert.equal(toMinor(agreement.fee, currency), total);
    assert.equal(agreement.fee, major(total));
    assert.equal(money.paid, major(paid));
    const online = {seq: 90, source: 'stripe', amount: major(fee)}, back = {seq: 91, source: 'refund', refund_of: 90, amount: -major(1)};
    assert.equal(refundableOf(online, [online, back]), major(fee - 1));
    assert.ok(recoveredOf({agreement, payments: money.lines.map(l => ({date: l.received, amount: l.amount})), tax_pct: 0}).total === major(Math.min(total - fee, Math.max(0, paid - fee))));
  }), {numRuns: 300});
});

test('one fils still open is open: invoices, reminders and the payment schedule', () => {
  const [open] = invoiceStatuses([{seq: 1, total: 3370.329, due: '2026-12-01', paid_before: 0}], 3370.328, '2026-12-20');
  assert.deepEqual([open.open, open.status, open.overdue], [0.001, 'part', true]);
  assert.deepEqual(invoicePlan({open: 12.345, tds: 0}), {kind: 'payment', chase: 12.345});
  const rows = coverSchedule([{title: 'Half', pct: 50, amount: 100.001, due: ''}, {title: 'Rest', pct: 50, amount: 100.001, due: ''}], 200.001);
  assert.deepEqual(rows.map(r => [r.covered, r.status]), [[100.001, 'paid'], [100, 'part']]);

});
