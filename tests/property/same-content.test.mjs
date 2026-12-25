// The editor says "Unsaved edits" only when the draft really differs from the saved version. The database returns the
// fields in its own order, so comparing the two as text called every freshly saved version edited.
import test from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {sameContent} from '../../lib/same-content.ts';

const shuffled = v => Array.isArray(v) ? v.map(shuffled) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, shuffled(x)])) : v;

test('the order of the fields makes no difference; any other change does', () => {
  fc.assert(fc.property(fc.dictionary(fc.string({minLength: 1, maxLength: 6}).filter(k => k !== '__proto__'), fc.jsonValue()), o => {
    assert.ok(sameContent(o, shuffled(o)));
    assert.ok(!sameContent(o, {...o, 'new field': 1}));
  }), {numRuns: 400});
  assert.ok(sameContent({a: 1, tax_pct: undefined}, {a: 1}));
  assert.ok(!sameContent({items: [{id: 'a'}, {id: 'b'}]}, {items: [{id: 'b'}, {id: 'a'}]}));
  assert.ok(!sameContent({items: []}, {items: {}})); assert.ok(!sameContent({fee: 1}, {fee: '1'})); assert.ok(!sameContent({due: null}, {due: ''}));
});
