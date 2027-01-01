// Writing an agreement on their page: which questions are asked, of whom, in what order, and that answering always
// gets to the end (docs/new-look.md, NL-53). Pure, seeded.
import '../support/fc-setup.mjs';
import * as AR from '../../lib/i18n/ar-work.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
const {asksFor, missing, lineOfField} = await import('../../lib/write-asks.ts');
const {blank, scopeSchema} = await import('../../lib/scope.ts');
const {UNIVERSAL_VERTICALS, buildUniversalScope} = await import('../../lib/universal-verticals.ts');
const {templates} = await import('../../lib/templates.ts');
const {WORK, SAID} = await import('../../lib/i18n/work-strings.ts');
const {sayText} = await import('../../lib/i18n/work.ts');

const TODAY = '2026-12-01', same = x => x, ids = n => Array.from({length: 60}, (_, i) => `i_t${n}_${i}`);
const item = (title, o = {}) => ({id: 'i_' + title.replace(/\W/g, '').slice(0, 12), title, qty: 1, unit: '', price: null, acceptance: '', ...o});
const draft = (o = {}) => ({...blank, revisions: 0, title: 'Wedding lunch', client: 'Meera', deliverables: 'x', items: [item('Lunch for 250 guests')], fee: 50000, currency: 'INR', due: '2027-02-14', ...o});
const idsOf = s => asksFor(s, TODAY).map(a => a.id);

test('an empty page asks for the name, the person and the work first, and only those cannot be skipped', () => {
  for (const payer of [undefined, 'sender']) {
    const asks = asksFor({...blank, revisions: 0, ...(payer ? {payer} : {})}, TODAY);
    assert.deepEqual(asks.slice(0, 5).map(a => a.id), ['title', 'client', 'items', 'fee', 'due']);
    assert.deepEqual(asks.filter(a => a.must).map(a => a.id), ['title', 'client', 'items']);
  }
  assert.deepEqual(missing({...blank, title: 'ab', client: ' a '}), ['title', 'client', 'items']);
});

test('nobody is asked what does not fit their deal', () => {
  assert.ok(!idsOf(draft()).includes('rounds'), 'a caterer has no rounds of changes');
  const design = {title: 'Cafe identity', items: [item('Logo design')]};
  assert.ok(idsOf(draft(design)).includes('rounds'));
  assert.ok(!idsOf(draft({...design, revisions: 2})).includes('rounds'));
  assert.ok(!idsOf(draft({...design, payer: 'sender'})).some(i => ['rounds', 'needs'].includes(i)), 'the one paying is not asked the worker’s questions');
  const rent = idsOf(draft({title: 'Flat in Indiranagar', items: [item('2BHK flat, monthly rent and security deposit')], payer: 'sender'}));
  assert.ok(!rent.some(i => ['done', 'cancel', 'rounds', 'needs'].includes(i)), rent.join());
  const why = o => asksFor(draft({fee: 0, ...o}), TODAY).find(a => a.id === 'fee').why;
  assert.match(why({}), /if you charge any/); assert.match(why({payer: 'sender'}), /you were told/, 'the one paying charges nothing');
  for (const home of ['வாடகை வீடு', 'किराये का फ़्लैट']) { const s = draft({title: home, items: [item('2BHK')], payer: 'sender', due: ''}); assert.ok(!idsOf(s).some(i => ['done', 'cancel'].includes(i))); assert.equal(asksFor(s, TODAY).find(a => a.id === 'due').ask, 'When do you move in?'); }
  for (const day of ['शादी का खाना', 'திருமண சாப்பாடு', 'Wedding lunch']) assert.equal(asksFor(draft({title: day, items: [item(day)], due: ''}), TODAY).find(a => a.id === 'due').ask, 'When is it?');
  // A trap is a warning for the side that falls into it.
  for (const v of UNIVERSAL_VERTICALS) {
    const s = buildUniversalScope({verticalId: v.id, rawText: '', partyName: 'Asha', yourName: '', subject: '', date: '', enabledSafeguardIds: [], amount: 50000, advancePct: 0, currency: 'INR'}), clean = {...s, notes: '', exclusions: ''};
    const other = {...clean, payer: v.userPays ? undefined : 'sender'};
    assert.deepEqual(idsOf(other).filter(i => i.startsWith('trap:')), [], v.id);
  }
});

test('what is already written is not asked again', () => {
  const s = draft({payment_terms: 'Half now, half after', exclusions: 'Decoration', notes: 'If either side cancels, work done is paid.', client_inputs: [{id: 'c1', title: 'Guest count', due: ''}], items: [item('Lunch for 250 guests', {acceptance: 'Served by 1 pm'})]});
  assert.deepEqual(idsOf(s).filter(i => !i.startsWith('trap:')), []);
  assert.ok(idsOf(draft({due: '2026-11-01'})).includes('past:2026-11-01'));
  assert.ok(idsOf(draft({deposit_pct: 30})).includes('rest') && !idsOf(draft({deposit_pct: 30})).includes('pay'));
  const two = [item('Lunch', {price: 30000}), item('Dinner', {price: 40000})];
  assert.ok(idsOf(draft({items: two})).some(i => i.startsWith('sum:')));
  assert.ok(!idsOf(draft({items: two, fee: 70000})).some(i => i.startsWith('sum:')));
});

/** Any draft the start pages can hand over, and any way of answering it. */
const words = fc.constantFrom('Logo design', 'Lunch for 250 guests', 'Unlimited edits etc.', 'Modular kitchen, as needed', '2BHK flat on rent with deposit', 'Loan to a friend', 'Website and minor fixes', 'மதிய உணவு', 'शादी का खाना');
const anyDraft = fc.record({
  title: fc.oneof(fc.constant(''), words), client: fc.constantFrom('', 'Meera'), payer: fc.constantFrom(undefined, 'sender'),
  items: fc.array(fc.record({title: words, price: fc.constantFrom(null, 0, 1500, 30000)}), {maxLength: 3}), fee: fc.constantFrom(0, 30000, 31500), due: fc.constantFrom('', '2026-01-01', '2027-03-01'),
  deposit_pct: fc.constantFrom(undefined, 50), notes: fc.constantFrom('', 'As needed.', 'ASAP'), exclusions: fc.constantFrom('', 'Printing etc.'),
}).map(d => { const {payer, deposit_pct, items, ...r} = d; return {...blank, revisions: 0, currency: 'INR', ...r, items: items.map((i, n) => item(i.title, {id: 'i_' + n, price: i.price})), ...(payer ? {payer} : {}), ...(deposit_pct ? {deposit_pct} : {})}; });

test('answering, choosing or skipping always reaches the end, never asks the same thing twice, and what comes out can be saved', () => {
  fc.assert(fc.property(anyDraft, fc.array(fc.nat(11), {minLength: 60, maxLength: 60}), (start, choices) => {
    let s = start; const skipped = new Set(), asked = [];
    for (let n = 0; ; n++) {
      const a = asksFor(s, TODAY).find(x => !skipped.has(x.id));
      if (!a) break;
      assert.ok(n < 60, 'it never ends: ' + asked.slice(-5).join()); assert.ok(!asked.includes(a.id), 'asked twice: ' + a.id); asked.push(a.id);
      const c = choices[n], real = a.picks.filter(p => p.apply), p = real[c % (real.length + 1)];
      if (p) s = p.apply(s, same);
      else if (a.write && (a.must || c % 2)) s = a.write(s, a.id === 'title' ? 'Kitchen painting' : a.id === 'client' ? 'Ravi' : '- Two coats\n2. Clean up\nx', ids(n));
      else if (a.kind === 'amount') s = c % 2 ? {...s, fee: 45000} : s;
      else if (a.kind === 'date') s = c % 2 ? {...s, due: '2027-05-01'} : s;
      if (asksFor(s, TODAY).some(x => x.id === a.id)) { assert.ok(!a.must, 'a needed answer did not count: ' + a.id); skipped.add(a.id); }
    }
    assert.deepEqual(missing(s), []);
    const ok = scopeSchema.safeParse(s); assert.ok(ok.success, JSON.stringify(ok.error?.issues));
  }));
});

test('a list written with bullets or numbers becomes clean lines of work', () => {
  const a = asksFor({...blank, title: 'Paint', client: 'Ravi'}, TODAY)[0];
  assert.deepEqual(a.write(blank, '- Two coats\n\n2) Clean up\n• 3 rooms', ids(1)).items.map(i => i.title), ['Two coats', 'Clean up', '3 rooms']);
});

test('every question, reason, choice and clause is there in Hindi and Tamil', () => {
  const vary = s => [s, {...s, payer: 'sender'}, {...s, notes: '', exclusions: '', payment_terms: undefined, milestones: undefined, deposit_pct: undefined, client_inputs: [], items: s.items?.map(i => ({...i, acceptance: ''}))}, {...s, due: ''}, {...s, due: '2026-01-01'}, {...s, deposit_pct: 30, payment_terms: undefined, milestones: undefined}, {...s, fee: 1}, {...s, fee: 0}, {...s, title: '', client: '', items: []}, {...s, items: []}, {...s, revisions: 0}, {...s, client_inputs: [{id: 'c1', title: 'Photos', due: '2028-01-01'}]}];
  const drafts = [...templates.map(t => t.scope ?? t.content ?? t), ...UNIVERSAL_VERTICALS.map(v => buildUniversalScope({verticalId: v.id, rawText: '', partyName: 'Asha', yourName: '', subject: '', date: '', enabledSafeguardIds: [], amount: 50000, advancePct: 0, currency: 'INR'})), draft({items: [item('Lunch etc.', {price: 100}), item('Unlimited edits', {price: 200})]})].filter(s => s?.items);
  assert.ok(drafts.length > 10);
  const lines = new Set();
  for (const d of drafts) for (const base of vary(d)) for (const s of [base, {...base, payer: base.payer ? undefined : 'sender'}]) for (const a of asksFor(s, TODAY)) {
    for (const x of [a.ask, a.why, a.hint, ...a.picks.map(p => p.label)]) if (x) lines.add(x);
    for (const p of a.picks) p.apply?.(s, x => { lines.add(x); return x; });
  }
  assert.ok(lines.size > 80, String(lines.size));
  const own = x => /^[\d₹$€£.,\s]+$/.test(x), bad = [];
  for (const x of lines) if (!own(x) && x !== 'SEO') for (const lang of ['hi', 'ta', 'ar']) if (sayText(lang === 'ar' ? AR : {WORK, SAID}, lang, x) === x) bad.push(lang + ': ' + x);
  assert.deepEqual(bad, []);
});

test('a field the server refuses leads to a line that can be opened', () => {
  for (const k of ['title', 'client', 'deliverables', 'items', 'fee', 'due', 'payment_terms', 'milestones', 'deposit_pct', 'notes', 'exclusions', 'client_inputs', 'revisions', 'tax_pct', 'language']) assert.ok(lineOfField(k), k);
  assert.equal(lineOfField('something_else'), null);
});
