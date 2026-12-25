// MON-18: a retainer's fee is for one month, so every month that starts adds it. Until now the app counted it
// once: after the first month was paid the project read "Paid in full" and month two could not be invoiced.
// Also: what the next step says while countersigners are missing, and what a starter template tells the client.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {freezeClock, tick} from '../support/property.mjs';
import {approve, append} from '../support/chain.mjs';

freezeClock();
const L = await import('../../lib/ledger.ts');
const {agreementTotals} = await import('../../lib/agreement-totals.ts');
const {statementModel} = await import('../../lib/statement.ts');
const {nextStep} = await import('../../lib/stage.ts');
const {templates} = await import('../../lib/templates.ts');
const {templateNotice} = await import('../../lib/template-notice.ts');

const items = [{id: 'posts', title: 'Posts', qty: 12, unit: 'posts', price: null, acceptance: ''}];
const project = {title: 'Social posts', client: 'Meena', items, deliverables: '12 posts', exclusions: '', fee: 10000, currency: 'INR', revisions: 2, due: '', notes: '', tax_pct: 18, tax_label: 'GST'};
const retainer = {...project, engagement: 'retainer', retainer: {period: 'monthly', quotas: [{item_id: 'posts', qty: 12}], carry_over: 'none', renewal: 'auto'}};
const month = (period, last) => ({period, starts: `${period}-01`, ends: `${period}-${last}`, quotas: [{item_id: 'posts', qty: 12, carried: 0}]});
async function record(content, steps) {
  const b = await approve(content), entries = [];
  for (const [kind, payload, by = 'owner'] of steps) entries.push(await append(entries, b, kind, payload, by, tick(entries.length + 1)));
  const agreement = L.computeAgreement(content, 1, entries);
  return {agreement, money: agreementTotals(content, entries), page: statementModel({project_id: 'p', version: 1, content, agreement, entries, time_zone: 'Asia/Kolkata', generated: tick(0)})};
}
const extra = [['change_order', {title: '3 more posts', reason: '', request_quote: '', add_items: [], remove_item_ids: [], fee_delta: 2500, days_delta: 0, revisions_delta: 0}], ['settle', {ref_seq: 1, outcome: 'approved', signer: 'Meena', comment: ''}, 'client']];
const opened = [['period_open', month('2026-10', '31')], ['period_open', month('2026-11', '30')], ['period_open', month('2026-12', '31')]];

test('three months at ₹10,000, one ₹2,500 change and 18% GST come to ₹38,350, everywhere', async () => {
  // By hand: 3 × 10,000 + 2,500 = 32,500. 18% of that is 5,850. Together 38,350. One month was paid: 11,800. Left: 26,550.
  const {agreement, money, page} = await record(retainer, [...extra, ...opened, ['payment_received', {amount: 11800, method: 'upi', received: '2026-10-05', reference: '', note: ''}]]);
  assert.equal(L.feeToDate(agreement), 32500);
  assert.deepEqual([money.months, money.fee, money.tax, money.total], [3, 3250000, 585000, 3835000]);
  assert.deepEqual([page.months, page.fee, page.tax, page.total, page.paid, page.balance], [3, 32500, 5850, 38350, 11800, 26550]);
});

test('the first month counts from the approval, and a fixed-price project is never multiplied', async () => {
  const fresh = await record(retainer, []);
  assert.deepEqual([fresh.money.months, fresh.money.total], [1, 1180000]);
  const one = await record(retainer, opened.slice(0, 1));
  assert.equal(one.money.total, 1180000);
  const fixed = await record(project, extra);
  assert.deepEqual([fixed.agreement.months, fixed.money.months, fixed.page.months, fixed.money.fee], [undefined, undefined, undefined, 1250000]);
});

test('while someone still has to countersign, that is the next step', () => {
  const agreed = {saved: true, status: 'approved', client: 'Asha', noPayDetails: true};
  const two = nextStep({...agreed, toSign: ['Finance', 'Director']});
  assert.deepEqual([two.kind, two.title], ['countersign', 'Finance and Director still have to sign']);
  assert.equal(nextStep({...agreed, toSign: ['Finance']}).title, 'Finance still has to sign');
  assert.equal(nextStep({...agreed, toSign: []}).kind, 'pay_details');
  // Something the client did still comes first.
  assert.equal(nextStep({...agreed, toSign: ['Finance'], claimed: '₹5,000.00'}).kind, 'confirm_payment');
});

test('no starter template shows the client a note meant for the creator', () => {
  for (const t of templates) {
    for (const said of [t.content.notes, t.content.exclusions, t.content.payment_terms ?? '']) assert.doesNotMatch(said, /\b(before saving|confirm the|list the exact|name every|specify the|state the)\b/i, t.id);
    const quotas = t.content.retainer?.quotas ?? [];
    for (const q of quotas) assert.equal(t.content.items.find(i => i.id === q.item_id)?.qty, q.qty, `${t.id}: the monthly quantity is the one on the sheet`);
  }
  assert.match(templateNotice(templates.find(t => t.id === 'workshop'), {client: false, defaults: false}), /set the client, price .* Add the date/);
});
