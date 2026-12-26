import test from 'node:test';
import assert from 'node:assert/strict';
import {changeOrderSchema, changeRequestSchema, checkEntry, computeAgreement, describeEntry, openRequests, requestsOf, OPEN_REQUESTS_MAX, countsTowardCap} from '../../lib/ledger.ts';
import {nextStep, trackerSteps} from '../../lib/stage.ts';
import {ownerNews} from '../../lib/owner-news.ts';

const scope = {title: 'Site', client: 'Priya', deliverables: '', items: [{id: 'a', title: 'Website', qty: 1, unit: '', price: 50000, acceptance: ''}], exclusions: 'Hosting', fee: 50000, currency: 'INR', revisions: 2, due: '2027-01-10', notes: ''};
let seq = 0;
const entry = (kind, actor, payload) => ({seq: ++seq, kind, actor, payload, baseline_version: 1, created: '2026-12-25T10:00:00.000Z', payload_hash: '', prev_hash: '', hash: ''});
const ask = (text = 'Can you also add a booking form?') => entry('change_request', 'client', {text, name: 'Priya'});
const price = (over = {}) => entry('change_order', 'owner', changeOrderSchema.parse({title: 'Booking form', fee_delta: 6000, ...over}));
const settle = (ref_seq, outcome) => entry('settle', outcome === 'withdrawn' ? 'owner' : 'client', {ref_seq, outcome, signer: 'Priya', comment: ''});
const states = entries => requestsOf(entries).map(q => q.state);

test('a request follows its answer: priced, approved, refused, included, declined, and open again when the price is withdrawn', () => {
  seq = 0;
  const q = ask(), log = [q];
  assert.deepEqual(states(log), ['open']);
  const co = price({request_seq: q.seq}); log.push(co);
  assert.deepEqual(states(log), ['priced']);
  assert.equal(requestsOf(log)[0].co, co.seq);
  assert.deepEqual(states([...log, settle(co.seq, 'approved')]), ['approved']);
  assert.deepEqual(states([...log, settle(co.seq, 'declined')]), ['refused']);
  const back = [...log, settle(co.seq, 'withdrawn')];
  assert.deepEqual(states(back), ['open']);
  assert.deepEqual(states([...back, price({request_seq: q.seq})]), ['priced']);
  for (const answer of ['included', 'declined']) assert.deepEqual(states([q, entry('request_answer', 'owner', {request_seq: q.seq, answer, note: ''})]), [answer]);
  assert.equal(openRequests(log), 0);
});

test('neither side can write the other’s part: a request by the creator or an answer by the client counts for nothing', () => {
  seq = 0;
  const q = ask(), a = computeAgreement(scope, 1, []), ctx = {requests: requestsOf([q])};
  assert.match(checkEntry('change_request', {text: 'More pages', name: 'Me'}, scope, a, 'owner', ctx), /Only the client/);
  assert.match(checkEntry('request_answer', {request_seq: 1, answer: 'included', note: ''}, scope, a, 'client', ctx), /Only the creator/);
  assert.deepEqual(states([{...q, actor: 'owner'}]), []);
  assert.deepEqual(states([q, entry('request_answer', 'client', {request_seq: 1, answer: 'included', note: ''})]), ['open']);
});

test('one answer per request, and a price must name a request that exists', () => {
  seq = 0;
  const q = ask(), co = price({request_seq: q.seq}), log = [q, co], a = computeAgreement(scope, 1, log), ctx = {requests: requestsOf(log)};
  const again = changeOrderSchema.parse({title: 'Booking form', fee_delta: 7000, request_seq: q.seq});
  assert.match(checkEntry('change_order', again, scope, a, 'owner', ctx), /already been answered/);
  assert.equal(checkEntry('change_order', {...again, revises: co.seq}, scope, a, 'owner', ctx), null);
  assert.match(checkEntry('request_answer', {request_seq: q.seq, answer: 'included', note: ''}, scope, a, 'owner', ctx), /already been answered/);
  assert.match(checkEntry('change_order', {...again, request_seq: 9}, scope, a, 'owner', ctx), /not found/);
  assert.match(checkEntry('request_answer', {request_seq: 9, answer: 'included', note: ''}, scope, a, 'owner', ctx), /not found/);
});

test('a link cannot flood the record, and asking uses none of the creator’s allowance', () => {
  seq = 0;
  const log = Array.from({length: OPEN_REQUESTS_MAX}, (_, n) => ask('Thing ' + n)), a = computeAgreement(scope, 1, log);
  const more = changeRequestSchema.parse({text: 'One more', name: 'Priya'});
  assert.match(checkEntry('change_request', more, scope, a, 'client', {requests: requestsOf(log)}), /waiting for an answer/);
  log.push(entry('request_answer', 'owner', {request_seq: 1, answer: 'declined', note: ''}));
  assert.equal(checkEntry('change_request', more, scope, a, 'client', {requests: requestsOf(log)}), null);
  assert.equal(countsTowardCap('change_request', 'client'), false);
});

test('asking changes nothing in the agreement, and older change orders keep their exact payload', () => {
  seq = 0;
  assert.deepEqual(computeAgreement(scope, 1, [ask()]), computeAgreement(scope, 1, []));
  assert.ok(!('request_seq' in changeOrderSchema.parse({title: 'Old one', fee_delta: 1})));
  assert.equal(describeEntry(ask('Add a map'), 'INR'), 'Priya asked: “Add a map”');
});

test('an unanswered request is the owner’s next step, on the project, the tracker and by email', () => {
  const base = {saved: true, status: 'approved', client: 'Priya', openRequests: 1};
  assert.equal(nextStep(base).kind, 'answer_request');
  assert.match(nextStep(base).title, /Priya asked for something more/);
  assert.equal(trackerSteps(base).find(s => s.id === 'changes').state, 'attention');
  assert.equal(trackerSteps(base).filter(s => s.state === 'current').length, 0);
  assert.equal(nextStep({...base, claimed: '₹500'}).kind, 'confirm_payment');
  assert.equal(nextStep({...base, openRequests: 0}).kind, 'change_order');
  const mail = ownerNews('client_answered', {answer: 'change_request', signer: 'Priya', comment: 'Add a map', ref: 'e1'});
  assert.match(mail.head('Site'), /asked for something more on Site/);
  assert.ok(mail.detail.some(d => d.includes('Add a map')));
});
