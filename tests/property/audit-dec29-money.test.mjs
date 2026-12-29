// Audit of 29 December 2026, the money area: one test per finding, named by its id. Pure: lib/* only, no server,
// no network. The parts that need the server or the database are in tests/ws-audit-dec29-money.mjs.
import '../support/fc-setup.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fc} from '../support/property.mjs';

const I = await import('../../lib/invoice.ts');
const V = await import('../../lib/invoice-server.ts');
const A = await import('../../lib/invoice-api.ts');
const C = await import('../../lib/invoice-cap.ts');
const S = await import('../../lib/invoice-status.ts');
const RV = await import('../../lib/receipt-voucher.ts');
const ST = await import('../../lib/statement.ts');
const L = await import('../../lib/ledger.ts');
const H = await import('../../lib/ledger-hooks.ts');
const LM = await import('../../lib/ledger-math.ts');
const M = await import('../../lib/money-ledger.ts');
const T = await import('../../lib/tds.ts');
const G = await import('../../lib/gst.ts');
const FX = await import('../../lib/fx.ts');
const MS = await import('../../lib/msmed.ts');
const R = await import('../../lib/retainer.ts');
const RC = await import('../../lib/rate-card-core.ts');
const AT = await import('../../lib/agreement-totals.ts');
const D = await import('../../lib/dispute.ts');
const {scopeSchema} = await import('../../lib/scope.ts');
const {defaultProfile} = await import('../../lib/profile.ts');

const seller = {name: 'Ada Studio', address: 'Chennai', tax_id: '33ABCDE1234F1Z7', payment_details: 'UPI ada@okbank'};
const place = {seller_state: '33', sac: '998314', lut_arn: '', client_gstin: '', client_state: '33', client_address: ''};
const project = {id: 'p1', title: 'Packaging', version: 1};
const base = {issued: '2026-10-09', due_days: 15, description: '', seller, client: {name: 'Kaveri Foods', email: ''}, project, currency: 'INR', tax_label: 'GST', tax_pct: 18, paid: 0, payment_terms: ''};
const noDocs = () => ({invoices: [], vouchers: [], credits: [], tdsCredits: [], acceptances: []});
/** An issued invoice as lib/invoice-server.ts loads it. */
function invoice(seq, over = {}) {
  const content = I.invoiceContent({...base, number: I.invoiceNumber('INV-', seq), agreed_total: 1e6, ...over}), g = I.invoiceGross(content);
  return {row: {id: 'i' + seq, seq, number: content.number, version: content.project.version, amount: content.total, currency: content.currency, issued: '2026-10-09T10:00:00Z', content: ''}, content,
    total: content.breakdown.total, gross: g.total, gross_taxable: g.taxable, credited: 0, credited_taxable: 0, cancelled_by: [], legacy: false};
}
function voucher(seq, ledger_seq, amount, currency = 'INR', over = {}) {
  const content = RV.receiptVoucherContent({seq, issued: '2026-10-09', received: '2026-10-09', amount, currency, seller: {...seller, state: '33'}, client: base.client, project, tax_label: 'GST', tax_pct: 18, gst: place, payment: {ledger_seq, method: 'Bank transfer', reference: ''}, ...over});
  return {seq, number: content.number, ledger_seq, amount: content.amount, taxable: content.breakdown?.taxable ?? content.amount, issued: '2026-10-09T10:00:00Z', content};
}
const entry = (seq, kind, payload, version = 1) => ({seq, kind, payload, baseline_version: version, actor: 'owner', created: '2026-10-07T09:00:00.000Z', payload_hash: '', prev_hash: '', hash: 'h' + seq});
const online = (seq, amount, currency, version = 1) => entry(seq, 'payment', {provider: 'stripe', purpose: 'deposit', order_id: 'o' + seq, payment_id: 'p' + seq, amount, currency}, version);
const byHand = (seq, amount, version = 1) => entry(seq, 'payment_received', {amount, method: 'bank_transfer', received: '2026-10-07', reference: '', note: ''}, version);
const scope = (over = {}) => scopeSchema.parse({title: 'Brand film', client: 'Kavya Studio', deliverables: 'Brand film, final cut', exclusions: '', fee: 1000, currency: 'INR', revisions: 2, due: '', notes: '', ...over});

// ---- MON-01, MON-02, MON-03: what the money on the record covers ------------------------------------
const stateOf = (docs, currency, alloc) => ({docs, currency, alloc, agreement: null, cap: null});

test('MON-01: the statement shows a receipt voucher’s cover in the same unit as its amount, in every currency', () => {
  for (const [currency, amount] of [['INR', 100], ['KWD', 12.345], ['JPY', 5000]]) {
    const docs = {...noDocs(), vouchers: [voucher(1, 1, amount, currency)]};
    const b = A.statementBilling(stateOf(docs, currency, V.allocationOf(docs, [online(1, amount, currency)], currency, '2026-10-20')));
    assert.deepEqual([b.vouchers[0].amount, b.vouchers[0].covered], [amount, amount], currency);
  }
});

test('MON-02: money in another currency is never added to the agreement’s, anywhere money is summed', () => {
  const entries = [online(1, 100, 'USD'), byHand(2, 500), entry(3, 'refund', {amount: 40, method: 'stripe', refunded: '2026-10-08', reference: '', note: '', refund_of: 1}),
    entry(4, 'payment_claim_confirmed', {claim_id: 'c', amount_minor: 7000, currency: 'USD', method: 'bank_transfer', received: '2026-10-08', reference: 'UTR1', note: ''})];
  const {lines, paid} = L.paymentsOf(entries, 'INR');
  assert.equal(paid, 500);
  assert.deepEqual(lines.map(l => l.currency ?? 'INR'), ['USD', 'INR', 'USD', 'USD'], 'the lines stay, named in their own currency');
  assert.equal(L.paymentsOf([entries[0]]).lines[0].currency, undefined, 'without a currency nothing changes');
  const money = H.moneyOnRecord(entries, 'INR');
  assert.deepEqual(money, {received_minor: 50000, refunded_minor: 0, paid_minor: 50000, tds_minor: 0});
  assert.equal(M.carryForwardOk([...entries, entry(5, 'baseline_superseded', {from: 1, to: 2, currency: 'INR', ...money})], 'INR'), true, 'the carried-forward figure agrees with the record');
  const state = M.moneyState(entries, {baseline_version: 1, currency: 'INR', total: 100000, deposit: 0});
  assert.deepEqual([state.received, state.refunded], [50000, 0]);
  assert.equal(V.allocationOf(noDocs(), entries, 'INR', '2026-10-20').received, 50000);
});

test('MON-02: the statement counts only the agreement’s currency and prints the other payment in its own', () => {
  const content = scope(), entries = [online(1, 100, 'USD'), byHand(2, 400)];
  const m = ST.statementModel({project_id: 'p1', version: 1, content, agreement: L.computeAgreement(content, 1, entries), entries, generated: '2026-10-20T00:00:00Z'});
  assert.deepEqual([m.paid, m.balance], [400, 600]);
  const pdf = Buffer.from(ST.renderStatementPdf(m)).toString('latin1');
  assert.ok(!pdf.includes('Rs.100.00'), 'never as rupees');
  assert.ok(pdf.includes('100.00') && /In USD/.test(pdf));
});

/** A transaction that remembers what was inserted. */
function fakeTx() {
  const inserted = [];
  return {inserted, async unsafe(query, values) { if (/^INSERT INTO scopeflow\.receipt_vouchers/.test(query)) inserted.push(values); return /max\(seq\)/.test(query) ? [{seq: 1}] : []; }};
}
test('MON-02: a payment in dollars never gets a rupee receipt voucher', async () => {
  const tx = fakeTx(), content = scope({tax_label: 'GST', tax_pct: 18}), profile = {...defaultProfile, business_name: 'Ada', tax_id: seller.tax_id, gst_state: '33'}, billing = {client_gstin: null, client_state: '33', client_address: null, client_email: null};
  const entries = [online(1, 100, 'USD'), online(2, 118, 'INR')];
  await V.ensureReceiptVouchers(tx, {owner: 'o', projectId: 'p1', version: 1, content, entries, profile, project: billing, agreement: V.agreementMoney(content, entries, 1, profile, billing)});
  assert.deepEqual(tx.inserted.map(v => [v[5], v[6]]), [[2, 11800]], 'only the rupee payment');
});

test('MON-03: a project whose new version changed the currency keeps each currency’s documents and money apart', () => {
  for (const [old, now, a, b] of [['KWD', 'INR', 1.234, 500], ['JPY', 'USD', 9000, 12.34], ['INR', 'KWD', 700.5, 3.456]]) {
    const plain = {tax_pct: 0, tax_label: 'Tax'}, docs = {...noDocs(), vouchers: [voucher(1, 9, a, old, plain)],
      invoices: [invoice(1, {...plain, amount: a, currency: old, project}), invoice(2, {...plain, amount: b, currency: now, project: {...project, version: 2}})]};
    // One payment by hand under each version, and an online advance in the old currency.
    const entries = [byHand(1, a, 1), byHand(2, b / 2, 2), online(9, a, old, 1)];
    const alloc = V.allocationOf(docs, entries, now, '2026-10-20'), views = V.viewsOf(docs, alloc);
    assert.deepEqual(views.map(v => [v.currency, v.covered, v.status]), [[old, a, 'paid'], [now, b / 2, 'part']], `${old} then ${now}`);
    assert.equal(I.fromMinorOf(alloc.received, now), b / 2, 'the totals are the agreement’s currency only');
    const bill = A.statementBilling(stateOf(docs, now, alloc));
    assert.deepEqual([bill.invoices[0].total, bill.invoices[0].currency, bill.invoices[1].total, bill.invoices[1].currency], [a, old, b, undefined]);
    assert.deepEqual([bill.vouchers[0].amount, bill.vouchers[0].covered, bill.vouchers[0].currency], [a, a, old]);
    // The cap of the new agreement counts only what was invoiced in its own currency.
    const cap = C.computeInvoiceable({total: 100000, taxable: 100000, currency: now}, docs);
    assert.deepEqual([cap.committed, cap.advances], [docs.invoices[1].total, 0]);
  }
});

// ---- MON-04 ------------------------------------------------------------------------------------------
test('MON-04: a client whose signed scope names a country outside India is billed as outside India, not from the seller’s state', () => {
  const profile = {...defaultProfile, business_name: 'Ada', tax_id: seller.tax_id, gst_state: '33'}, billing = {client_gstin: null, client_state: null, client_address: null};
  const abroad = scope({currency: 'USD', client_country: 'US', tax_label: 'GST', tax_pct: 18});
  assert.equal(V.agreementMoney(abroad, [], 1, profile, billing).kind, 'export');
  const gst = V.gstContext(profile, billing, abroad), inv = I.invoiceContent({...base, number: 'INV-0001', currency: 'USD', amount: 100, includes_tax: false, agreed_total: 118, gst});
  assert.deepEqual([inv.gst.place_of_supply, inv.gst.cgst, inv.gst.sgst, inv.gst.igst], ['96', 0, 0, 18]);
  // A GSTIN still decides first, and a client in India is unchanged.
  assert.equal(V.agreementMoney(abroad, [], 1, profile, {...billing, client_gstin: '33AAACK1234F1Z5'}).kind, 'intra');
  assert.equal(V.agreementMoney(scope({client_country: 'IN', tax_label: 'GST', tax_pct: 18}), [], 1, profile, {...billing, client_state: '29'}).kind, 'inter');
});

test('MON-04: billing in another currency with no place on record says so instead of staying silent', () => {
  const profile = {...defaultProfile, business_name: 'Ada', tax_id: seller.tax_id, gst_state: '33'}, billing = {client_gstin: null, client_state: null, client_address: null};
  const a = V.agreementMoney(scope({currency: 'USD', tax_label: 'GST', tax_pct: 18}), [], 1, profile, billing);
  assert.deepEqual([a.kind, a.warnings], ['intra', [G.CURRENCY_NOT_LOCATION_WARNING]]);
  assert.equal(V.agreementMoney(scope({currency: 'USD', tax_label: 'GST', tax_pct: 18}), [], 1, profile, {...billing, client_state: '33'}).warnings, undefined);
});

// ---- MON-06, MON-07, MON-08 ---------------------------------------------------------------------------
test('MON-06: one certificate number is one, however it is typed', () => {
  const parse = certificate_no => T.tdsCreditSchema.parse({amount: 1, certificate_no, quarter: 'Q3 FY 2026-27', received: '2026-10-10'}).certificate_no;
  assert.equal(parse(' cert  16a-1 '), 'CERT 16A-1');
  assert.equal(T.tdsCreditSchema.safeParse({amount: 1, certificate_no: 'ABC', quarter: 'Q3 FY 2026-27', received: '2026-13-45'}).success, false, 'and its date is a real one');
});

test('MON-07: an advance adjusted in part is still an advance for the rest only', () => {
  const v = voucher(1, 1, 118), docs = {...noDocs(), vouchers: [v]};
  const part = invoice(1, {amount: 50, includes_tax: false, gst: place});
  part.content.advance = {vouchers: [{seq: 1, number: v.number, issued: '2026-10-09', taxable: 4000, tax: 720, total: 4720}], taxable: 4000, tax: 720, total: 4720};
  docs.invoices.push(part);
  assert.deepEqual(C.unadjustedAdvances(docs).map(a => [a.taxable, a.tax, a.total]), [[6000, 1080, 7080]]);
});

test('MON-07: an advance is released only when the invoice that adjusted it is credited in full', () => {
  const v = voucher(1, 1, 118), inv = invoice(1, {amount: 500, includes_tax: false, gst: place, advances: [{seq: 1, number: v.number, issued: '2026-10-09', taxable: v.taxable, tax: v.amount - v.taxable, total: v.amount}]});
  const docs = {...noDocs(), vouchers: [v], invoices: [inv]};
  assert.equal(C.unadjustedAdvances(docs).length, 0);
  inv.credited = inv.total - 1;
  assert.equal(C.unadjustedAdvances(docs).length, 0, 'a partial credit note releases nothing');
  inv.credited = inv.total;
  assert.deepEqual(C.unadjustedAdvances(docs).map(a => a.total), [11800]);
  // Never less than nothing committed, whatever the documents say.
  inv.credited = inv.total - 1; inv.total -= 100;
  assert.ok(C.computeInvoiceable({total: 59000, taxable: 50000}, docs).committed >= 0);
});

test('MON-08: after a partial credit note the client deducts TDS on what is left, and the certificate asked for is that', () => {
  const inv = invoice(1, {amount: 1000, includes_tax: false, gst: place, tds: {section_2025: 'other', legacy_label: null, rate_pct: 10, base: 'taxable_value'}});
  inv.credited = 59000; inv.credited_taxable = 50000; // half of ₹1,180
  const docs = {...noDocs(), invoices: [inv]}, view = entries => V.viewsOf(docs, V.allocationOf(docs, entries, 'INR', '2026-10-20'))[0];
  assert.deepEqual([view([]).tds.amount, view([]).tds.net_receivable, view([]).open], [50, 540, 540]);
  assert.equal(view([byHand(1, 540)]).status, 'paid_net_of_tds');
  assert.equal(inv.content.tds.amount, 10000, 'the issued document keeps its own figure');
});

test('MON-08: a refund that names its payment comes off that payment’s receipt voucher, not off other money', () => {
  const rvs = [{seq: 1, payment_seq: 1, total: 5000}], invoices = [{seq: 1, issued: '2026-10-09', due: '2026-10-20', total: 3000, credited: 0, tds: 0}];
  const payments = [{seq: 1, amount: 5000, date: '2026-10-01'}, {seq: 2, amount: 3000, date: '2026-10-10'}];
  const named = S.allocate({payments: [...payments, {seq: 3, amount: -5000, date: '2026-10-11', refund_of: 1}], invoices, receiptVouchers: rvs, today: '2026-10-12'});
  assert.deepEqual([named.receipt_vouchers[0].covered, named.invoices[0].status], [0, 'paid']);
  // A refund that names nothing keeps the old order: the free money first.
  const plain = S.allocate({payments: [...payments, {seq: 3, amount: -5000, date: '2026-10-11'}], invoices, receiptVouchers: rvs, today: '2026-10-12'});
  assert.deepEqual([plain.receipt_vouchers[0].covered, plain.invoices[0].status], [3000, 'open']);
  // The project's own lines carry the name through.
  const docs = {...noDocs(), vouchers: [voucher(1, 1, 50)], invoices: [invoice(1, {amount: 30, tax_pct: 0})]};
  const a = V.allocationOf(docs, [online(1, 50, 'INR'), byHand(2, 30), entry(3, 'refund', {amount: 50, method: 'stripe', refunded: '2026-10-11', reference: '', note: '', refund_of: 1})], 'INR', '2026-10-12');
  assert.deepEqual([a.receipt_vouchers[0].covered, a.invoices[0].status], [0, 'paid']);
  // And no money appears or disappears, whatever is refunded.
  fc.assert(fc.property(fc.array(fc.record({amount: fc.integer({min: 1, max: 9000}), rv: fc.boolean()}), {minLength: 1, maxLength: 6}), fc.array(fc.record({amount: fc.integer({min: 1, max: 9000}), of: fc.option(fc.nat(9))}), {maxLength: 6}), (ins, outs) => {
    const pays = ins.map((p, i) => ({seq: i + 1, amount: p.amount, date: '2026-10-01'}));
    const back = outs.map((o, i) => ({seq: 100 + i, amount: -o.amount, date: '2026-10-02', ...(o.of === null ? {} : {refund_of: o.of % ins.length + 1})}));
    const r = S.allocate({payments: [...pays, ...back], invoices, receiptVouchers: ins.flatMap((p, i) => p.rv ? [{seq: i + 1, payment_seq: i + 1, total: Math.ceil(p.amount / 2)}] : []), today: '2026-10-12'});
    assert.ok(r.receipt_vouchers.every(v => v.covered >= 0) && r.invoices.every(v => v.covered >= 0));
    if (r.received >= r.refunded) assert.equal(r.applied + r.unapplied, r.received - r.refunded);
  }));
});

test('MON-08: money an old invoice already allowed for is not applied to it twice, and is reported as unapplied', () => {
  const r = S.allocate({payments: [{seq: 1, amount: 1000, date: '2026-01-01'}], invoices: [{seq: 1, issued: '2026-02-01', due: '2026-03-01', total: 500, credited: 0, tds: 0, paid_before: 1000}], today: '2026-02-02'});
  assert.deepEqual([r.applied, r.unapplied, r.invoices[0].open], [0, 1000, 500]);
});

// ---- MON-09, MON-12, MON-13: exact arithmetic ----------------------------------------------------------
test('MON-09: amounts turn into minor units by their decimal text, never by a binary product', () => {
  assert.deepEqual([I.toMinorOf(1.005, 'INR'), I.toMinorOf(35.855, 'INR'), I.toMinorOf(1.255, 'USD'), I.toMinorOf(-1.005, 'INR'), I.toMinorOf(1.0005, 'KWD')], [101, 3586, 126, -101, 1001]);
  fc.assert(fc.property(fc.integer({min: 0, max: 1e13}), fc.constantFrom('INR', 'KWD', 'JPY'), (minor, cur) => { assert.equal(I.toMinorOf(I.fromMinorOf(minor, cur), cur), minor); }));
  // The second currency on an invoice, too: 100.10 × 0.35 = 35.035 exactly.
  const c = I.invoiceContent({...base, number: 'INV-0001', amount: 100.1, tax_pct: 0, agreed_total: 100.1, fx: {currency: 'USD', rate: 0.35, as_of: '2026-10-01', source: 'ECB'}});
  assert.equal(c.fx.total, 35.04);
  // A large amount with the right decimals is not refused for a rounding error of the check itself.
  assert.equal(I.amountProblem(9999999999.99, 'INR'), null);
  assert.equal(I.amountProblem(1234567890.123, 'KWD'), null);
  assert.match(I.amountProblem(10.001, 'INR'), /at most 2 decimals/);
});

test('MON-12: a half-hidden paisa is refused at any size', () => {
  for (const [amount, currency] of [[10000.004, 'INR'], [1000000.005, 'INR'], [1000000.5, 'JPY'], [-10000.004, 'INR']]) {
    assert.equal(L.changeOrderMoneyProblems({fee_delta: amount}, currency).length, 1, `${amount} ${currency}`);
    if (amount > 0) {
      const content = scope({currency}), a = L.computeAgreement(content, 1, [byHand(1, 9e6)]);
      assert.match(L.checkEntry('payment_received', {amount, method: 'upi', received: '2026-10-07', reference: '', note: ''}, content, a, 'owner') ?? '', /decimals/, `${amount} ${currency}`);
    }
  }
  for (const [amount, currency] of [[10000.04, 'INR'], [9999999999.99, 'INR'], [1000000, 'JPY'], [123456789.123, 'KWD']]) assert.deepEqual(L.changeOrderMoneyProblems({fee_delta: amount}, currency), []);
});

test('MON-13: percentages are exact whatever decimals the rate has', () => {
  assert.equal(LM.pctOfMinor(10000000, 12.34567), 1234567);
  assert.equal(LM.pctOfMinor(100000000, 0.00015), 150);
  assert.equal(LM.pctOfMinor(-100000000, 0.00015), -150);
  assert.equal(T.tdsAmount(100000000, 1.23456, 'USD'), 1234560);
  assert.equal(T.tdsAmount(1000000000, 0.0004, 'INR'), 4000);
  assert.throws(() => LM.pctOfMinor(Number.MAX_SAFE_INTEGER, 200), RangeError, 'too large to be exact is an error, not a wrong number');
  // The change order's tax is the tax the agreement charges.
  const content = scope({fee: 100000, tax_label: 'GST', tax_pct: 12.34567});
  assert.equal(L.coTotals({fee_delta: 100000}, content).tax.amount_minor, AT.agreementTotals(content, []).tax);
});

// ---- MON-14 ---------------------------------------------------------------------------------------------
test('MON-14: only a tax called GST is split by state; a VAT stays one VAT line', () => {
  const where = {seller_state: '33', client_state: '33'};
  assert.deepEqual(AT.agreementTotals(scope({tax_label: 'VAT', tax_pct: 5}), [], {place: where}).heads, [{name: 'OTHER', label: 'VAT', rate: 5, amount: 5000}]);
  assert.deepEqual(AT.agreementTotals(scope({tax_label: 'GST', tax_pct: 18}), [], {place: where}).heads.map(h => h.name), ['CGST', 'SGST']);
});

test('MON-14: a total too large to be exact is an error, never a rounded figure', () => {
  const content = scope({currency: 'KWD', fee: 1e10, engagement: 'retainer', items: [{id: 'post', title: 'Post', qty: 1, price: 1e10}], retainer: {period: 'monthly', quotas: [{item_id: 'post', qty: 1}], carry_over: 'none'}});
  const months = Array.from({length: 1000}, (_, i) => { const p = `${2026 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}`; return entry(i + 1, 'period_open', {period: p, ...R.periodBounds(p), quotas: [{item_id: 'post', qty: 1, carried: 0}]}); });
  assert.throws(() => AT.agreementTotals(content, months), /too large to compute exactly/);
});

// ---- MON-15, MON-16, MON-17, MON-19 ----------------------------------------------------------------------
test('MON-15: a negative amount is written in words, never "undefined"', () => {
  assert.equal(G.rupeesInWords(-123.45), 'Minus one hundred and twenty-three rupees and forty-five paise only');
  fc.assert(fc.property(fc.integer({min: -1e12, max: 1e12}), n => { assert.doesNotMatch(G.rupeesInWords(n / 100), /undefined|NaN/); }));
});

test('MON-15: GSTINs with the old prefixes 25, 28 and 99 are valid, and no state is guessed from them', () => {
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (const prefix of ['25', '28', '99']) {
    const number = [...chars].map(c => prefix + 'ABCDE1234F1Z' + c).find(G.validGstin);
    assert.ok(number, prefix); assert.equal(G.gstinState(number), '');
  }
});

test('MON-16: a very small exchange rate keeps its digits instead of becoming zero', () => {
  const rate = (r, from = 'IDR', to = 'KWD') => FX.parseRate({date: '2026-10-07', rates: {[to]: r}}, from, to)?.rate;
  assert.equal(rate(0.0000001851234), 1.85123e-7);
  assert.equal(rate(0.0000185123), 0.0000185123);
  assert.equal(rate(83.12345678, 'USD', 'INR'), 83.123457, 'ordinary rates are unchanged');
  assert.equal(rate(0.0120345678, 'INR', 'USD'), 0.012035);
  fc.assert(fc.property(fc.double({min: 1e-12, max: 1e6, noNaN: true}), r => { const got = rate(r); assert.ok(got > 0 && Math.abs(got - r) <= r * 1e-3); }));
});

test('MON-17: what is carried forward as invoiced leaves out cancelled invoices and credited amounts', () => {
  assert.equal(H.invoicedOnRecord([1000, 500.5], [100000, 5050], 'INR'), 45000);
  assert.equal(H.invoicedOnRecord([0.1, 0.2], [], 'INR'), 30);
  assert.equal(H.invoicedOnRecord([], [], 'INR'), 0);
});

test('MON-19: the prefix is checked with the number the next invoice really gets', () => {
  const longest = 'ABCDEFGHIJK-'; // 12 characters
  assert.equal(I.invoicePrefixProblem(longest), null);
  assert.equal(I.invoicePrefixProblem(longest, 9999), null);
  assert.match(I.invoicePrefixProblem(longest, 10000), /GST rule 46/);
});

test('MON-19: an amount typed before tax is never raised or lowered because many invoices came before it', () => {
  const plan = (amount, left, pieces) => {
    const total = I.grossBreakdown({...base, amount: left, includes_tax: false, gst: place}).total, cap = {agreement_total: total, agreement_taxable: left * 100, committed: 0, committed_taxable: 0, total, taxable: left * 100, gross_total: total, gross_taxable: left * 100, advances: 0, advances_taxable: 0};
    return I.planInvoice(I.grossBreakdown({...base, amount, includes_tax: false, gst: place}), cap, {currency: 'INR', rate: 18, kind: 'intra', pieces, rounded: 0, typed: false});
  };
  const p = plan(999.5, 1000, 100);
  assert.deepEqual([p.gross.taxable, p.gross.round_off, p.problem], [99950, 0, null]);
  assert.equal(plan(1000, 1000, 100).gross.taxable, 100000, 'the whole of what is left still closes the agreement');
});

test('MON-19: a hundred invoices entered before tax add up to the signed total', () => {
  fc.assert(fc.property(fc.array(fc.integer({min: 1, max: 99999}), {minLength: 30, maxLength: 120}), parts => {
    const fee = parts.reduce((s, p) => s + p, 0), agreement = {total: I.grossBreakdown({...base, amount: fee / 100, includes_tax: false}).total, taxable: fee}, docs = noDocs();
    parts.forEach((part, i) => {
      const cap = C.computeInvoiceable(agreement, docs), input = {...base, gst: place, amount: part / 100, includes_tax: false, agreed_total: agreement.total / 100};
      const {gross, problem} = I.planInvoice(I.grossBreakdown(input), cap, {currency: 'INR', rate: 18, kind: 'intra', pieces: docs.invoices.length, rounded: 0, typed: false});
      if (cap.total === 0 && problem) return; // rounding up along the way already asked for the last paise
      assert.equal(problem, null, `invoice ${i + 1}`);
      docs.invoices.push(invoice(i + 1, {...input, gross, cap}));
    });
    const asked = docs.invoices.reduce((s, i) => s + i.total, 0);
    assert.equal(asked, agreement.total);
  }), {numRuns: 30});
});

// ---- AGR-10: MSMED interest per invoice --------------------------------------------------------------------
const micro = {udyam_number: 'UDYAM-TN-02-0012345', registered_on: '2024-01-01', category: 'micro'};
const terms = {tds: null, msmed_agreed_days: 0, msmed_rate_basis: 'on_due_date'};
const accepted = (day, milestone_id = null) => ({milestone_id, delivered_on: day, accepted_on: day, objection_on: null, objection_removed_on: null, evidence: '', created: day + 'T10:00:00Z'});
const view = (seq, open, milestone = null, currency = 'INR') => ({seq, number: 'INV-000' + seq, currency, open, covered: 0, status: 'open', milestone});
const facts = over => ({profile: micro, contract_date: '2025-07-01T00:00:00Z', acceptances: [], terms, views: [], currency: 'INR', today: '2026-10-01', ...over});

test('AGR-10: each milestone’s invoice counts from the acceptance of its own work', () => {
  const p = facts({acceptances: [accepted('2026-01-01', 'm1'), accepted('2026-07-01', 'm2')], views: [view(1, 1000, 'm1'), view(2, 1000, 'm2'), view(3, 1000, 'm3')]});
  const s = V.msmedSummary(p);
  assert.deepEqual(s.invoices.map(i => [i.seq, i.pay_by]), [[1, '2026-01-01'], [2, '2026-07-01']], 'work nobody accepted yet accrues nothing');
  assert.ok(s.invoices[0].interest > s.invoices[1].interest);
  // The acceptance of the whole project covers a milestone that has none of its own.
  assert.equal(V.acceptanceFor([accepted('2026-01-01', 'm1'), accepted('2026-08-01')], 'm3', '2026-10-01').accepted_on, '2026-08-01');
  // The summary, the pack and the acceptance file name the same record.
  assert.equal(V.acceptanceFor(p.acceptances, null, '2026-10-01').accepted_on, s.acceptance.day);
  assert.equal(V.msmedSummary(facts({acceptances: [accepted('2026-02-01'), accepted('2026-07-01', 'm2')]})).acceptance.day, '2026-02-01', 'the whole project before one milestone');
});

test('AGR-10: the interest total is the sum of the invoices’, with every decimal the currency has', () => {
  const p = facts({currency: 'KWD', acceptances: [accepted('2026-01-01')], views: [view(1, 10.001, null, 'KWD'), view(2, 7.777, null, 'KWD'), view(3, 3.333, null, 'KWD')]});
  const s = V.msmedSummary(p), minor = s.invoices.reduce((t, i) => t + I.toMinorOf(i.interest, 'KWD'), 0);
  assert.equal(I.toMinorOf(s.interest_total, 'KWD'), minor);
  assert.notEqual(minor % 10, 0, 'the example really has a third decimal');
  assert.equal(V.msmedInvoices(p).reduce((t, o) => t + o.computation.interest, 0), minor, 'the worksheet of the pack is the same computation');
});

test('AGR-10: the field sheet names the other date of a milestone accepted on another day', () => {
  const sheet = pay_by => D.samadhaanFieldSheet({supplier: {}, buyer: {}, project: {id: 'p', title: 't', agreement_date: null}, acceptance: {day: '2026-07-01', basis: 'accepted', delivered_on: null}, pay_by: '2026-07-01', agreed_days: 0, rate_basis: 'on_due_date', invoices: [{number: 'INV-0001', issued: '2026-01-01', amount: '1', received: '0', outstanding: '1', interest: '0', ...(pay_by ? {pay_by} : {})}], totals: {outstanding: '1', interest: '0', claimed: '1'}, warnings: [], generated: '2026-10-01T00:00:00Z'});
  assert.match(sheet('2026-01-01'), /interest 0 {2}payment due by 2026-01-01/);
  assert.doesNotMatch(sheet(), /payment due by 2/);
});

// ---- AGR-13 ---------------------------------------------------------------------------------------------------
test('AGR-13: payment on acceptance (0 days) is a term everywhere, not "none agreed"', () => {
  assert.equal(scope({msmed: {agreed_days: 0}}).msmed.agreed_days, 0);
  assert.equal(scopeSchema.safeParse({...scope(), msmed: {agreed_days: -1}}).success, false);
  const quote = days => MS.msmeQuote({amount: '100000', accepted: '2026-07-17', days, paid: '2026-10-01', basis: 'on_due_date'});
  assert.equal(quote('0').due.pay_by, '2026-07-17');
  assert.equal(quote('').due.pay_by, '2026-08-01', 'an empty field is "none agreed": 15 days');
});

test('AGR-13: an objection dated before the delivery is not one to the delivered work', () => {
  const a = {delivered_on: '2026-09-01', accepted_on: '2026-09-03', objection_on: '2026-08-20', objection_removed_on: null};
  assert.deepEqual(MS.acceptanceDay(a, '2026-10-01'), {day: '2026-09-03', basis: 'accepted'});
  assert.equal(MS.acceptanceDay({...a, objection_on: '2026-09-01'}, '2026-10-01').basis, 'objection_open', 'the same day still counts');
});

test('AGR-13: interest too large to be exact, a bad date or a credit is refused or zero, never a wrong figure', () => {
  const ask = over => MS.msmedInterest({principal: 100000, interest_from: '2026-01-01', paid_on: '2026-10-01', ...over});
  assert.throws(() => ask({principal: Number.MAX_SAFE_INTEGER}), /too large to compute exactly/);
  for (const bad of ['', 'soon', '2026-02-30', '2026-13-01']) { assert.throws(() => ask({interest_from: bad}), RangeError, bad); assert.throws(() => ask({paid_on: bad}), RangeError, bad); }
  assert.deepEqual([ask({principal: -500}).interest, ask({principal: -500}).total], [0, 0]);
  const quote = over => MS.msmeQuote({amount: '1000', accepted: '2026-07-17', days: '15', paid: '2026-10-01', basis: 'on_due_date', ...over});
  for (const over of [{amount: '-5'}, {amount: ''}, {amount: 'x'}, {amount: '1e400'}, {amount: '90000000000000'}, {accepted: ''}, {paid: ''}, {paid: '9999-12-31'}, {days: '-3'}]) assert.equal(quote(over), null, JSON.stringify(over));
  assert.equal(quote({amount: '1.005'}).r.principal, 101);
});

test('AGR-13: the days are counted in stretches, not one by one, with the same result', () => {
  // The day-by-day sum the module used before, as the reference.
  const slow = ({principal, interest_from, paid_on, rate_basis}) => {
    const rate = d => MS.bankRateOn(d)?.rate ?? 0, next = d => MS.addDays(d, 1), [y0, m0, d0] = interest_from.split('-').map(Number);
    let balance = principal;
    for (let k = 1, from = interest_from; from < paid_on; k++) {
      const y = y0 + Math.floor((m0 - 1 + k) / 12), m = (m0 - 1 + k) % 12 + 1, last = new Date(Date.UTC(y, m, 0)).getUTCDate(), rest = `${y}-${String(m).padStart(2, '0')}-${String(Math.min(d0, last)).padStart(2, '0')}`, to = rest < paid_on ? rest : paid_on;
      let bp = 0; for (let d = from; d < to; d = next(d)) bp += Math.round((rate_basis === 'on_due_date' ? rate(interest_from) : rate(d)) * 300);
      const n = BigInt(balance) * BigInt(bp), den = 3650000n; balance += Number((n * 2n + den) / (den * 2n)); from = to;
    }
    return balance;
  };
  const day = n => MS.addDays('2025-05-01', n);
  fc.assert(fc.property(fc.integer({min: 1, max: 1e9}), fc.integer({min: 0, max: 500}), fc.integer({min: 1, max: 700}), fc.constantFrom('on_due_date', 'per_period'), (principal, a, len, rate_basis) => {
    const p = {principal, interest_from: day(a), paid_on: day(a + len), rate_basis}, r = MS.msmedInterest(p);
    assert.equal(r.total, slow(p));
    assert.equal(r.periods.reduce((s, x) => s + x.days, 0), len);
    for (const x of r.periods) if (r.covered) assert.equal(x.rates.reduce((s, g) => s + g.days, 0), x.days);
  }), {numRuns: 100});
  const t = performance.now();
  assert.equal(MS.msmedInterest({principal: 100000, interest_from: '0206-01-01', paid_on: '2026-10-01', rate_basis: 'per_period'}).covered, false);
  assert.ok(performance.now() - t < 1500, 'a mistyped year does not hang the page');
});

test('AGR-13: the Udyam date is compared with the Indian day of the approval', () => {
  const warned = over => MS.msmedWarnings({profile: {...micro, registered_on: '2026-04-02'}, contract_date: '2026-04-01T20:00:00.000Z', ...over}).some(w => w.code === 'registered_after_contract');
  assert.equal(warned(), false, '20:00 UTC on 1 April is 2 April in India');
  assert.equal(warned({timezone: 'Asia/Kolkata'}), false);
  assert.equal(warned({contract_date: '2026-04-01T10:00:00.000Z'}), true);
  assert.equal(warned({contract_date: '2026-04-01'}), true, 'a plain date stays that date');
});

// ---- AGR-14: retainers -----------------------------------------------------------------------------------------
const retainer = scope({fee: 30000, tax_label: 'GST', tax_pct: 18, engagement: 'retainer', items: [{id: 'post', title: 'Post', qty: 12, unit: 'posts', price: 30000}], retainer: {period: 'monthly', quotas: [{item_id: 'post', qty: 12}], carry_over: 'none'}});
const open = (seq, period) => entry(seq, 'period_open', {period, ...R.periodBounds(period), quotas: [{item_id: 'post', qty: 12, carried: 0}]});
const change = (seq, fee_delta, extra = {}) => entry(seq, 'change_order', {title: 'Change ' + seq, reason: '', request_quote: '', add_items: [], remove_item_ids: [], fee_delta, days_delta: 0, revisions_delta: 0, ...extra});
const yes = (seq, ref_seq) => entry(seq, 'settle', {ref_seq, outcome: 'approved', signer: 'Ada', comment: ''});

test('AGR-14: usage too small to be counted is refused instead of recorded and forgotten; old records read as before', () => {
  const usage = (seq, qty) => entry(seq, 'usage', {period: '2026-10', item_id: 'post', qty, date: '2026-10-05', note: ''});
  const a = L.computeAgreement(retainer, 1, [open(1, '2026-10')]), check = qty => L.checkEntry('usage', usage(2, qty).payload, retainer, a, 'owner');
  assert.match(check(0.00004), /at most 4 decimals/);
  for (const qty of [0.0001, 1.2345, 3]) assert.equal(check(qty), null);
  // Entries already on the record keep the figures that were closed and signed with them.
  const old = L.computeAgreement(retainer, 1, [open(1, '2026-10'), ...Array.from({length: 1000}, (_, i) => usage(2 + i, 0.00004))]);
  assert.equal(old.retainer.periods[0].lines[0].used, 0);
});

test('AGR-14: usage over the quota is priced exactly', async () => {
  const {timesMinor} = await import('../../lib/minor.ts');
  assert.equal(timesMinor(1, 0.145, 'INR'), 15);
  const item = {id: 'post', title: 'Post', unit: 'post', unit_price_minor: 100, currency: 'INR', tax_pct: 0, tags: []};
  assert.equal(RC.priceLine(item, 0.145, [], {multipliers: []}).base_minor, 15);
  fc.assert(fc.property(fc.integer({min: 1, max: 1e7}), fc.integer({min: 1, max: 1e8}), (unit, qty4) => {
    const exact = (BigInt(unit) * BigInt(qty4) * 2n + 10000n) / 20000n;
    assert.equal(RC.priceLine({...item, unit_price_minor: unit}, qty4 / 10000, [], {multipliers: []}).base_minor, Number(exact));
    assert.equal(timesMinor(unit / 100, qty4 / 10000, 'INR'), Number(exact));
  }));
  // An hours bank is priced by the same rule: 1.45 hours over at ₹0.10 is 14.5 paise.
  const bank = scope({revision_bank: {unit: 'hours', amount: 1, overage_rate: 0.1}});
  assert.equal(L.computeAgreement(bank, 1, [entry(1, 'revision_round', {note: '', date: '2026-10-05', used: 2.45})]).bank.overage_value, 0.15);
});

test('AGR-14: a price change the client approved is on the month it was approved in, so the months add up to the agreement', () => {
  const close = (seq, period) => entry(seq, 'period_close', {period, lines: [], overage_cos: []});
  const entries = [open(1, '2026-10'), change(2, 5000), yes(3, 2), change(4, 600, {overage: {period: '2026-10', item_id: 'post', qty: 1, usage_seq: 1}}), close(5, '2026-10'), yes(6, 4), change(7, -1000), yes(8, 7), open(9, '2026-11'), change(10, 900)];
  const a = L.computeAgreement(retainer, 1, entries), of = p => R.retainerStatement(retainer, entries, a.change_orders, p);
  assert.deepEqual(of('2026-10').changes, [{seq: 2, title: 'Change 2', fee_delta_minor: 500000}]);
  assert.deepEqual(of('2026-11').changes, [{seq: 7, title: 'Change 7', fee_delta_minor: -100000}], 'approved after October closed, so on November');
  assert.equal(of('2026-10').subtotal_minor + of('2026-11').subtotal_minor, AT.agreementTotals(retainer, entries).fee);
  assert.equal(of('2026-10').tax.amount_minor, 640800);
});

test('MON-02: the decision receipt lists a payment in another currency as what it was and leaves it out of the total', async () => {
  const {renderReceiptPdf} = await import('../../lib/receipt.ts'), content = scope(), entries = [online(1, 100, 'USD'), byHand(2, 400)];
  const pdf = Buffer.from(renderReceiptPdf({project_id: 'p1', version: 1, status: 'approved', content, content_sha256: '0'.repeat(64), signer: 'Ada', decided: '2026-10-07T09:00:00Z', comment: null, anchor: '0'.repeat(64), signature: null, key: null, context: null, ledger: null, payments: L.paymentsOf(entries, content.currency).lines, cosigns: [], timestamps: [], seal: 'valid', seal_version: 1, record: null, contact_since: null, esign: null, time_zone: 'UTC', generated: '2026-10-20T00:00:00Z', verify_url: 'http://localhost/'})).toString('latin1');
  assert.ok(pdf.includes('Rs.400.00') && !pdf.includes('Rs.500.00') && !pdf.includes('Rs.100.00'));
});
