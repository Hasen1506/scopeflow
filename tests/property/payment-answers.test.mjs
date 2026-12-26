import test from 'node:test';
import assert from 'node:assert/strict';
import {checkEntry, computeAgreement, describeEntry, paymentAnswers, paymentsOf} from '../../lib/ledger.ts';
import {sheetNow} from '../../app/scope-sheet.ts';

const scope = {title: 'Wedding food', client: 'Fictional Caterers', payer: 'sender', deliverables: '', items: [{id: 'a', title: 'Dinner', qty: 1, unit: '', price: 50000, acceptance: ''}], client_inputs: [], exclusions: '', fee: 50000, currency: 'INR', revisions: 0, due: '2027-02-01', notes: ''};
let seq = 0;
const entry = (kind, actor, payload) => ({seq: ++seq, kind, actor, payload, baseline_version: 1, created: '2026-12-25T10:00:00.000Z', payload_hash: '', prev_hash: '', hash: ''});
const paid = amount => entry('payment_received', 'owner', {amount, method: 'upi', received: '2026-12-20', reference: 'UTR1', note: ''});
const said = (payment_seq, answer, actor = 'client') => entry('payment_answer', actor, {payment_seq, answer, on: '2026-12-21', note: '', signer: 'Ravi'});

test('the last word on a payment counts, arrived is final, and the creator’s own word never counts', () => {
  seq = 0;
  const p = paid(20000), log = [p], state = l => paymentAnswers(l)[0].state;
  assert.equal(state(log), 'open');
  assert.equal(state([...log, said(p.seq, 'arrived', 'owner')]), 'open');
  assert.equal(state([...log, said(p.seq, 'missing')]), 'missing');
  assert.equal(state([...log, said(p.seq, 'missing'), said(p.seq, 'arrived')]), 'arrived');
  assert.equal(state([...log, said(p.seq, 'arrived'), said(p.seq, 'missing')]), 'arrived');
  assert.equal(paymentsOf([...log, said(p.seq, 'missing')]).paid, 20000, 'no answer changes an amount');
});

test('who may answer: only the person paid, only when the sender pays, once it is confirmed no more', () => {
  seq = 0;
  const p = paid(20000), a = computeAgreement(scope, 1, []), payload = {payment_seq: p.seq, answer: 'arrived', on: '2026-12-21', note: '', signer: 'Ravi'};
  const ctx = l => ({today: '2026-12-22', payments: paymentAnswers(l)});
  assert.equal(checkEntry('payment_answer', payload, scope, a, 'client', ctx([p])), null);
  assert.match(checkEntry('payment_answer', payload, scope, a, 'owner', ctx([p])), /Only the person being paid/);
  assert.match(checkEntry('payment_answer', payload, {...scope, payer: undefined}, a, 'client', ctx([p])), /the client pays/);
  assert.match(checkEntry('payment_answer', payload, scope, a, 'client', ctx([p, said(p.seq, 'arrived')])), /already confirmed/);
  assert.match(checkEntry('payment_answer', {...payload, payment_seq: 9}, scope, a, 'client', ctx([p])), /not found/);
  assert.match(describeEntry(said(p.seq, 'missing'), 'INR', []), /Ravi said that payment 1 has not arrived/);
});

test('the sheet is the agreement as it stands: changes in, what they took out named, the signed terms kept beside it', () => {
  seq = 0;
  const log = [entry('change_order', 'owner', {title: 'Lunch too', reason: '', request_quote: '', add_items: [{id: 'c1', title: 'Lunch', qty: 1, unit: '', price: 9000, acceptance: ''}], remove_item_ids: ['a'], fee_delta: 9000, days_delta: 2, revisions_delta: 1}), entry('settle', 'client', {ref_seq: 1, outcome: 'approved', signer: 'Ravi', comment: ''})];
  assert.equal(sheetNow(scope, computeAgreement(scope, 1, [])), null, 'nothing changed: the scope as signed');
  const s = sheetNow(scope, computeAgreement(scope, 1, log));
  assert.deepEqual([s.scope.fee, s.scope.revisions, s.scope.due, s.scope.items.map(i => i.title)], [59000, 1, '2027-02-03', ['Lunch']]);
  assert.deepEqual([s.now.changes, s.now.added, s.now.removed, s.now.signed.fee], [1, {c1: 1}, ['Dinner'], 50000]);
});
