// What the person who pays is told: which words to worry about, what they have paid ahead, and who has answered.
import '../../lib/i18n/ar-app.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import fc from 'fast-check';
const {PAYER_STRINGS} = await import('../../lib/i18n/payer-strings.ts');
const {analyzeAgreementText, RULE_IDS, SCENARIOS} = await import('../../lib/legal-shield.ts');
const C = await import('../../lib/check-text.ts');
const {paidAhead} = await import('../../lib/paid-ahead.ts');
const {joined, withLink} = await import('../../lib/event-link.ts');
const {VENDOR_CATEGORY_META} = await import('../../lib/event-collections.ts');
const {blank} = await import('../../lib/scope.ts');
const {takeHanded, handToEditor} = await import('../../lib/deal-draft.ts');

const holes = s => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]))].sort();
const leaves = (o, at = '') => Object.entries(o).flatMap(([k, v]) => typeof v === 'string' ? [[at + k, v]] : leaves(v, at + k + '.'));
const code = readdirSync(new URL('../../app', import.meta.url), {recursive: true}).filter(f => /\.tsx?$/.test(f)).map(f => readFileSync(new URL('../../app/' + f, import.meta.url), 'utf8')).join('\n');

test('every word for the payer exists in every language, with the same blanks, and none is left over', () => {
  const en = Object.fromEntries(leaves(PAYER_STRINGS.en));
  for (const lang of ['hi', 'ta', 'ar']) {
    const there = Object.fromEntries(leaves(PAYER_STRINGS[lang]));
    assert.deepEqual(Object.keys(there).sort(), Object.keys(en).sort(), lang);
    for (const [k, line] of Object.entries(en)) { assert.ok(there[k].trim(), `${lang}.${k}`); assert.deepEqual(holes(there[k]), holes(line), `${lang}.${k}`); }
  }
  assert.deepEqual(Object.keys(PAYER_STRINGS.en).filter(k => !new RegExp('\\.' + k + '\\b').test(code)), []);
});
test('every rule, kind of deal and trade has plain words of its own', () => {
  assert.deepEqual(Object.keys(PAYER_STRINGS.en.traps).sort(), [...RULE_IDS].sort());
  assert.deepEqual(Object.keys(PAYER_STRINGS.en.kinds).sort(), SCENARIOS.map(x => x.id).sort());
  assert.deepEqual(Object.keys(PAYER_STRINGS.en.titles).sort(), SCENARIOS.map(x => x.id).sort());
  assert.deepEqual(Object.keys(PAYER_STRINGS.en.trades).sort(), Object.keys(VENDOR_CATEGORY_META).sort());
});

const LANDLORD = 'Rent 28,000 and deposit 1,50,000. One month rent is cut for painting when you leave. Full deposit is lost if you leave before 6 months. Refund in 60 days if I am satisfied.';
test('a landlord’s message in everyday words: each risky line is found, in reading order, and what is missing comes last', () => {
  assert.equal(C.guessScenario(LANDLORD), 'rental');
  const traps = C.trapsOf(analyzeAgreementText(LANDLORD, 'rental', 'IN-GEN'), LANDLORD);
  assert.deepEqual(traps.map(t => t.id), ['painting-deduction', 'non-refundable-deposit', 'discretionary-refund', 'missing-inventory']);
  assert.deepEqual(C.marked(LANDLORD, traps).filter(x => x.n.length).map(x => [x.text, x.n]), [['One month rent is cut for painting', [1]], ['Full deposit is lost', [2]], ['if I am satisfied', [3]]]);
});
test('wording that says the opposite is not marked as a trap', () => {
  for (const fair of ['The full deposit is returned within 30 days of handing over the keys.', 'The entire advance is paid back if we cancel.', 'We are satisfied with the menu.']) {
    const found = analyzeAgreementText(fair, 'rental', 'IN-GEN').findings.map(f => f.id);
    assert.ok(!found.includes('non-refundable-deposit') && !found.includes('discretionary-refund'), `${fair}: ${found}`);
  }
});
test('each example is recognised as the kind of deal it is', () => { for (const x of SCENARIOS) assert.equal(C.guessScenario(x.sampleClause), x.id); });
test('marking never changes a character of what they wrote', () => {
  const bits = fc.constantFrom('deposit is non-refundable ', 'no refund ', 'painting ', 'approx ', 'etc. ', 'जमा ', 'at my discretion ', '\n', 'ok ', '50% advance ', '👍 ');
  fc.assert(fc.property(fc.array(bits, {maxLength: 30}).map(a => a.join('')), fc.constantFrom(...SCENARIOS.map(x => x.id)), (text, kind) => {
    const traps = C.trapsOf(analyzeAgreementText(text, kind, 'IN-GEN'), text), parts = C.marked(text, traps);
    assert.equal(parts.map(p => p.text).join(''), text);
    for (const n of parts.flatMap(p => p.n)) assert.ok(n >= 1 && n <= traps.length);
  }));
});
test('text in another script is said to be unread, never clean', () => {
  assert.equal(C.mostlyOtherScript('जमा राशि वापस नहीं होगी'), true);
  assert.equal(C.mostlyOtherScript('முன்பணம் திரும்ப வராது. OK'), true);
  assert.equal(C.mostlyOtherScript(LANDLORD), false);
  assert.equal(C.mostlyOtherScript('1,50,000 / 60'), false);
});

// ---- Paid ahead: worked out by hand ------------------------------------------------------------------------
const deal = over => ({...blank, title: 'Kitchen', client: 'R. Builders', payer: 'sender', currency: 'INR', fee: 200000, items: [], ...over});
const steps = [{id: 'a', title: 'Start', pct: 30, due: ''}, {id: 'b', title: 'Cabinets in', pct: 40, due: ''}, {id: 'c', title: 'Finished', pct: 30, due: ''}];
const now = {fee: 200000, items: [], removed: [], revisions: 2};
const paid = (amount, seq = 1) => ({seq, kind: 'payment_received', actor: 'owner', created: '2026-12-01T00:00:00Z', payload: {amount, method: 'upi', received: '2026-12-01', reference: '', note: ''}});
const done = (milestone_id, seq = 9) => ({seq, kind: 'delivery', actor: 'owner', created: '2026-12-02T00:00:00Z', payload: {delivered: '2026-12-02', note: '', ...(milestone_id ? {milestone_id} : {})}});
const at = (content, entries, adding = 0) => paidAhead(content, now, entries, '2026-12-10', adding);
test('paid ahead: 1,40,000 of 2,00,000 with only the first step due is 80,000 ahead', () => {
  assert.deepEqual(at(deal({milestones: steps}), [paid(60000)], 80000), {paid: 140000, total: 200000, asked: 60000, ahead: 80000, handedOver: false});
  assert.equal(at(deal({milestones: steps}), [paid(60000)]), null, 'the first step is what they agreed to pay to start');
  assert.equal(at(deal({milestones: steps}), [paid(60000), done('b')], 80000), null, 'the cabinets are in, so the second step may be paid');
  assert.equal(at(deal({milestones: steps}), [paid(200000), done()]), null, 'all of it was handed over');
});
test('paid ahead: dates count when their day has come, the deposit when there are no steps', () => {
  const dated = steps.map((m, i) => ({...m, due: ['2026-12-01', '2026-12-10', '2027-01-05'][i]}));
  assert.equal(at(deal({milestones: dated}), [], 140000), null, 'due today is due');
  assert.equal(at(deal({milestones: dated}), [], 140001)?.ahead, 1);
  assert.equal(at(deal({deposit_pct: 25}), [paid(50000)]), null);
  assert.equal(at(deal({deposit_pct: 25}), [paid(50000)], 10000)?.ahead, 10000);
});
test('paid ahead: with no steps and no dates it says so, and it is silent for work you are paid for', () => {
  assert.deepEqual(at(deal(), [], 50000), {paid: 50000, total: 200000, asked: null, ahead: 0, handedOver: false});
  assert.equal(at(deal(), []), null);
  assert.equal(at(deal({payer: 'client', milestones: steps}), [paid(60000)], 80000), null);
  assert.equal(paidAhead(deal({milestones: steps}), {...now, months: 3}, [paid(60000)], '2026-12-10', 80000), null, 'a monthly agreement has its own calendar');
});

// ---- A vendor and the agreement made with them ---------------------------------------------------------------
const vendor = (id, vendorName, projectId = null) => ({id, vendorName, projectId});
const plan = {id: 'ev', vendors: [vendor('v1', 'Saffron Kitchen'), vendor('v2', 'DJ Nikhil'), vendor('v3', 'Lens & Light', 'p9')]};
const made = (project_id, client, created, version = 1) => ({project_id, created, version, content: {client}});
const wait = [{collection: 'ev', vendor: 'v1', at: '2026-12-10T10:00:00.000Z'}];
test('"Get a yes" finds its vendor again, and only the right one', () => {
  assert.deepEqual(joined(plan, [made('p1', ' saffron kitchen', '2026-12-10T10:05:00.000Z')], wait), [{vendor: 'v1', project: 'p1'}]);
  assert.deepEqual(joined(plan, [made('p1', 'Saffron Kitchen', '2026-12-01T10:05:00.000Z')], wait), [], 'an agreement from before is not guessed at');
  assert.deepEqual(joined(plan, [made('p1', 'DJ Nikhil', '2026-12-10T10:05:00.000Z')], wait), [], 'nobody asked for that one');
  assert.deepEqual(joined(plan, [made('p9', 'Saffron Kitchen', '2026-12-10T10:05:00.000Z')], wait), [], 'an agreement belongs to one vendor');
  assert.equal(withLink(plan, 'v1', 'p1').vendors[0].projectId, 'p1');
});

test('a page may hand over an agreement without its title or price; the editor opens it instead of the example', () => {
  const held = new Map(); globalThis.sessionStorage = {getItem: k => held.get(k) ?? null, setItem: (k, v) => held.set(k, v), removeItem: k => held.delete(k)};
  try {
    assert.equal(handToEditor({...blank, notes: 'Agreed with you:\n1. Only real damage'}, '/check'), true);
    assert.equal(takeHanded()?.notes, 'Agreed with you:\n1. Only real damage');
    assert.equal(takeHanded(), null, 'once');
    held.set('scopeflow:guided-draft', '{"title":1}'); assert.equal(takeHanded(), null);
  } finally { delete globalThis.sessionStorage; }
});

// NL-36, NL-37, NL-39: found by clicking through the app as different people.
test('a fee before you can start work is found; ordinary payments are not', () => {
  const found = (x, kind = 'freelance') => C.trapsOf(analyzeAgreementText(x, SCENARIOS.some(s => s.id === kind) ? kind : SCENARIOS[0].id, 'IN-GEN'), x).some(t => t.id === 'pay-to-start');
  for (const x of ['Congratulations, you are selected. Pay a registration fee of Rs 1,999 to start the job.', 'Kindly pay 500 to confirm your position', 'Training fee is refundable after first salary', 'You are shortlisted. Send the starter kit charges today']) assert.ok(found(x), x);
  for (const x of ['Pay 30% before the work starts, the rest on delivery.', 'We pay you 50% to start the project next week from our side', 'Security deposit 50,000 and rent 20,000', 'Land registration and stamp duty are shared equally', 'Registration fee for the stall is 500', 'Training fee 5,000 a month, three classes a week', 'Pay 50% to start the work']) assert.ok(!found(x), x);
});
test('the first line of a new agreement is what is being given, never the money or a greeting', () => {
  for (const [x, want] of [['Catering for 300 guests, Rs. 2,40,000. Advance non refundable.', 'Catering for 300 guests'], ['kitchen painting for Rs 45,000', 'Kitchen painting'], ['Rent 28,000 and deposit 1,50,000.', ''], ['Congratulations! You are selected.', ''], ['Hello Sir,\nwedding photos', ''], ['', '']]) assert.equal(C.firstWork(x), want, x);
});
test('the page about how you are paid has every word in every language', async () => {
  const {PAY_STRINGS} = await import('../../lib/i18n/pay-strings.ts'), en = Object.fromEntries(leaves(PAY_STRINGS.en));
  for (const lang of ['hi', 'ta', 'ar']) {
    const there = Object.fromEntries(leaves(PAY_STRINGS[lang]));
    assert.deepEqual(Object.keys(there).sort(), Object.keys(en).sort());
    for (const [k, line] of Object.entries(en)) { assert.ok(there[k].trim() && there[k] !== line, `${lang}.${k}`); assert.deepEqual(holes(there[k]), holes(line), `${lang}.${k}`); }
  }
  assert.deepEqual(Object.keys(PAY_STRINGS.en).filter(k => !new RegExp('\\bw\\.' + k + '\\b').test(code)), []);
});
