// LED-02/LED-04: whatever single fact of a sealed decision changes, the seal stops verifying; what the
// database may legitimately do (reorder JSON keys, drop the network details) never breaks it.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {SEED} from '../support/property.mjs';
process.env.SCOPEFLOW_SIGNING_SECRET ||= 'property-only-signing-secret-0123456789abcdef';
const D = await import('../../lib/decision-seal.ts');
const S = await import('../../lib/signing.ts');

const anchor = 'ab'.repeat(32);
const at = fc.date({min: new Date('2024-01-01'), max: new Date('2035-01-01'), noInvalidDate: true}).map(d => d.toISOString());
const identity = fc.option(fc.oneof(
  fc.record({method: fc.constant('email_otp'), email: fc.string(), verified_at: at, otp_id: fc.uuid()}),
  fc.record({method: fc.constantFrom('sms_otp', 'whatsapp_otp'), phone: fc.string(), verified_at: at, otp_id: fc.uuid()})));
const row = fc.record({status: fc.constantFrom('approved', 'changes_requested'), comment: fc.string({unit: 'grapheme'}), acknowledged: fc.boolean(), owner_session: fc.boolean(), via_api: fc.boolean(), contact_since: fc.option(at), identity})
  .map(({status, comment, ...context}) => ({status, comment, decision_context: {...context, ip: '192.0.2.1', user_agent: 'x'}}));
const sealed = r => ({...r, decision_context: JSON.stringify(r.decision_context), signature: S.signRecord(D.decisionMessage(anchor, D.decisionFacts(r)))});
const reversed = o => Object.fromEntries(Object.entries(o).reverse().map(([k, v]) => [k, v && typeof v === 'object' ? reversed(v) : v]));

test('a sealed decision verifies after a JSON reorder and after retention, and names what it covers', () => {
  fc.assert(fc.property(row, r => {
    const s = sealed(r), c = {...r.decision_context}; delete c.ip; delete c.user_agent;
    for (const context of [s.decision_context, reversed(r.decision_context), c]) assert.deepEqual([D.checkDecision(anchor, {...s, decision_context: context}).check, D.checkDecision(anchor, s).covers], ['valid', 'decision']);
  }), {seed: SEED, numRuns: 200});
});
test('changing any one fact breaks the seal', () => {
  const change = fc.constantFrom('status', 'comment', 'acknowledged', 'owner_session', 'via_api', 'contact_since', 'identity', 'anchor');
  fc.assert(fc.property(row, change, (r, what) => {
    const s = sealed(r), t = structuredClone(r), c = t.decision_context; let a = anchor;
    if (what === 'status') t.status = r.status === 'approved' ? 'changes_requested' : 'approved';
    else if (what === 'comment') t.comment += '.';
    else if (what === 'anchor') a = 'cd'.repeat(32);
    else if (what === 'contact_since') c.contact_since = c.contact_since ? null : '2026-01-01T00:00:00.000Z';
    else if (what === 'identity') c.identity = c.identity ? {...c.identity, otp_id: c.identity.otp_id + '0'} : {method: 'email_otp', email: 'x', verified_at: '2026-01-01T00:00:00.000Z', otp_id: '1'};
    else c[what] = !c[what];
    assert.equal(D.checkDecision(a, {...t, signature: s.signature}).status, 'invalid');
  }), {seed: SEED, numRuns: 300});
});
test('a version 1 seal still verifies, and says that it covers only the text', () => {
  fc.assert(fc.property(row, r => {
    const v = D.checkDecision(anchor, {...r, signature: S.signRecord(S.anchorMessage(anchor))});
    assert.deepEqual([v.check, v.covers, v.status], ['valid', 'text', 'text_only']);
  }), {seed: SEED, numRuns: 50});
});
test('a missing seal: allowed on an old record, never on one made after sealing became mandatory', () => {
  assert.equal(D.unsealedIsForged('2026-12-31T23:59:59.999Z', {NODE_ENV: 'production'}), false);
  assert.equal(D.unsealedIsForged('2027-01-01T00:00:00.000Z', {NODE_ENV: 'production'}), true);
  assert.equal(D.unsealedIsForged('2027-06-01T00:00:00.000Z', {NODE_ENV: 'development'}), false);
});
