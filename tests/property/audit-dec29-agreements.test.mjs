// Audit of 29 December 2026, the agreements area: one test per finding, named by its id. Pure: lib/* only, no server,
// no network. The parts that need the server or the database are in tests/ws-audit-dec29-agreements.mjs.
import '../support/fc-setup.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fc} from '../support/property.mjs';

const L = await import('../../lib/ledger.ts');
const R = await import('../../lib/retainer.ts');
const AT = await import('../../lib/agreement-totals.ts');
const V = await import('../../lib/invoice-server.ts');
const ST = await import('../../lib/statement.ts');
const MV = await import('../../app/review/[token]/money-view.ts');
const P = await import('../../lib/advisor-patch.ts');
const D = await import('../../lib/diff.ts');
const S = await import('../../lib/scope.ts');
const E = await import('../../lib/deal-extractor.ts');
const DD = await import('../../lib/deal-draft.ts');
const RC = await import('../../lib/rate-card-core.ts');
const N = await import('../../lib/lint.ts');
const RD = await import('../../lib/radar.ts');
const SG = await import('../../lib/stage.ts');
const {otherEdits} = await import('../../lib/other-edits.ts');

const scope = (over = {}) => S.scopeSchema.parse({title: 'Social posts', client: 'Kaveri Foods', deliverables: 'Social posts', exclusions: '', fee: 1000, currency: 'INR', revisions: 2, due: '', notes: '', ...over});
const posts = (over = {}, qty = 10) => scope({fee: 1000, items: [{id: 'post', title: 'Post', qty, unit: 'posts', price: null, acceptance: '', unit_price: 100}], engagement: 'retainer', retainer: {period: 'monthly', quotas: [{item_id: 'post', qty}], carry_over: 'cap'}, ...over});
const entry = (seq, kind, payload, version = 1, actor = 'owner') => ({seq, kind, payload, baseline_version: version, actor, created: `2026-10-07T09:00:${String(seq).padStart(2, '0')}.000Z`, payload_hash: '', prev_hash: '', hash: 'h' + seq});

/** A retainer's record written the way app/api/scopes/[id]/periods does it, version by version. */
function book() {
  const entries = [], versions = [];
  const own = () => entries.filter(e => e.baseline_version === versions.at(-1).version);
  const now = () => { const v = versions.at(-1); return L.computeAgreement(v.content, v.version, own(), L.earlierRetainer(versions, entries, v.version)); };
  const add = (kind, payload, actor) => { const e = entry(entries.length + 1, kind, payload, versions.at(-1).version, actor); entries.push(e); return e; };
  return {
    entries, versions, now, add,
    approve: content => { versions.push({version: versions.length + 1, content}); if (versions.length > 1) add('baseline_superseded', {from: versions.length - 1, to: versions.length}, 'system'); },
    open: period => add('period_open', {period, ...R.periodBounds(period), quotas: R.openingQuotas(versions.at(-1).content, now().retainer, period, L.earlierRetainer(versions, entries, versions.at(-1).version))}),
    use: (period, qty) => { const over = R.overageOf(now().retainer, {period, item_id: 'post', qty}); add('usage', {period, item_id: 'post', qty, date: period + '-15', note: ''}); return over; },
    close: period => add('period_close', {period, lines: R.closingLines(now().retainer, period), overage_cos: []}),
    line: period => now().retainer.periods.find(p => p.period === period).lines[0],
    co: (fee, outcome = 'approved', more = {}) => { const c = add('change_order', {title: 'Extra', reason: '', request_quote: '', add_items: [], remove_item_ids: [], fee_delta: fee, days_delta: 0, revisions_delta: 0, ...more}); add('settle', {ref_seq: c.seq, outcome, signer: 'Meera', comment: 'x'}, 'client'); return c; },
  };
}

// ---- AGR-01: a retainer replaced by a new version ----------------------------------------------------
test('AGR-01: months already started stay agreed, at their own fee, when a new version replaces the retainer', () => {
  const b = book();
  b.approve(posts());
  b.open('2026-08'); b.close('2026-08'); b.open('2026-09'); b.co(500); b.co(70, 'declined'); b.close('2026-09'); b.open('2026-10');
  assert.equal(b.now().fee_to_date, 3500);
  b.approve(posts({fee: 1500, tax_label: 'GST', tax_pct: 18}));
  // October goes on under version 2: one month, at the new fee. August and September stay, and so does the change order.
  let a = b.now();
  assert.deepEqual([a.months, a.earlier, a.fee_to_date], [1, {months: 2, fee_minor: 250000, at: [{months: 2, fee_minor: 100000}], taxed: [{label: 'Tax', pct: 0, fee_minor: 250000}]}, 4000]);
  b.open('2026-10');
  assert.equal(b.now().fee_to_date, 4000, 'opening the same month under version 2 adds nothing');
  b.open('2026-11');
  a = b.now();
  assert.deepEqual([a.months, a.earlier.months, a.fee_to_date], [2, 2, 5500]);

  // Every page that shows the total says the same. By hand: 2,500 agreed without tax, and 3,000 at 18% (540): 6,040, not 6,490.
  const v2 = b.versions[1].content, own = b.entries.filter(e => e.baseline_version === 2), earlier = L.earlierRetainer(b.versions, b.entries, 2);
  const t = AT.agreementTotals(v2, own, {earlier});
  assert.deepEqual([t.fee, t.total], [550000, 604000]);
  const page = MV.agreementNow(v2, own, 0, 0, earlier);
  assert.deepEqual([page.fee, page.earlier.at], [550000, [{months: 2, fee_minor: 100000}]]);
  const project = {client_gstin: null, client_state: null, client_address: null};
  assert.equal(V.agreementMoney(v2, b.entries, 2, {tax_id: '', gst_state: '', sac_code: '', lut_arn: ''}, project, earlier).total, 604000, 'what can be invoiced');
  const st = ST.statementModel({project_id: 'p', version: 2, content: v2, agreement: a, entries: b.entries, generated: '2026-11-20T00:00:00Z'});
  assert.deepEqual([st.fee, st.total, st.balance], [5500, 6040, 6040]);
});

test('AGR-01: a month closed before the change is not merged into the new version’s first month', () => {
  const b = book();
  b.approve(posts()); b.open('2026-09'); b.close('2026-09');
  b.approve(posts({fee: 1500}));
  assert.equal(b.now().fee_to_date, 2500);
});

test('AGR-01: an older version in another currency, or one that is no retainer, adds no money', () => {
  for (const [first, months] of [[posts({currency: 'USD'}), 0], [scope(), 0]]) {
    const b = book();
    b.approve(first); if (first.retainer) b.open('2026-09'); b.co(500);
    b.approve(posts());
    b.open('2026-10');
    assert.deepEqual([b.now().earlier?.months ?? 0, b.now().fee_to_date], [months, 1000]);
  }
});

test('AGR-01: unused work moves into the new version’s first month, and a month already begun is not granted twice', () => {
  const carried = book();
  carried.approve(posts()); carried.open('2026-09'); carried.use('2026-09', 4); carried.close('2026-09');
  carried.approve(posts({}, 12));
  carried.open('2026-10');
  assert.deepEqual([carried.line('2026-10').quota, carried.line('2026-10').carried], [12, 6]);

  // October began under version 1 with 6 carried over and 9 used; version 2 grants 12 a month.
  const midway = book();
  midway.approve(posts()); midway.open('2026-09'); midway.use('2026-09', 4); midway.close('2026-09'); midway.open('2026-10'); midway.use('2026-10', 9);
  midway.approve(posts({}, 12));
  midway.open('2026-10');
  assert.equal(midway.line('2026-10').allowance, 12 + 6 - 9);
  assert.equal(midway.use('2026-10', 9), 0);
  assert.equal(midway.use('2026-10', 1), 1);

  // Work that lapsed under a version without carry-over does not come back.
  const lapsed = book();
  lapsed.approve(posts({retainer: {period: 'monthly', quotas: [{item_id: 'post', qty: 10}], carry_over: 'none'}})); lapsed.open('2026-09'); lapsed.close('2026-09');
  lapsed.approve(posts()); lapsed.open('2026-10');
  assert.equal(lapsed.line('2026-10').carried, 0);
});

test('AGR-01: a month the replaced version closed, or went past, is not opened again', () => {
  const b = book();
  b.approve(posts()); b.open('2026-08'); b.close('2026-08'); b.open('2026-10');
  b.approve(posts());
  const earlier = L.earlierRetainer(b.versions, b.entries, 2);
  assert.match(R.earlierBlocks(earlier, '2026-08'), /closed under version 1/);
  assert.match(R.earlierBlocks(earlier, '2026-09'), /later period/);
  assert.deepEqual([R.earlierBlocks(earlier, '2026-10'), R.earlierBlocks(earlier, '2026-11')], [null, null]);
});

// ---- AGR-02: carry-over while the earlier month is open -----------------------------------------------
test('AGR-02: units carried into the next month are used once, in either month', () => {
  // September stays open; October opens with its ten.
  const b = book();
  b.approve(posts()); b.open('2026-09'); b.open('2026-10');
  assert.equal(b.line('2026-10').carried, 10);
  assert.equal(b.use('2026-10', 20), 0, 'October may use its own ten and September’s');
  assert.equal(b.use('2026-09', 10), 10, 'then September has none left: all ten are over');
  assert.deepEqual([b.line('2026-09').used, b.line('2026-09').over], [10, 10]);

  // The other way round: work of September written down late takes its units back from October, and nothing is over.
  const late = book();
  late.approve(posts()); late.open('2026-09'); late.open('2026-10');
  assert.equal(late.use('2026-09', 4), 0);
  assert.deepEqual([late.line('2026-10').carried, late.line('2026-10').allowance], [6, 16]);
  assert.equal(late.use('2026-10', 16), 0);
  assert.equal(late.use('2026-10', 1), 1);
  late.close('2026-09');
  assert.deepEqual([late.line('2026-09').left, late.entries.at(-1).payload.lines[0].carry_out], [6, 6]);
});

test('AGR-02: whatever the order of the work, two years of open months never give away more than their quotas', () => {
  const month = n => `${2026 + Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}`;
  fc.assert(fc.property(fc.array(fc.oneof(fc.constant('open'), fc.record({back: fc.nat(3), qty: fc.integer({min: 1, max: 14})}), fc.record({close: fc.nat(3)})), {maxLength: 30}), steps => {
    const b = book(); b.approve(posts()); b.open(month(0));
    let opened = 1, used = 0, over = 0;
    for (const s of steps) {
      if (s === 'open') b.open(month(opened++));
      else {
        const at = month(Math.max(0, opened - 1 - (s.back ?? s.close)));
        if (b.now().retainer.periods.find(p => p.period === at).closed_seq) continue;
        if (s.qty) { used += s.qty; over += b.use(at, s.qty); } else b.close(at);
      }
      for (const p of b.now().retainer.periods) for (const l of p.lines) assert.ok(l.left >= 0 && l.carried >= 0 && l.carried <= 10 && (l.moved ?? 0) <= l.left + 1e-9, JSON.stringify(l));
    }
    assert.ok(used - over <= 10 * opened, `${used} used, ${over} over, in ${opened} months`);
    assert.equal(b.now().retainer.periods.reduce((n, p) => n + p.lines[0].over, 0), over, 'the counters show the overage that was billed');
  }));
});

test('AGR-02: a closed month reads as it was closed', () => {
  // Written before the fix: September used ten after October had taken them, and closed with nothing over.
  const b = book();
  b.approve(posts()); b.open('2026-09'); b.open('2026-10');
  b.add('usage', {period: '2026-10', item_id: 'post', qty: 20, date: '2026-10-15', note: ''});
  b.add('usage', {period: '2026-09', item_id: 'post', qty: 10, date: '2026-09-15', note: ''});
  b.add('period_close', {period: '2026-09', lines: [{item_id: 'post', quota: 10, carried: 0, used: 10, over: 0, carry_out: 0}], overage_cos: []});
  const l = b.line('2026-09');
  assert.deepEqual([l.quota, l.used, l.over, l.left], [10, 10, 0, 0]);
});

// ---- AGR-03: a delivery the client refused -------------------------------------------------------------
test('AGR-03: the creator cannot record an acceptance over the client’s signed objection; the client still can', () => {
  const content = scope(), a = L.computeAgreement(content, 1, []);
  const log = [entry(1, 'delivery', {delivered: '2026-10-05', note: ''}), entry(2, 'delivery_objected', {delivery_seq: 1, objected: '2026-10-06', reason: 'One is missing', signer: 'Meera'}, 1, 'client')];
  const check = (actor, more) => L.checkEntry('delivery_accepted', {accepted: '2026-10-07', delivery_seq: 1, item_ids: [], evidence: '', note: '', deemed: false, ...more}, content, a, actor, {deliveries: L.deliveriesOf(log)});
  assert.match(check('owner'), /only they can accept it/);
  assert.equal(check('client', {signer: 'Meera'}), null);
  // An acceptance recorded that way before the fix keeps reading as the creator’s statement.
  assert.equal(L.deliveriesOf([...log, entry(3, 'delivery_accepted', {delivery_seq: 1, accepted: '2026-10-07'})])[0].state, 'recorded');
});

test('AGR-03: a signed answer whose dated copy was never written still counts', () => {
  const log = [entry(1, 'delivery', {delivered: '2026-10-05', note: '', milestone_id: 'm1'}), entry(2, 'delivery_objected', {delivery_seq: 1, objected: '2026-10-06', reason: 'One is missing', signer: 'Meera'}, 1, 'client'),
    entry(3, 'delivery_accepted', {delivery_seq: 1, accepted: '2026-10-09', signer: 'Meera'}, 1, 'client')];
  const row = (accepted_on, objection_on, objection_removed_on, seq) => ({milestone_id: 'm1', delivered_on: '2026-10-05', accepted_on, objection_on, objection_removed_on, evidence: `Answered by Meera on the review link, entry ${seq}`, created: log[seq - 1].created});
  const both = [row(null, '2026-10-06', null, 2), row('2026-10-09', '2026-10-06', '2026-10-09', 3)];
  assert.deepEqual(V.withSignedAnswers([], log), both);
  assert.deepEqual(V.withSignedAnswers([both[0]], log), both);
  assert.equal(V.withSignedAnswers(both, log), both, 'nothing is added when both are there');
});

// ---- AGR-11: the advisor's patches ---------------------------------------------------------------------
const patchOf = o => P.extractAdvisorPatch('Ready:\n```contractlock-patch\n' + JSON.stringify(o) + '\n```').patch;
const row = (title, over = {}) => ({title, qty: 1, unit: '', price: 100, acceptance: '', ...over});

test('AGR-11: a line that stays keeps its id, and a retainer’s monthly quantities follow the list', () => {
  const now = posts({client_inputs: [{id: 'c1', title: 'Photos', due: ''}], milestones: [{id: 'm1', title: 'First half', pct: 50, due: ''}, {id: 'm2', title: 'Second half', pct: 50, due: ''}]});
  const next = P.mergeDraftPatch(now, patchOf({items: [row('Report'), row(' post', {qty: 12, unit: 'posts'})], client_inputs: [row('photos')], milestones: [{title: 'Second half', pct: 60}, {title: 'Sign-off', pct: 40}]}));
  assert.equal(next.items[1].id, 'post');
  assert.notEqual(next.items[0].id, 'post');
  assert.deepEqual(next.retainer.quotas, [{item_id: next.items[0].id, qty: 1}, {item_id: 'post', qty: 12}]);
  assert.deepEqual([next.client_inputs[0].id, next.milestones[0].id], ['c1', 'm2']);
  assert.ok(!['m1', 'm2'].includes(next.milestones[1].id));
  assert.equal(S.newScopeSchema.safeParse(next).success, true);
  // Two lines with the same name get two ids.
  const twins = P.mergeDraftPatch(now, patchOf({items: [row('Post'), row('Post')]})).items.map(i => i.id);
  assert.equal(new Set(twins).size, 2);
});

test('AGR-11: a value the agreement cannot hold is left out, not bent into another one', () => {
  assert.equal(patchOf({fee: 25_000_000}).fee, 25_000_000, 'more than one crore is a price like any other');
  for (const bad of [{fee: -5}, {fee: 1e11}, {tax_pct: 120}, {revisions: 2.5}, {revisions: 90}, {deposit_pct: -1}, {title: 'ab'}, {client: 'A'}, {due: '2026-02-30'},
    {milestones: [{title: 'Start', pct: 50}, {title: 'End', pct: 49.5}]}, {milestones: [{title: 'Start', pct: 100}, {title: 'End', pct: -1}]},
    {items: [row('Logo'), row('Print', {price: -10})]}, {items: [row('Logo', {qty: 20000})]}, {items: [row('Logo'), {qty: 2}]}, {items: Array.from({length: 61}, (_, n) => row('Line ' + n))}, {client_inputs: [{title: 'x'}]}])
    assert.equal(patchOf(bad), null, JSON.stringify(bad).slice(0, 80));
  assert.equal(patchOf({deposit_pct: 12.5}).deposit_pct, 12.5);
  assert.equal(patchOf({items: Array.from({length: 45}, (_, n) => row('Line ' + n))}).items.length, 45, 'no line is dropped');
  assert.deepEqual(patchOf({items: [row('Workshop', {qty: 2.5, unit: 'days'})]}).items[0], {title: 'Workshop', qty: 1, unit: '2.5 days', acceptance: '', price: 100});
  assert.equal(patchOf({milestones: [{title: 'Start', pct: 50, due: '2026-02-30'}, {title: 'End', pct: 50}]}).milestones[0].due, '');
});

test('AGR-11: a clause that does not fit is not cut in half', () => {
  const full = scope({notes: 'n'.repeat(2990)});
  assert.equal(P.mergeDraftPatch(full, patchOf({append_notes: 'Not refundable unless the client cancels.'})).notes, full.notes);
});

// ---- AGR-16 to AGR-22 ------------------------------------------------------------------------------------
test('AGR-16: a changed price is told in the currency each version was priced in', () => {
  const at = (currency, price) => scope({currency, items: [{id: 'a', title: 'Logo', price}]});
  const line = (a, b) => D.semanticDiff(a, b).filter(c => c.kind === 'item_changed').map(c => D.describeChange(c, b.currency));
  assert.deepEqual(line(at('USD', 100), at('INR', 8500)), [`Changed: Logo (price ${S.formatMoney(100, 'USD')} → ${S.formatMoney(8500, 'INR')})`]);
  assert.deepEqual(line(at('INR', 100), at('INR', 200)), [`Changed: Logo (price ${S.formatMoney(100, 'INR')} → ${S.formatMoney(200, 'INR')})`]);
});

test('AGR-17: a new version cannot name a deliverable twice or one that is not there, two prices that differ, or the year 0', () => {
  const say = s => { const r = S.newScopeSchema.safeParse(s); return r.success ? null : r.error.issues[0].message; };
  const quotas = q => ({...posts(), retainer: {period: 'monthly', quotas: q, carry_over: 'none'}});
  assert.match(say(quotas([{item_id: 'post', qty: 1}, {item_id: 'post', qty: 2}])), /one monthly quantity/);
  assert.match(say(quotas([{item_id: 'gone', qty: 1}])), /not in the list/);
  const priced = price => ({...scope(), items: [{id: 'a', title: 'Post', qty: 3, unit: '', price, unit_price: 100, acceptance: ''}]});
  assert.match(say(priced(100)), /two that differ/);
  assert.deepEqual([say(priced(300)), say(priced(null))], [null, null]);
  for (const over of [{due: '0000-01-01'}, {client_inputs: [{id: 'c', title: 'Photos', due: '0000-01-01'}]}, {milestones: [{id: 'm', title: 'All', pct: 100, due: '0000-01-01'}]}]) assert.equal(say({...scope(), ...over}), 'Use a valid date');
  // Text signed before the rule still reads, byte for byte.
  assert.equal(S.scopeSchema.safeParse(quotas([{item_id: 'gone', qty: 1}])).success, true);
});

test('AGR-18: amounts in a quote are read as written', () => {
  const read = E.parseMoneyFromText, first = t => E.moneyIn(t)[0] && DD.quoteMoney(t, 'INR');
  assert.deepEqual(read('5L water, $4,200'), {currency: 'USD', amount: 4200});
  assert.deepEqual(read('One 5L water can a day'), {currency: 'INR', amount: null});
  assert.deepEqual(read('$12.50 a seat'), {currency: 'USD', amount: 12.5});
  assert.deepEqual(read('The flat is 1.5 crore'), {currency: 'INR', amount: 15000000});
  assert.deepEqual(read('₹2.25 Cr, token Rs 5 lakh'), {currency: 'INR', amount: 22500000});
  assert.deepEqual(read('Budget 5L for the kitchen'), {currency: 'INR', amount: 500000});
  assert.deepEqual(read('₹1,50,000 or about $1,800'), {currency: 'INR', amount: 150000});
  assert.deepEqual(read('45k all in'), {currency: 'INR', amount: 45000});
  assert.deepEqual([first('₹5,000 (about $60)'), first('1.5 crore for the flat'), first('$12.50 each'), first('Rs 6.8L')].map(m => [m.currency, m.amount]), [['INR', 5000], ['INR', 15000000], ['USD', 12.5], ['INR', 680000]]);
});

test('AGR-19: a rate card prices a real quantity, and a multiplier once', () => {
  const card = {items: [], multipliers: [{id: 'rush', label: 'Rush', pct: 25}]}, item = {id: 'a', title: 'Reel', unit: '', unit_price_minor: 10000, currency: 'INR', tax_pct: 0, tags: []};
  for (const qty of [Infinity, NaN, 0, -1]) assert.throws(() => RC.priceLine(item, qty, [], card), /Quantity must be positive/);
  const line = RC.priceLine(item, 1, ['rush', 'rush'], card);
  assert.deepEqual([line.subtotal_minor, RC.coFromLine(line, 'x').rate_card.multipliers], [12500, ['rush']]);
});

test('AGR-20: a gap between the items and the fee is seen in the currency’s own smallest unit', () => {
  const rules = (currency, price, fee) => N.lintScope(scope({currency, fee, items: [{id: 'a', title: 'Logo', price, acceptance: 'Files sent'}]})).issues.map(i => i.rule);
  assert.ok(rules('KWD', 100.003, 100).includes('fee-mismatch'));
  assert.ok(!rules('KWD', 100.003, 100.003).includes('fee-mismatch'));
  assert.ok(rules('INR', 100.01, 100).includes('fee-mismatch'));
});

test('AGR-20: a safeguard that does not fit is not added in half, nor said to be added', () => {
  const full = scope({title: 'Flat rental', items: [{id: 'a', title: 'Flat rent and security deposit', price: 1000}], notes: 'n'.repeat(2990), exclusions: 'x'.repeat(2990)});
  let clauses = 0;
  for (const i of N.lintScope(full).issues) {
    const fixed = N.applySmartFix(full, i);
    if (['vertical-trap', 'category-exclusions', 'round-definition', 'stamp-duty'].includes(i.rule)) { clauses++; assert.equal(fixed, null, i.rule); }
    else if (fixed) assert.equal(fixed.next.notes, full.notes, i.rule);
  }
  assert.ok(clauses >= 3);
  const room = N.applySmartFix(scope({title: 'Flat rental'}), N.lintScope(scope({title: 'Flat rental'})).issues.find(i => i.rule === 'vertical-trap'));
  assert.ok(room.next.notes.length > 20);
});

test('AGR-20: the radar names the check whose answer it shows, and answers for the verdict it gives', async () => {
  const s = scope({items: [{id: 'a', title: 'Logo', price: 1000}], exclusions: 'Hosting'}), a = {...L.computeAgreement(s, 1, []), revisions_used: 2};
  // "Make it calmer" shares no word with the scope; the meaning match puts it with the revision rounds, all used.
  const clauses = RD.clausesOf(s, a), base = RD.keywordRadar('Qwerty zxcvb', s, a);
  const r = RD.semanticRadar(base, [{id: 'R1', score: 0.9}, {id: clauses[0].id, score: 0.2}], 'Qwerty zxcvb', s, a);
  assert.equal(r.verdict, 'revision');
  assert.match(r.reply, /used the 2 revision rounds/);
  assert.equal(r.change_order.revisions_delta, 1);
  const config = {provider: 'openai', key: 'test', model: 'm', url: 'http://localhost/none'}, down = () => { throw new Error('down'); };
  assert.match((await RD.scopeRadar('Qwerty zxcvb', s, a, {config, fetchImpl: down})).note, /this is the keyword check/);
  const embeddings = {provider: 'openai', key: 'test', model: 'm', url: 'http://localhost/none', baseUrl: 'http://localhost/none'};
  const both = await RD.scopeRadar('Qwerty zxcvb', s, a, {config, embeddings, fetchImpl: async (_u, init) => {
    const input = JSON.parse(init?.body ?? '{}').input;
    if (!Array.isArray(input)) throw new Error('down');
    return new Response(JSON.stringify({data: input.map((t, index) => ({index, embedding: index === 0 || /revision round/.test(t) ? [1, 0] : [0, 1]}))}), {headers: {'Content-Type': 'application/json'}});
  }});
  assert.equal(both.engine, 'embedding');
  assert.match(both.note, /this is the meaning match/);
});

test('AGR-22: a project paid in full, or one where you pay, never asks how to pay you', () => {
  const next = over => SG.nextStep({saved: true, status: 'approved', noPayDetails: true, ...over}).id;
  assert.deepEqual([next({}), next({paidInFull: true}), next({youPay: true})], ['pay_details', 'paid_in_full', 'agreed_you_pay']);
  // An open request does not hide which version applies.
  const steps = SG.trackerSteps({saved: true, status: 'pending', inForce: 1, openRequests: 1});
  assert.deepEqual(steps.slice(2).map(s => s.note), ['1 request to answer', 'Version 1 applies']);
});

test('AGR-22: every term another tab changed is named', () => {
  const s = scope();
  for (const [over, word] of [[{client_inputs: [{id: 'c', title: 'Photos', due: ''}]}, /what the client provides/], [{fx: {currency: 'USD', rate: 1, as_of: '2026-10-01', source: 'ECB'}}, /second currency/], [{revision_bank: {unit: 'hours', amount: 5}}, /revision bank/],
    [{engagement: 'retainer'}, /monthly terms/], [{tds: {rate_pct: 10}}, /tax/], [{msmed: {}}, /payment terms/], [{payer: 'sender'}, /payment terms/], [{client_country: 'IN'}, /country/], [{language: 'hi'}, /language/]]) assert.match(otherEdits(s, {...s, ...over}), word);
  // A field added to the scope later has to be named here too.
  const keys = Object.keys(S.scopeSchema.in.shape);
  assert.ok(keys.length > 20);
  for (const key of keys) assert.notEqual(otherEdits(s, {...s, [key]: 'changed'}), 'details', key);
});
