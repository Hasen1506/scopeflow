// What an owner and a client meet while they are typing: a price that changes, another tab that saved first,
// a connection that drops. Pure functions; tests/e2e/whole-job.spec.ts plays the same in a browser.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../support/ts-resolve.mjs';
const {feeAfterItems} = await import('../../lib/money.ts');
const {otherEdits} = await import('../../lib/other-edits.ts');
const {loadCatalog, sayError, translator} = await import('../../lib/i18n/index.ts');
const item = (price, over = {}) => ({id: 'a', title: 'Logo', qty: 1, unit: '', price, acceptance: '', ...over});

test('the fee follows the item prices while the two are the same, and stays once the owner made it different', () => {
  assert.equal(feeAfterItems(40000, [item(40000)], [item(45000)], 'INR'), 45000);
  assert.equal(feeAfterItems(0, [], [item(18000)], 'INR'), 18000, 'a first price fills in the fee');
  // Clearing a price to type a new one, key by key.
  assert.equal(feeAfterItems(40000, [item(40000)], [item(null)], 'INR'), 0);
  assert.equal(feeAfterItems(0, [item(null)], [item(4)], 'INR'), 4);
  assert.equal(feeAfterItems(0.3, [item(0.1), item(0.2)], [item(0.1), item(0.2), item(0.3)], 'EUR'), 0.6);
  // A discount, or a fee agreed as a whole, is the owner's own number.
  assert.equal(feeAfterItems(36000, [item(40000)], [item(45000)], 'INR'), 36000);
  assert.equal(feeAfterItems(18000, [item(null)], [item(null), item(null)], 'INR'), 18000);
  assert.ok(Number.isNaN(feeAfterItems(NaN, [item(1)], [item(2)], 'INR')));
});

test('a version saved elsewhere is described by what it changed', () => {
  const scope = {title: 'Site', client: 'Priya', items: [item(40000)], deliverables: 'Logo', fee: 40000, currency: 'INR', revisions: 2, due: '', exclusions: '', notes: ''};
  assert.equal(otherEdits(scope, {...scope, fee: 41000}), 'the fee');
  assert.equal(otherEdits(scope, {...scope, items: [item(41000)], fee: 41000, due: '2027-01-15'}), 'the deliverables, the fee and the delivery date');
  assert.equal(otherEdits(scope, {...scope}), 'details');
});

test('a dropped connection is told as one, not as a fault on our side', async () => {
  const lost = Object.assign(new Error('You are offline'), {code: 'no_answer'});
  assert.match(sayError(lost, translator('en')), /^You are offline, or the connection dropped\. What you typed is still here/);
  await loadCatalog('hi');
  assert.match(sayError(lost, translator('hi')), /ऑफ़लाइन/);
});

test('a retainer’s monthly quotas follow its deliverables', async () => {
  const {withItems} = await import('../../lib/with-items.ts'), {templates} = await import('../../lib/templates.ts');
  const {itemsOf, scopeSchema} = await import('../../lib/scope.ts');
  const scope = {...templates.find(t => t.id === 'agency-social-retainer').content, client: 'Dosa Point', fee: 30000};
  const items = itemsOf(scope).filter(i => i.id !== 's_report').map(i => (i.id === 's_posts' ? {...i, qty: 12} : i));
  const next = withItems(scope, [...items, {...item(null), id: 's_new', title: 'Stories', qty: 8}]);
  assert.deepEqual(next.retainer.quotas, [{item_id: 's_plan', qty: 1}, {item_id: 's_posts', qty: 12}, {item_id: 's_reels', qty: 4}, {item_id: 's_new', qty: 8}]);
  assert.equal(next.fee, 30000, 'a monthly fee agreed as a whole stays');
  assert.equal(scopeSchema.safeParse(next).success, true);
  assert.equal('retainer' in withItems({...scope, engagement: undefined, retainer: undefined}, items) && withItems({...scope, engagement: undefined, retainer: undefined}, items).retainer !== undefined, false);
});
