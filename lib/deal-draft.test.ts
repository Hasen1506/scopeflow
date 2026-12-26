import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dealStarted, emptyDeal, parseDeal, quoteMoney, serializeDeal} from './deal-draft';
import {UNIVERSAL_VERTICALS} from './universal-verticals';

const KINDS = UNIVERSAL_VERTICALS.map(v => v.id), kind = KINDS[1];
const deal = {...emptyDeal(kind, true), quote: 'Catering for 300', party: 'Saffron Kitchen', title: 'Reception', total: 240000, advance: 25, date: '2027-02-10', terms: ['a', 'b']};

test('a deal typed on this device comes back whole, and follows the person who typed it signed out', () => {
  assert.deepEqual(parseDeal(serializeDeal(deal, 'asha'), 'asha', KINDS), deal);
  assert.deepEqual(parseDeal(serializeDeal(deal, null), null, KINDS), deal);
  assert.deepEqual(parseDeal(serializeDeal(deal, null), 'asha', KINDS), deal);
});

test('a deal that belongs to one account is never shown to another, or to a signed-out visitor', () => {
  assert.equal(parseDeal(serializeDeal(deal, 'asha'), 'ravi', KINDS), null);
  assert.equal(parseDeal(serializeDeal(deal, 'asha'), null, KINDS), null);
});

test('damaged or hostile storage is ignored or cleaned, never thrown at the page', () => {
  for (const raw of [null, '', '{', '[]', '"x"', '{"deal":null}', '{"deal":{"kind":"no-such-kind"}}']) assert.equal(parseDeal(raw, null, KINDS), null, String(raw));
  const d = parseDeal(JSON.stringify({deal: {kind, quote: 'x'.repeat(50000), total: -5, advance: 900, currency: 'XYZ', date: 'soon', terms: [1, 'ok', null], party: {}}}), null, KINDS)!;
  assert.deepEqual([d.quote.length, d.total, d.advance, d.currency, d.date, d.terms, d.party, d.picked], [12000, 0, 100, 'INR', '', ['ok'], '', false]);
});

test('an untouched form is not a started deal; one field is', () => {
  assert.equal(dealStarted(emptyDeal(kind)), false);
  assert.equal(dealStarted(emptyDeal(kind, true)), false);
  assert.equal(dealStarted({...emptyDeal(kind), party: 'A'}), true);
  assert.equal(dealStarted({...emptyDeal(kind), terms: ['a']}), true);
});

test('the first amount in a quote is read with its currency, Indian grouping included', () => {
  assert.deepEqual(quoteMoney('Total Rs. 2,40,000 with 25% advance', 'USD'), {currency: 'INR', amount: 240000});
  assert.deepEqual(quoteMoney('₹1,20,000', 'INR'), {currency: 'INR', amount: 120000});
  assert.deepEqual(quoteMoney('We charge $ 1,500 flat', 'INR'), {currency: 'USD', amount: 1500});
  assert.deepEqual(quoteMoney('Payment 60 days after posting', 'INR'), {currency: 'INR', amount: null});
});
