// The plan of an event in the new look: days, places, people, and what someone types for money.
import '../../lib/i18n/ar-app.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import fc from 'fast-check';
const {PLAN_STRINGS} = await import('../../lib/i18n/plan-strings.ts');
const {PAYER_STRINGS} = await import('../../lib/i18n/payer-strings.ts');
const P = await import('../../lib/event-plan.ts');
const {COLLECTION_BLUEPRINTS} = await import('../../lib/event-collections.ts');
const {itemLine} = await import('../../lib/scope.ts');

const holes = s => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]))].sort();
const leaves = (o, at = '') => Object.entries(o).flatMap(([k, v]) => typeof v === 'string' ? [[at + k, v]] : leaves(v, at + k + '.'));
const LANGS = Object.keys(PLAN_STRINGS);
const plan = (kind = 'marriage', o = {}, lang = 'en') => P.newPlan(kind, {title: 'Our wedding', city: 'Mysuru', startDate: '2027-02-10', currency: 'INR', rules: 'IN-GEN', ...o}, PLAN_STRINGS[lang]);
const day = iso => iso;

test('every word of the plan page exists in every language, with the same blanks, and none is left over', () => {
  const en = Object.fromEntries(leaves(PLAN_STRINGS.en));
  for (const lang of LANGS) {
    const there = Object.fromEntries(leaves(PLAN_STRINGS[lang]));
    assert.deepEqual(Object.keys(there).sort(), Object.keys(en).sort(), lang);
    for (const [k, line] of Object.entries(en)) { assert.ok(there[k].trim(), `${lang}.${k}`); assert.deepEqual(holes(there[k]), holes(line), `${lang}.${k}`); }
  }
  const code = ['app/look/plan-page.tsx', 'app/look/event-page.tsx', 'app/look/plans.tsx', 'lib/event-plan.ts'].map(f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8')).join('\n');
  assert.deepEqual(Object.keys(PLAN_STRINGS.en).filter(k => !new RegExp('\\.' + k + '\\b').test(code)), ['full', 'gone'], 'the two a PlanProblem names');
});

test('a new plan is written in the reader’s language and currency, and its unbooked roles are not people', () => {
  for (const lang of LANGS) for (const {kind} of COLLECTION_BLUEPRINTS) {
    const words = PLAN_STRINGS[lang].kinds[kind], c = plan(kind, {currency: 'KES'}, lang);
    assert.deepEqual([c.currency, c.startDate], ['KES', '2027-02-10']);
    assert.deepEqual(c.subEvents.map(d => d.title), words.days, `${lang} ${kind}`);
    assert.equal(c.subEvents[0].eventDate, '2027-02-10');
    assert.ok(c.subEvents.slice(1).every(d => d.eventDate === ''), 'no date is guessed');
    assert.deepEqual(c.vendors.map(P.roleOf), words.people);
    assert.ok(c.vendors.every(P.notBooked));
  }
  assert.equal(P.notBooked({vendorName: 'Gupta Caterers'}), false);
});

test('money as people type it', () => {
  for (const [text, n] of [['1,50,000', 150000], ['₹25 000', 25000], ['1.5 lakh', 150000], ['2 लाख', 200000], ['3 லட்சம்', 300000], ['40k', 40000], ['1 crore', 10000000], ['1.500,50', 1500.5], ['1,500.50', 1500.5], ['Rs. 900', 900], ['', 0], ['ask later', null], ['500/-', 500], ['12-15', null], ['10000 – 12000', null], ['-500', null]]) assert.equal(P.typedAmount(text), n, text);
  fc.assert(fc.property(fc.integer({min: 0, max: 99_999_999}), n => { assert.equal(P.typedAmount(n.toLocaleString('en-IN')), n); assert.equal(P.typedAmount(n.toLocaleString('en-US')), n); assert.equal(P.typedAmount(String(n)), n); }));
});

test('the dates at the top always follow the days', () => {
  const c = plan('marriage'), d = c.subEvents[1];
  assert.deepEqual([P.putDay(c, {...d, eventDate: '2027-02-08'}).startDate, P.putDay(c, {...d, eventDate: '2027-02-08'}).endDate], ['2027-02-08', '2027-02-10']);
  fc.assert(fc.property(fc.array(fc.constantFrom('', '2027-01-05', '2027-02-08', '2027-03-01'), {minLength: 6, maxLength: 6}), dates => {
    const out = P.spanned({...c, subEvents: c.subEvents.map((x, i) => ({...x, eventDate: dates[i]}))}), real = dates.filter(Boolean).sort();
    if (real.length) assert.deepEqual([out.startDate, out.endDate], [real[0], real.length > 1 ? real.at(-1) : '']); else assert.equal(out.startDate, c.startDate);
  }));
});

test('a changed day says what changed and touches only the people booked for it', () => {
  const c = plan('custom'), d = c.subEvents[0], v = (id, name, sub) => ({id, vendorName: name, category: 'other', subEventId: sub, projectId: null, agreementStatus: 'none'});
  assert.deepEqual(P.dayChanges(d, {...d, venueName: ' Lotus Hall ', guestCount: 80}), [{what: 'place', from: '', to: 'Lotus Hall'}, {what: 'guests', from: '', to: '80'}]);
  assert.deepEqual(P.dayChanges(d, {...d, coordinatorName: 'Ravi'}), []);
  const full = {...c, vendors: [v('1', 'Gupta', d.id), v('2', 'Everyone', null), v('3', 'Other day', 'x'), v('4', 'Caterer (to book)', d.id)]};
  assert.deepEqual(P.touched(full, d.id).map(x => x.id), ['1', '2']);
  assert.deepEqual(P.removeDay(full, d.id).vendors.map(x => x.subEventId), [null, null, 'x', null]);
});

test('a form opened before "Get a yes" does not cut the agreement loose', () => {
  const c = plan('marriage'), old = c.vendors[0], linked = {...c, vendors: c.vendors.map((v, i) => i ? v : {...v, projectId: 'p1', agreementStatus: 'pending_review'})};
  const after = P.putPerson(linked, {...old, vendorName: 'Gupta Caterers'});
  assert.deepEqual([after.vendors[0].vendorName, after.vendors[0].projectId, after.vendors[0].agreementStatus], ['Gupta Caterers', 'p1', 'pending_review']);
});

test('the first draft of an agreement is in the writer’s language, with what was paid', () => {
  for (const lang of LANGS) {
    const c = plan('marriage', {title: 'X'}, lang), v = {...c.vendors[0], vendorName: 'Gupta', deliverables: '', agreedFee: 300000, advancePaid: 150000, paymentDueDate: '2027-02-09'};
    const s = P.planScope(c, v, PLAN_STRINGS[lang], PAYER_STRINGS[lang].trades, day), all = [s.title, s.deliverables, s.exclusions, s.payment_terms, s.notes].join('\n');
    assert.match(s.payment_terms, /1,50,000[\s\S]*1,50,000[\s\S]*2027-02-09/);
    assert.equal(s.exclusions, PLAN_STRINGS[lang].dealExtra);
    assert.equal(s.deliverables, s.items.map(itemLine).join('\n'));
    if (lang !== 'en') assert.doesNotMatch(all.replace(/INR|UPI/g, ''), /[A-Za-z]{4,}/, `${lang}: ${all}`);
  }
});
