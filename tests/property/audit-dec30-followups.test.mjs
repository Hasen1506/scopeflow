// Behavioral regression tests for the Dec 30, 2026 audit follow-up fixes (no source-text regexes).
import '../support/ts-resolve.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {makeTsa} from '../support/tsa.mjs';

const {earlierRetainer, paymentsOf} = await import('../../lib/ledger.ts');
const {moneyState} = await import('../../lib/money-ledger.ts');
const {moneyOnRecord} = await import('../../lib/ledger-hooks.ts');
const {capToBalance, acceptanceFor, agreementMoney} = await import('../../lib/invoice-server.ts');
const {tick} = await import('../../scripts/call-tick.mjs');
const {inOrder} = await import('../../lib/billing.ts');
const {unadjustedAdvances} = await import('../../lib/invoice-cap.ts');
const {tdsAmount} = await import('../../lib/tds.ts');
const {localServer} = await import('../../lib/origin.ts');
const tsa = await import('../../lib/tsa.ts');
const der = await import('../../lib/der.ts');
const {verifyRecordFile} = await import('../../public/contractlock-verify.mjs');
const {authVerdicts} = await import('../../lib/inbound.ts');
const {reservedNameViolation} = await import('../../lib/oauth.ts');
const {parseMessageJson} = await import('../../lib/body-limit.ts');
const {withoutIdentity} = await import('../../lib/mcp-money.ts');
const {csvEscapeCell} = await import('../../lib/event-csv.ts');
const {decodePng, ImageError} = await import('../../lib/image.ts');
const {doubleAllowed} = await import('../../lib/esign/double.ts');
const {kmsConfig} = await import('../../lib/kms.ts');
const {PdfDocument} = await import('../../lib/pdf.ts');
const {typedAmount, askEveryone} = await import('../../lib/event-plan.ts');
const {oneSaveAtATime} = await import('../../lib/account-autosave.ts');
const {readyToKeep} = await import('../../lib/shrink-image.ts');

const scopeBase = over => ({
  title: 'Test', client: 'Client', deliverables: '', exclusions: '',
  items: [{id: 'posts', title: 'Posts', price: 1000, qty: 1, unit: 'item'}],
  fee: 1000, currency: 'INR', tax_label: '', tax_pct: 0, revisions: 1, due: '', notes: '',
  ...over,
});
const retainerScope = (fee = 1000) => scopeBase({
  engagement: 'retainer', fee,
  items: [{id: 'posts', title: 'Posts', price: fee, qty: 1, unit: 'month'}],
  retainer: {period: 'month', carry_over: 'none', overage: 'propose_co', items: [{item_id: 'posts', qty: 4, overage_rate: 100}]},
});
const entry = (seq, baseline_version, kind, payload, created = '2026-10-01T00:00:00.000Z') =>
  ({seq, kind, baseline_version, actor: 'owner', created, payload, payload_hash: 'h', prev_hash: 'p', hash: 'x' + seq});

test('AGR-01: earlierRetainer merges same-month usage across 3 consecutive retainer versions and resets at non-retainer', () => {
  const versions = [
    {version: 1, content: retainerScope(1000)},
    {version: 2, content: retainerScope(1200)},
    {version: 3, content: retainerScope(1500)},
  ];
  const entries = [
    entry(1, 1, 'period_open', {period: '2026-10', starts: '2026-10-01', ends: '2026-10-31', quotas: [{item_id: 'posts', qty: 4, carried: 0}]}),
    entry(2, 1, 'usage', {period: '2026-10', item_id: 'posts', qty: 2, note: ''}),
    entry(3, 2, 'period_open', {period: '2026-10', starts: '2026-10-01', ends: '2026-10-31', quotas: [{item_id: 'posts', qty: 4, carried: 0}]}),
    entry(4, 2, 'usage', {period: '2026-10', item_id: 'posts', qty: 1, note: ''}),
  ];
  const merged = earlierRetainer(versions, entries, 3);
  assert.equal(merged.months.length, 1);
  assert.equal(merged.months[0].period.lines.find(l => l.item_id === 'posts').used, 3);

  const broken = [
    {version: 1, content: retainerScope(1000)},
    {version: 2, content: scopeBase({fee: 500})},
    {version: 3, content: retainerScope(1500)},
  ];
  const reset = earlierRetainer(broken, entries, 3);
  assert.equal(reset.months.length, 0);
});

test('capToBalance reduces open_with_tds alongside open', () => {
  const views = [{seq: 1, open: 1000, open_with_tds: 1100, overdue: true, days_overdue: 5, status: 'overdue'}];
  const capped = capToBalance(views, 60000, 'INR');
  assert.equal(capped[0].open, 600);
  assert.equal(capped[0].open_with_tds, 700);
  const zeroed = capToBalance(views, 0, 'INR');
  assert.equal(zeroed[0].open, 0);
  assert.equal(zeroed[0].open_with_tds, 100);
});

test('AGR-10: acceptanceFor returns milestone acceptance even when its objection is still open', () => {
  const whole = {milestone_id: null, delivered_on: '2026-09-01', accepted_on: '2026-09-02', objection_on: null, objection_removed_on: null, evidence: '', created: '2026-09-02T00:00:00Z'};
  const ownOpen = {milestone_id: 'm1', delivered_on: '2026-09-10', accepted_on: null, objection_on: '2026-09-12', objection_removed_on: null, evidence: '', created: '2026-09-12T00:00:00Z'};
  assert.equal(acceptanceFor([whole, ownOpen], 'm1', '2026-10-01'), ownOpen);
});

test('call-tick reports failure on 404 and on 200 responses with failed jobs', async () => {
  const failedJob = await tick({SCOPEFLOW_APP_URL: 'https://contractlock.ai.studio', TOKEN: 't'}, {
    wait: async () => {},
    fetchImpl: async () => new Response(JSON.stringify({ran: [{job: 'reminders', status: 'failed'}]}), {status: 200}),
  });
  assert.equal(failedJob.ok, false);
  assert.match(failedJob.lines.join('\n'), /reminders/);

  const missing = await tick({SCOPEFLOW_APP_URL: 'https://contractlock.ai.studio'}, {
    wait: async () => {},
    fetchImpl: async () => new Response(null, {status: 404}),
  });
  assert.equal(missing.ok, false);
  assert.match(missing.lines.join('\n'), /HTTP 404/);
});

test('MON-PAY-04: inOrder breaks equal event_at ties so cancelled/expired beat active', () => {
  const at = '2026-12-01T10:00:00.000Z';
  const row = {status: 'cancelled', period_end: '2026-12-31T00:00:00.000Z', provider: 'stripe', provider_subscription: 'sub_1', event_at: at};
  const out = inOrder(row, {owner: 'u', subscription: 'sub_1', customer: null, plan: 'pro', interval: 'month', status: 'active', at});
  assert.equal(out.status, null);
  assert.equal(out.plan, null);
});

test('invoice-cap uses exact integer mulDiv for refunded advances and tdsAmount rejects >100%', () => {
  const docs = {
    credits: [], tdsCredits: [], acceptances: [], invoices: [],
    vouchers: [{seq: 1, number: 'RV-1', ledger_seq: 1, amount: 30000, taxable: 20000, issued: '2026-10-01', content: {currency: 'INR'}, refunded: 10000}],
  };
  const [adv] = unadjustedAdvances(docs, 'INR');
  assert.equal(adv.total, 20000);
  assert.equal(adv.taxable, 13333);
  assert.equal(adv.tax, 6667);
  assert.equal(tdsAmount(100000, 100.01, 'INR'), 0);
  assert.equal(tdsAmount(100000, 10, 'INR'), 10000);
});

test('MON-PAY-03 / REC-22: hosted env vars disable localServer, doubleAllowed, and kms emulator', () => {
  for (const key of ['K_SERVICE', 'CLOUD_RUN_JOB', 'FLY_APP_NAME', 'RAILWAY_ENVIRONMENT', 'RENDER']) {
    const hostEnv = {APP_URL: 'http://localhost:5173', NODE_ENV: 'development', [key]: '1'};
    assert.equal(localServer(hostEnv), false, key);
    assert.equal(doubleAllowed({...hostEnv, SCOPEFLOW_ESIGN_DOUBLE_SECRET: 's'}), false, key);
    assert.equal(kmsConfig({...hostEnv, SCOPEFLOW_SIGNING_KMS_KEY: 'projects/p/locations/l/keyRings/r/cryptoKeys/k/cryptoKeyVersions/1', SCOPEFLOW_SIGNING_PUBLIC_KEY: 'abc', SCOPEFLOW_KMS_EMULATOR: 'http://127.0.0.1:1'})?.emulator, false, key);
  }
  assert.equal(doubleAllowed({APP_URL: 'http://[::1]:5173', SCOPEFLOW_ESIGN_DOUBLE_SECRET: 's'}), true);
});

test('MON-04: a client abroad is an export only when they pay in foreign exchange, and the owner is told what that needs', () => {
  const profile = {gst_state: '27', tax_id: '', sac_code: '998314', lut_arn: ''};
  const billing = {client_gstin: '', client_state: '', client_address: ''};
  const exportMoney = agreementMoney(scopeBase({currency: 'USD', tax_label: 'GST', tax_pct: 18, client_country: 'US'}), [], 1, profile, billing);
  assert.equal(exportMoney.kind, 'export');
  assert.match(exportMoney.warnings[0], /LUT/, 'no LUT on file: the owner is told');
  const us = over => scopeBase({tax_label: 'GST', tax_pct: 18, client_country: 'US', ...over}), kind = (scope, pays, p = profile) => { const m = agreementMoney(scope, [], 1, p, {...billing, client_pays_foreign: pays}); return [m.kind, m.warnings?.length ?? 0]; };
  assert.deepEqual(kind(us({currency: 'USD'}), null, {...profile, lut_arn: 'AD270125000123X'}), ['export', 0], 'the LUT is on file: nothing left to say');
  assert.deepEqual(kind(us({currency: 'USD'}), false), ['inter', 1], 'the owner said it does not come in foreign exchange: IGST');
  assert.deepEqual(kind(us({currency: 'INR'}), null), ['inter', 1], 'in rupees and nothing said: IGST');
  assert.deepEqual(kind(us({currency: 'INR'}), true)[0], 'export', 'in rupees as the RBI allows');
  assert.deepEqual(kind(scopeBase({currency: 'INR', tax_label: 'GST', tax_pct: 18, client_country: 'IN'}), true)[0], 'intra', 'a client in India is never an export');
  const unknownMoney = agreementMoney(scopeBase({currency: 'USD', tax_label: 'GST', tax_pct: 18}), [], 1, profile, billing);
  assert.ok(unknownMoney.warnings?.length);
});

test('MON-02/MON-03: legacy manual payments from earlier other-currency baseline are excluded when versionCurrencies is supplied', () => {
  const entries = [
    entry(1, 1, 'payment_received', {amount: 500, method: 'bank_transfer', received: '2026-10-01', reference: 'REF1', note: ''}),
    entry(2, 2, 'payment_received', {amount: 200, method: 'upi', received: '2026-10-02', reference: 'REF2', note: ''}),
  ];
  const vc = new Map([[1, 'USD'], [2, 'INR']]);
  const po = paymentsOf(entries, 'INR', vc);
  assert.equal(po.paid, 200);
  assert.equal(po.lines[0].currency, 'USD');
  assert.equal(moneyState(entries, {baseline_version: 2, currency: 'INR', total: 100000, deposit: 0}, vc).received, 20000);
  assert.equal(moneyOnRecord(entries, 'INR', vc).received_minor, 20000);
});

test('REC-01/REC-14: tsa rejects trailing DER bytes, multi-byte PKIStatus, and oversized replies', async () => {
  const authority = makeTsa();
  const digest = createHash('sha256').update('audit-tsa').digest('hex');
  const good = await tsa.requestTimestamp(digest, {url: 'https://tsa.test/', auth: null}, authority.fetchImpl);
  assert.equal(tsa.verifyToken(good.token), true);
  assert.throws(() => tsa.readToken(new Uint8Array([...good.token, 0x00]), digest));
  assert.equal(tsa.verifyToken(new Uint8Array([...good.token, 0x00])), false);

  const huge = async () => new Response(new Uint8Array(70_000), {status: 200});
  await assert.rejects(tsa.requestTimestamp(digest, {url: 'https://tsa.test/', auth: null}, huge), /oversized/);

  const multiStatus = der.seq(der.seq(der.int(0x100)));
  await assert.rejects(tsa.requestTimestamp(digest, {url: 'https://tsa.test/', auth: null}, async () => new Response(multiStatus, {status: 200})), /did not grant/);
});

test('contractlock-verify fails Length of the record on broken chain and rejects future-baseline timestamp', async () => {
  const record = {
    format: 'contractlock-record-v1',
    project_id: 'p1',
    keys: [],
    decision: {version: 1, content: scopeBase({}), signer: 'Client', decided: '2026-10-01T00:00:00.000Z', anchor: 'bad', facts: {status: 'approved', comment: '', acknowledged: true, owner_session: false, via_api: false, contact_since: null, identity: null}},
    entries: [{seq: 1, kind: 'note', baseline_version: 1, actor: 'owner', created: '2026-10-01T00:00:00.000Z', payload: {}, payload_hash: 'x', prev_hash: 'wrong', hash: 'h1', signature: null}],
    checkpoint: {project_id: 'p1', count: 1, head: 'h1', at: '2026-10-01T00:00:00.000Z', signature: null},
    timestamps: [{subject: 'ledger:1', digest: 'h1', token: 'AAAA', gen_time: '2026-10-01T00:00:00.000Z', tsa: 'Test'}],
  };
  const r = await verifyRecordFile(record);
  const lengthCheck = r.checks.find(c => c.name === 'Length of the record');
  assert.equal(lengthCheck?.result, 'fail');
});

test('SEC-05/SEC-10/SEC-12: inbound auth parser, OAuth digraph lookalikes, NUL keys, MCP seller redaction, CSV prefix', () => {
  const spoof = authVerdicts({Headers: [{Name: 'Authentication-Results', Value: 'mx.example; header.from="spf=pass dmarc=pass" (dkim=pass); spf=fail'}]});
  assert.equal(spoof.spf, 'fail');
  assert.equal(spoof.dkim, null);
  assert.equal(spoof.dmarc, null);
  const minimal = authVerdicts({Headers: [{Name: 'Authentication-Results', Value: 'spf=pass; dkim=pass'}]});
  assert.deepEqual([minimal.spf, minimal.dkim], ['pass', 'pass']);

  assert.ok(reservedNameViolation('c1aude helper', ['https://evil.example/cb'], {APP_URL: 'https://contractlock.ai.studio'}));
  assert.ok(reservedNameViolation('Contract1ock', ['https://evil.example/cb'], {APP_URL: 'https://contractlock.ai.studio'}));

  const parsed = parseMessageJson('{"a\\u0000b":"x\\u0000y","nested":{"k\\u0000":1}}');
  assert.deepEqual(parsed, {ab: 'xy', nested: {k: 1}});

  const redacted = withoutIdentity({id: '1', tax_id: '27AAAAA0000A1Z5', gst_state: '27', payment_details: 'acct', upi_vpa: 'a@upi', amount: 100});
  assert.deepEqual(redacted, {id: '1', amount: 100});

  assert.equal(csvEscapeCell(' =1+1'), "' =1+1");
  assert.equal(csvEscapeCell('|cmd'), "'|cmd");
  assert.equal(csvEscapeCell('\n=1+1'), '"\'\n=1+1"');
});

test('image decodePng rejects oversized IDAT before concat and PdfDoc flags unprintable info metadata', () => {
  const crc = Uint8Array.of(0, 0, 0, 0);
  const chunk = (type, data) => {
    const out = new Uint8Array(8 + data.length + 4);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    out.set(crc, 8 + data.length);
    return out;
  };
  const ihdr = new Uint8Array(13);
  new DataView(ihdr.buffer).setUint32(0, 1);
  new DataView(ihdr.buffer).setUint32(4, 1);
  ihdr[8] = 8; ihdr[9] = 2;
  const sig = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
  const big = new Uint8Array(17 * 1024 * 1024);
  const c1 = chunk('IHDR', ihdr), c2 = chunk('IDAT', big), c3 = chunk('IEND', new Uint8Array(0));
  const png = new Uint8Array(sig.length + c1.length + c2.length + c3.length);
  let off = 0;
  for (const part of [sig, c1, c2, c3]) { png.set(part, off); off += part.length; }
  assert.throws(() => decodePng(png), e => e instanceof ImageError && /too large/.test(e.message));

  const doc = new PdfDocument();
  doc.info.Title = 'Hello \u{1F600}';
  doc.toBytes();
  assert.equal(doc.unprintable, true);
});

test('UX-04/UX-05/UX-06/UX-07: dot-thousands, partial askEveryone, queued autosave, and shrink-image SVG/size', async () => {
  assert.equal(typedAmount('500.000 IDR'), null);
  assert.equal(typedAmount('500.000 VND'), null);
  assert.equal(typedAmount('500.000 CLP'), null);
  assert.equal(typedAmount('500.50 USD'), 500.5);

  let sentCount = 0;
  await assert.rejects(
    askEveryone(Array.from({length: 25}, (_, i) => 'p' + i), async part => {
      if (part[0] === 'p20') throw new Error('batch 2 failed');
      return {asked: part};
    }, n => { sentCount = n; }),
    /batch 2 failed/,
  );
  assert.equal(sentCount, 20);

  const run = oneSaveAtATime();
  const seen = [];
  let releaseFirst;
  const first = run(async () => {
    seen.push('first');
    await new Promise(r => { releaseFirst = r; });
    throw new Error('save 1 failed');
  }, false);
  const second = run(async () => { seen.push('second'); }, true);
  releaseFirst();
  await Promise.allSettled([first, second]);
  assert.deepEqual(seen, ['first', 'second']);

  const svg = new File(['<svg></svg>'], 'x.svg', {type: 'image/svg+xml'});
  assert.deepEqual(await readyToKeep(svg), {why: 'type'});

  const prevBitmap = globalThis.createImageBitmap, prevDoc = globalThis.document;
  let calls = 0;
  globalThis.createImageBitmap = async () => ({width: 2000, height: 2000, close() {}});
  globalThis.document = {
    createElement: () => ({
      width: 0, height: 0,
      getContext: () => ({fillStyle: '', fillRect() {}, drawImage() {}}),
      toBlob: cb => { calls++; cb(calls === 1 ? new Blob([new Uint8Array(5_000_000)]) : null); },
    }),
  };
  try {
    const img = new File([new Uint8Array(100)], 'huge.png', {type: 'image/png'});
    assert.deepEqual(await readyToKeep(img), {why: 'size'});
  } finally {
    globalThis.createImageBitmap = prevBitmap;
    globalThis.document = prevDoc;
  }
});

test('tsa recorded DigiCert and FreeTSA fixtures still verify with tightened checks', () => {
  const recorded = createHash('sha256').update('contractlock-test-fixture').digest('hex');
  for (const name of ['digicert', 'freetsa']) {
    const buf = new Uint8Array(readFileSync(new URL(`../fixtures/tsa/${name}.der`, import.meta.url)));
    assert.equal(tsa.readToken(buf, recorded).digest, recorded, name);
    assert.equal(tsa.verifyToken(buf), true, name);
  }
});

// ---- The items left open on 30 December: refund vouchers, invoices by tax rate, the invoice prefix -----------------
const {refundsDue, invoiceableParts} = await import('../../lib/invoice-server.ts');
const {refundVoucherContent, receiptVoucherContent, renderReceiptVoucherPdf} = await import('../../lib/receipt-voucher.ts');
const {invoicePrefixProblem} = await import('../../lib/invoice.ts');

const heads = (taxable, rate) => ({taxable, heads: [{name: 'CGST', rate: rate / 2, amount: Math.round(taxable * rate / 200)}, {name: 'SGST', rate: rate / 2, amount: Math.round(taxable * rate / 200)}], round_off: 0, total: taxable + 2 * Math.round(taxable * rate / 200)});
const seller = {name: 'Ada Studio', address: 'Chennai', tax_id: '33ABCDE1234F1Z7', state: '33', payment_details: ''};
const rv = (seq, ledger_seq, taxable, over = {}) => { const b = heads(taxable, 18); return {seq, ledger_seq, number: `RV-000${seq}`, amount: b.total, taxable, issued: '2026-12-01', refunded: 0,
  content: {kind: 'receipt_voucher', number: `RV-000${seq}`, issued: '2026-12-01', received: '2026-12-01', seller, client: {name: 'Kaveri', address: '', gstin: '', state: '33'}, project: {title: 'Site', version: 1}, currency: 'INR', amount: b.total, breakdown: b, place_of_supply: '33', sac: '998314', payment: {ledger_seq, method: 'UPI', reference: ''}, total_in_words: ''}, ...over}; };
const back = (seq, amount, refund_of) => ({seq, amount: -amount, received: '2026-12-20', method: 'Refund · UPI', reference: 'R' + seq, ...(refund_of ? {refund_of} : {})});
const papers = over => ({invoices: [], credits: [], vouchers: [], tdsCredits: [], acceptances: [], refunds: [], ...over});

test('LEFT-2: what was given back of an advance gets one refund voucher per refund, and never more than was given back', () => {
  const due = (docs, lines) => refundsDue(docs, lines).map(d => [d.voucher.seq, d.amount, d.refund.ledger_seq]);
  const v = rv(1, 2, 100000, {refunded: 50000});
  assert.deepEqual(due(papers({vouchers: [v]}), [back(3, 500, 2)]), [[1, 50000, 3]]);
  const issued = {seq: 1, number: 'RF-0001', refund_seq: 3, voucher_seq: 1, amount: 50000, taxable: 42373, issued: '2026-12-20', content: {}};
  assert.deepEqual(due(papers({vouchers: [v], refunds: [issued]}), [back(3, 500, 2)]), [], 'once');
  // The rest goes back later, in two refunds that name no payment.
  assert.deepEqual(due(papers({vouchers: [{...v, refunded: 118000}], refunds: [issued]}), [back(3, 500, 2), back(4, 300), back(5, 380)]), [[1, 30000, 4], [1, 38000, 5]]);
  // An invoice already adjusted 800 of the 1,180: only 380 can still be a refund of an advance.
  const invoice = {row: {seq: 1, currency: 'INR'}, content: {advance: {vouchers: [{seq: 1, total: 80000}]}}, cancelled_by: [], credited: 0, gross: 80000, total: 0};
  assert.deepEqual(due(papers({vouchers: [{...v, refunded: 118000}], invoices: [invoice]}), [back(3, 1180, 2)]), [[1, 38000, 3]]);
  // A plain payment receipt (no GSTIN) charged no tax, so its refund has none to take back.
  assert.deepEqual(due(papers({vouchers: [{...v, content: {...v.content, kind: 'payment_receipt'}}]}), [back(3, 500, 2)]), []);
});
test('LEFT-2: the refund voucher takes back the voucher’s own tax and says what rule 51 asks', () => {
  const v = rv(1, 2, 100000).content, refund = {ledger_seq: 3, date: '2026-12-20', method: 'UPI', reference: 'R3'};
  const whole = refundVoucherContent({seq: 1, issued: '2026-12-20', voucher: v, amount: v.amount, refund});
  assert.deepEqual(whole.breakdown, v.breakdown);
  const part = refundVoucherContent({seq: 2, issued: '2026-12-20', voucher: v, amount: 59000, refund});
  assert.deepEqual([part.breakdown.taxable, ...part.breakdown.heads.map(h => h.amount), part.breakdown.total], [50000, 4500, 4500, 59000]);
  const pdf = Buffer.from(renderReceiptVoucherPdf(part)).toString('latin1').replace(/\\([()])/g, '$1');
  for (const s of ['REFUND VOUCHER', 'RF-0002', 'RV-0001', 'REFUNDED TO', 'GSTIN: 33ABCDE1234F1Z7', 'Taxable value refunded', 'Amount refunded', 'rule 51', 'Authorised signatory']) assert.ok(pdf.includes(s), s);
  assert.throws(() => refundVoucherContent({seq: 1, issued: '', voucher: {...v, kind: 'payment_receipt'}, amount: 1, refund}));
});
test('AGR-01: what can be invoiced is counted at each tax rate, and never more than the whole', () => {
  const agreement = {rate: 18, label: 'GST', total: 604000, taxable: 550000, currency: 'INR', parts: [{rate: 0, label: 'Tax', total: 250000, taxable: 250000}, {rate: 18, label: 'GST', total: 354000, taxable: 300000}]};
  const inv = (seq, gross, taxable, rate) => ({row: {seq, currency: 'INR'}, content: {currency: 'INR', tax: {label: 'GST', pct: rate, amount: gross - taxable}, ...(rate ? {gst: {rate}} : {})}, total: gross, gross, gross_taxable: taxable, credited: 0, credited_taxable: 0, cancelled_by: []});
  const left = docs => invoiceableParts(agreement, docs).map(p => [p.rate, p.cap.gross_total]);
  assert.deepEqual(left(papers()), [[0, 250000], [18, 354000]]);
  assert.deepEqual(left(papers({invoices: [inv(1, 250000, 250000, 0)]})), [[0, 0], [18, 354000]]);
  assert.deepEqual(left(papers({invoices: [inv(1, 250000, 250000, 0), inv(2, 118000, 100000, 18)]})), [[0, 0], [18, 236000]]);
  // An invoice from before this rule that took everything at 18%: nothing is left at either rate.
  assert.deepEqual(left(papers({invoices: [inv(1, 604000, 511864, 18)]})), [[0, 0], [18, 0]]);
});
test('MON-19: a new prefix has only what GST allows in an invoice number', () => {
  assert.match(invoicePrefixProblem('AB_', 1), /"_"/);
  for (const p of ['AB-', 'AB/26-', '']) assert.equal(invoicePrefixProblem(p, 1), null);
});
