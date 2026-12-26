// The validation library's output is the text that is hashed and signed: its key order, defaults and trimming
// are part of the record. The fixture was written with zod 3.25 before the move to zod 4. If this test fails, an
// upgrade would change what new records look like, and a re-parsed old record would stop matching its seal.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import '../support/ts-resolve.mjs';
const {scopeSchema} = await import('../../lib/scope.ts');
const {payloadSchemas} = await import('../../lib/ledger.ts');
const cases = JSON.parse(readFileSync(new URL('../fixtures/signed-text.json', import.meta.url), 'utf8'));

test('the text that gets signed is byte for byte what it was before the library upgrade', () => {
  assert.ok(cases.length >= 50 && new Set(cases.map(c => c.kind)).size >= 15);
  for (const c of cases) {
    const schema = c.kind === 'scope' ? scopeSchema : payloadSchemas[c.kind.replace('ledger.', '')];
    assert.equal(JSON.stringify(schema.parse(JSON.parse(c.input))), c.signed, c.kind);
    assert.equal(JSON.stringify(schema.parse(JSON.parse(c.signed))), c.signed, c.kind + ' parsed again');
  }
});

test('a refused value is explained in plain words, and an absurd number is refused, not a crash', () => {
  const good = {title: 'Label design', client: 'Kaveri', deliverables: 'Label design', exclusions: '', fee: 1, currency: 'INR', revisions: 1, due: '', notes: ''};
  const say = change => { const r = scopeSchema.safeParse({...good, ...change}); assert.equal(r.success, false); return r.error.issues[0].message; };
  assert.equal(say({title: 'ab'}), 'Use at least 3 characters');
  assert.equal(say({fee: 1e11}), 'Use 10,000,000,000 or less');
  assert.equal(say({fee: 'x'}), 'Enter a number');
  assert.equal(say({revisions: 1.5}), 'Use a whole number');
  assert.equal(say({title: undefined}), 'Required');
  assert.equal(say({fee: -1}), "The fee can't be negative", 'a message written on the field still wins');
  assert.equal(say({milestones: [{id: 'a', title: 'All of it', pct: 1e308, due: ''}]}), 'Use 100 or less');
});
