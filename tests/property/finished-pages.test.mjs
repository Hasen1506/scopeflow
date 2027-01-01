// What a person sees first: the next step on the owner's side, and a new draft in their own currency.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {nextStep} from '../../lib/stage.ts';
import {localCurrency} from '../../lib/profile.ts';
import {refusedDelivery} from '../../lib/ledger.ts';
import {meaningfulDraft} from '../../lib/editor.ts';

const agreed = {saved: true, status: 'approved', client: 'Kaveri Foods'};
test('a reported payment, then a refused delivery, comes before anything else on an agreed project', () => {
  const quiet = nextStep(agreed).kind;
  assert.equal(nextStep({...agreed, claimed: '₹40,000.00', deliveryObjected: true}).kind, 'confirm_payment');
  assert.match(nextStep({...agreed, claimed: '₹40,000.00'}).title, /^Kaveri Foods says they paid ₹40,000\.00$/);
  assert.equal(nextStep({...agreed, deliveryObjected: true}).kind, 'fix_delivery');
  assert.ok(!['confirm_payment', 'fix_delivery'].includes(quiet));
});

test('a new draft starts in the currency of the reader’s country, and that alone is not work worth keeping', () => {
  assert.equal(localCurrency('en-IN', 'Asia/Kolkata'), 'INR');
  assert.equal(localCurrency('en-GB', 'Europe/London'), 'GBP');
  assert.equal(localCurrency('de-DE', 'Europe/Berlin'), 'EUR');
  assert.equal(localCurrency('en-US', 'America/New_York'), 'USD');
  const blank = {title: '', currency: 'USD'}, here = {...blank, currency: 'INR'}, sample = {title: 'Example', currency: 'USD'};
  assert.equal(meaningfulDraft(here, sample, blank, here), false);
  assert.equal(meaningfulDraft({...here, title: 'Logo'}, sample, blank, here), true);
  // The new look starts an empty page with the side you are on and no rounds of changes. Neither is something typed.
  assert.equal(meaningfulDraft({...here, payer: 'sender', revisions: 0}, sample, blank, here), false);
  assert.equal(meaningfulDraft({...here, revisions: 5}, sample, blank, here), true);
  assert.equal(meaningfulDraft({...here, payer: 'sender', revisions: 0, title: 'Logo'}, sample, blank, here), true);
});

test('Tamil and Hindi are never letter-spaced: tracking pulls joined letters apart', () => {
  assert.match(readFileSync('app/globals.css', 'utf8'), /:lang\(ta\),:lang\(hi\),:lang\(ar\)\{letter-spacing:normal!important\}/);
});

test('a refused delivery is settled by a later delivery of the same milestone, or of the whole project, and by nothing else', () => {
  const d = (seq, state, milestone_id) => ({seq, state, ...(milestone_id ? {milestone_id} : {})});
  assert.equal(refusedDelivery([d(1, 'objected', 'a')]), true);
  assert.equal(refusedDelivery([d(1, 'objected', 'a'), d(3, 'open', 'b')]), true);
  assert.equal(refusedDelivery([d(1, 'objected', 'a'), d(3, 'open', 'a')]), false);
  assert.equal(refusedDelivery([d(1, 'objected', 'a'), d(3, 'open')]), false);
  assert.equal(refusedDelivery([d(1, 'objected'), d(3, 'accepted', 'a')]), true);
  assert.equal(refusedDelivery([d(1, 'accepted', 'a')]), false);
});
