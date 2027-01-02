// Behavioral regression tests for the Jan 2, 2027 audit fixes across PRs #97-#102.
import '../support/ts-resolve.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash, generateKeyPairSync, sign} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const {receiptVoucherContent, refundVoucherContent} = await import('../../lib/receipt-voucher.ts');
const {refundsDue} = await import('../../lib/invoice-server.ts');
const {advancesForPart} = await import('../../lib/invoice-cap.ts');
const {earlierMoney} = await import('../../lib/retainer.ts');
const {statementModel} = await import('../../lib/statement.ts');
const {verifyRecordFile} = await import('../../public/contractlock-verify.mjs');
const {authOutcome, parseInbound} = await import('../../lib/inbound.ts');
const {snsCertUrl, snsConfirmUrl, snsSignatureValid, snsVerdict, snsSignedText} = await import('../../lib/mail-events.ts');
const {inlineScripts, pagePolicy} = await import('../../lib/csp.ts');
const {paragraphDirection, visualPieces} = await import('../../lib/bidi.ts');
const {ensurePdfFonts} = await import('../../lib/pdf-fonts.ts');
const {setPdfShaper, wrap, PdfDocument} = await import('../../lib/pdf.ts');
const {localMail} = await import('../../lib/mail.ts');
const {parseChoice, shadeNote, themeScript, THEME_KEY, MODE_KEY} = await import('../../lib/theme.ts');
const {gstFromExclusive} = await import('../../lib/gst.ts');

const sha = s => createHash('sha256').update(s).digest('hex');

const rv100 = (overrides = {}) => receiptVoucherContent({
  seq: 1,
  issued: '2026-12-01',
  received: '2026-12-01',
  currency: 'INR',
  amount: 1180,
  seller: {name: 'Ada', address: 'BLR', tax_id: '29ABCDE1234F1Z5', payment_details: '', state: '29'},
  client: {name: 'Client', email: 'c@example.com'},
  project: {id: 'p1', title: 'Site', version: 1},
  tax_label: 'GST',
  tax_pct: 18,
  gst: {seller_state: '29', client_gstin: '', client_state: '29', client_address: 'BLR', sac: '998391', lut_arn: ''},
  payment: {ledger_seq: 1, method: 'UPI', reference: 'u1'},
  ...overrides,
});

// ---- Group A: PR #100 money, tax, and refund vouchers ----------------------------------------------
test('LEFT-2: partial refund vouchers reconcile exactly to the original receipt voucher', () => {
  const rv = rv100({amount: 1000});
  const first = refundVoucherContent({
    seq: 1, issued: '2026-12-02', voucher: rv, amount: 33333,
    refund: {ledger_seq: 2, date: '2026-12-02', method: 'UPI', reference: 'r1'},
  });
  const second = refundVoucherContent({
    seq: 2, issued: '2026-12-03', voucher: rv, amount: 33333,
    refund: {ledger_seq: 3, date: '2026-12-03', method: 'UPI', reference: 'r2'},
    prior: [first.breakdown],
  });
  const final = refundVoucherContent({
    seq: 3, issued: '2026-12-04', voucher: rv, amount: 33334,
    refund: {ledger_seq: 4, date: '2026-12-04', method: 'UPI', reference: 'r3'},
    prior: [first.breakdown, second.breakdown],
  });
  const all = [first.breakdown, second.breakdown, final.breakdown];
  assert.equal(all.reduce((s, b) => s + b.total, 0), rv.amount);
  assert.equal(all.reduce((s, b) => s + b.taxable, 0), rv.breakdown.taxable);
  for (const h of rv.breakdown.heads) {
    assert.equal(
      all.reduce((s, b) => s + (b.heads.find(x => x.name === h.name)?.amount ?? 0), 0),
      h.amount,
      h.name,
    );
  }
  assert.equal(
    all.reduce((s, b) => s + b.taxable + b.heads.reduce((hs, x) => hs + x.amount, 0) + b.round_off, 0),
    rv.amount,
  );
});

test('LEFT-2: refundsDue filters currency, skips refunds tied to another payment, and issues post-cancel 2nd voucher', () => {
  const rv = rv100({amount: 1000});
  const voucher = {seq: 1, ledger_seq: 1, number: 'RV-0001', amount: 100000, taxable: rv.breakdown.taxable, refunded: 100000, content: rv};
  const baseDocs = {
    invoices: [],
    vouchers: [voucher],
    credits: [],
    tdsCredits: [],
    acceptances: [],
    refunds: [{
      seq: 1, number: 'RF-0001', refund_seq: 4, voucher_seq: 1, amount: 40000, taxable: 33898,
      content: refundVoucherContent({seq: 1, issued: '2026-12-02', voucher: rv, amount: 40000, refund: {ledger_seq: 4, date: '2026-12-02', method: 'UPI', reference: 'r4'}}),
    }],
  };
  const lines = [
    {seq: 2, amount: -500, received: '2026-12-02', method: 'Refund · Card', reference: 'usd-r', refund_of: null},
    {seq: 3, amount: -600, received: '2026-12-02', method: 'Refund · UPI', reference: 'other', refund_of: 99},
    {seq: 4, amount: -1000, received: '2026-12-02', method: 'Refund · UPI', reference: 'main', refund_of: null},
  ];
  const currencies = new Map([[2, 'USD'], [3, 'INR'], [4, 'INR']]);
  const due = refundsDue(baseDocs, lines, currencies);
  assert.equal(due.length, 1);
  assert.equal(due[0].refund.ledger_seq, 4);
  assert.equal(due[0].amount, 60000);
});

test('AGR-01: advancesForPart isolates unadjusted advances by tax rate part', () => {
  const rv12 = rv100({tax_pct: 12, amount: 1120});
  const rv18 = rv100({tax_pct: 18, amount: 1180});
  const docs = {
    invoices: [],
    vouchers: [
      {seq: 1, ledger_seq: 1, number: 'RV-0001', issued: '2026-12-01', amount: 112000, taxable: rv12.breakdown.taxable, refunded: 0, content: rv12},
      {seq: 2, ledger_seq: 2, number: 'RV-0002', issued: '2026-12-01', amount: 118000, taxable: rv18.breakdown.taxable, refunded: 0, content: rv18},
    ],
    credits: [],
    tdsCredits: [],
    acceptances: [],
    refunds: [],
  };
  const parts = [
    {rate: 12, label: 'GST', total: 112000, taxable: 100000},
    {rate: 18, label: 'GST', total: 118000, taxable: 100000},
  ];
  assert.deepEqual(advancesForPart(docs, 'INR', parts[0], parts).map(a => a.seq), [1]);
  assert.deepEqual(advancesForPart(docs, 'INR', parts[1], parts).map(a => a.seq), [2]);
});

test('earlierMoney keeps distinct tax labels at the same percentage separate', () => {
  const mkMonth = (period, label) => ({
    version: 1, carry_over: 'none', fee_minor: 100000, tax: {label, pct: 12},
    period: {period, starts: `${period}-01`, ends: `${period}-28`, open_seq: 1, closed_seq: 2, lines: [], overage_cos: []},
  });
  const res = earlierMoney({period: 'monthly', carry_over: 'none', current: null, periods: []}, {months: [mkMonth('2026-10', 'VAT'), mkMonth('2026-11', 'GST')], changes_minor: 0}, 18);
  assert.equal(res.taxed.length, 2);
  assert.deepEqual(res.taxed.map(t => [t.label, t.pct]), [['VAT', 12], ['GST', 12]]);
});

test('statementModel does not split non-GST tax labels into CGST/SGST', () => {
  const content = {
    title: 'Design', client: 'Client', deliverables: '', exclusions: '',
    items: [{id: 'a', title: 'A', price: 1000, qty: 1, unit: 'item'}],
    fee: 1000, currency: 'INR', tax_label: 'VAT', tax_pct: 12, revisions: 1, due: '', notes: '',
  };
  const m = statementModel({
    project_id: 'p1', version: 1, content,
    agreement: {baseline_fee: 1000, fee: 1000, change_orders: [], rounds: {included: 1, used: 0, extra: 0}, delays: []},
    entries: [], time_zone: 'UTC', generated: '2026-12-01T00:00:00.000Z',
    billing: {tax_kind: 'intra', heads: null},
  });
  assert.equal(m.heads, undefined);
  assert.equal(m.tax, gstFromExclusive(100000, 12, 'none').heads[0].amount / 100);
});

// ---- Group B: PR #101 record verifier, inbound auth, SNS, CSP --------------------------------------
async function makeSignedRecord({format = 'contractlock-record-v2', decided = '2026-12-01T00:00:00.000Z', generated = '2026-12-01T00:00:00.000Z', withCheckpoint = true, withSide = false, withSideCheckpoint = true} = {}) {
  const {publicKey, privateKey} = generateKeyPairSync('ed25519');
  const x = publicKey.export({format: 'jwk'}).x;
  const kid = sha('k:' + x).slice(0, 16);
  const signMsg = msg => `${kid}.${sign(null, Buffer.from(msg), privateKey).toString('base64url')}`;
  const p = 'p1', content = {title: 'Site', client: 'Ann'};
  const anchor = sha(['scopeflow-baseline-v1', p, 1, JSON.stringify(content), 'Ann', decided].join('|'));
  const facts = {status: 'approved', comment: '', acknowledged: true, owner_session: false, via_api: false, contact_since: null, identity: null};
  const sig = signMsg(`scopeflow-anchor-v2:${anchor}:${sha('scopeflow-decision-v2|' + JSON.stringify(facts))}`);
  const sideEntries = [];
  if (withSide) {
    const payload = {title: 'Note', files: []}, ph = sha(JSON.stringify(payload)), prev = '0'.repeat(64);
    const h = sha(['contractlock-side-v1', prev, 1, p, 'kept', 'owner', decided, ph].join('|'));
    sideEntries.push({seq: 1, prev_hash: prev, kind: 'kept', actor: 'owner', created: decided, payload, payload_hash: ph, hash: h, signature: signMsg('contractlock-side-entry-v1:' + h)});
  }
  const side = withSide ? {
    project_id: p,
    entries: sideEntries,
    ...(withSideCheckpoint ? {checkpoint: {project_id: p, count: 1, head: sideEntries[0].hash, at: decided, signature: signMsg(`contractlock-side-head-v1:${p}:1:${sideEntries[0].hash}:${decided}`)}} : {}),
    timestamps: [],
  } : undefined;
  const parts = sha(JSON.stringify([[], [], side ? [side.entries.length, side.entries.at(-1).hash, []] : null]));
  const checkpoint = withCheckpoint ? (
    format === 'contractlock-record-v2'
      ? {project_id: p, version: 1, count: 0, head: '0'.repeat(64), cosigns: 0, timestamps: 0, parts, at: decided, signature: signMsg(`contractlock-head-v2:${p}:1:0:${'0'.repeat(64)}:0:0:${parts}:${decided}`)}
      : {project_id: p, count: 0, head: '0'.repeat(64), at: decided, signature: signMsg(`scopeflow-head-v1:${p}:0:${'0'.repeat(64)}:${decided}`)}
  ) : undefined;
  return {
    keys: [{kid, x}],
    record: {
      format, generated, project_id: p,
      decision: {version: 1, content, signer: 'Ann', decided, anchor, facts, signature: sig, identity_signature: null},
      anchors: {}, entries: [], cosigns: [], timestamps: [],
      ...(checkpoint ? {checkpoint} : {}),
      ...(side ? {side} : {}),
    },
  };
}

test('REC-12: v2 requires side.checkpoint, rejects unsigned backdated v2 checkpoint, rejects v2->v1 downgrade and dropped timestamps', async () => {
  const {record, keys} = await makeSignedRecord({withSide: true, withSideCheckpoint: false});
  const missingSideCp = await verifyRecordFile(record, {keys});
  assert.equal(missingSideCp.verdict, 'failed');
  assert.ok(missingSideCp.checks.some(c => c.name === 'Length of what was kept' && c.result === 'fail'));

  const {record: v2, keys: v2Keys} = await makeSignedRecord({withCheckpoint: true});
  v2.checkpoint.signature = null;
  const unsignedV2 = await verifyRecordFile(v2, {keys: v2Keys});
  assert.equal(unsignedV2.verdict, 'failed');
  assert.ok(unsignedV2.checks.some(c => c.name === 'Length of the record' && c.result === 'fail'));

  const {record: v1, keys: v1Keys} = await makeSignedRecord({format: 'contractlock-record-v1', decided: '2026-12-01T00:00:00.000Z', generated: '2027-01-02T00:00:00.000Z', withCheckpoint: false});
  const v1Post2027 = await verifyRecordFile(v1, {keys: v1Keys});
  assert.equal(v1Post2027.verdict, 'failed');

  const downgrade = await verifyRecordFile(v1, {keys: v1Keys, earlier: v2});
  assert.equal(downgrade.verdict, 'failed');
  assert.ok(downgrade.checks.some(c => c.name === 'Format' && c.result === 'fail'));

  const {record: withTs, keys: tsKeys} = await makeSignedRecord({withSide: true, withSideCheckpoint: true});
  withTs.timestamps = [{subject: 'decision', digest: withTs.decision.anchor, tsa: 'https://tsa.test', gen_time: '2026-12-01T00:00:00.000Z', token: 'AA=='}];
  withTs.side.timestamps = [{subject: 'side:1', digest: withTs.side.entries[0].hash, tsa: 'https://tsa.test', gen_time: '2026-12-01T00:00:00.000Z', token: 'AA=='}];
  const {record: droppedTs} = await makeSignedRecord({withSide: true, withSideCheckpoint: true});
  const tsCheck = await verifyRecordFile(droppedTs, {keys: tsKeys, earlier: withTs});
  assert.ok(tsCheck.checks.some(c => c.name === 'Timestamps' && c.result === 'fail'));
  assert.ok(tsCheck.checks.some(c => c.name === 'Side timestamps' && c.result === 'fail'));
});

test('SEC-05: display-name spoofing, SPF cross-contamination, nested comments, DMARC header.from mismatch, and shared suffixes', () => {
  const spoofFrom = parseInbound({
    From: '"ann@client.example <fake@client.example>" <eve@evil.example>',
    To: 'scope-x@in.example',
    TextBody: 'hello',
    Headers: [{Name: 'Authentication-Results', Value: 'mx; spf=pass smtp.mailfrom=eve@evil.example'}],
  });
  assert.equal(spoofFrom.from, 'eve@evil.example');

  const spfFailCross = parseInbound({
    From: 'ann@client.example',
    To: 'scope-x@in.example',
    TextBody: 'hello',
    receipt: {spfVerdict: {status: 'FAIL'}},
    mail: {source: 'ann@client.example'},
    Headers: [{Name: 'Authentication-Results', Value: 'mx; spf=pass smtp.mailfrom=eve@evil.example; dkim=pass header.d=evil.example'}],
  });
  assert.equal(authOutcome(spfFailCross.auth), 'unknown');

  const dmarcMisaligned = parseInbound({
    From: 'ann@client.example',
    To: 'scope-x@in.example',
    TextBody: 'hello',
    Headers: [{Name: 'Authentication-Results', Value: 'mx; dmarc=pass header.from=evil.example'}],
  });
  assert.equal(authOutcome(dmarcMisaligned.auth), 'unknown');

  const dmarcUnnamed = parseInbound({
    From: 'ann@client.example',
    To: 'scope-x@in.example',
    TextBody: 'hello',
    Headers: [{Name: 'Authentication-Results', Value: 'mx; spf=pass smtp.mailfrom=eve@evil.example; dmarc=pass'}],
  });
  assert.equal(authOutcome(dmarcUnnamed.auth), 'pass');

  const nested = parseInbound({
    From: 'ann@client.example',
    To: 'scope-x@in.example',
    TextBody: 'hello',
    Headers: [{Name: 'Authentication-Results', Value: 'mx; (a (b) c) spf=pass smtp.mailfrom=ann@client.example'}],
  });
  assert.equal(authOutcome(nested.auth), 'pass');

  const shared = parseInbound({
    From: 'ann@github.io',
    To: 'scope-x@in.example',
    TextBody: 'hello',
    Headers: [{Name: 'Authentication-Results', Value: 'mx; dkim=pass header.d=evil.github.io'}],
  });
  assert.equal(authOutcome(shared.auth), 'unknown');
});

test('JOB-12d: snsCertUrl, snsConfirmUrl, X.509 expiry, and region mismatch', async t => {
  assert.equal(snsCertUrl('https://sns.us-east-1.amazonaws.com/SimpleNotificationService-abc123.pem#frag'), null);
  assert.equal(snsConfirmUrl('https://sns.us-east-1.amazonaws.com:8443/?Action=ConfirmSubscription'), null);
  assert.equal(snsConfirmUrl('https://user:pass@sns.us-east-1.amazonaws.com/?Action=ConfirmSubscription'), null);
  assert.equal(snsConfirmUrl('https://sns.us-east-1.amazonaws.com/?Action=ConfirmSubscription#frag'), null);
  assert.ok(snsConfirmUrl('https://sns.us-east-1.amazonaws.com/?Action=ConfirmSubscription'));

  const dir = mkdtempSync(join(tmpdir(), 'sns-cert-'));
  try {
    const keyPath = join(dir, 'k.pem'), certPath = join(dir, 'c.pem');
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', keyPath, '-out', certPath, '-days', '1', '-subj', '/CN=sns.test'], {stdio: 'pipe'});
    const pem = readFileSync(certPath, 'utf8');
    const priv = readFileSync(keyPath, 'utf8');
    const env = {
      Type: 'Notification', MessageId: 'm1', TopicArn: 'arn:aws:sns:us-east-1:123:topic',
      Timestamp: new Date().toISOString(), Message: '{}', SignatureVersion: '2',
      SigningCertURL: 'https://sns.us-east-1.amazonaws.com/SimpleNotificationService-valid123.pem',
    };
    env.Signature = sign('RSA-SHA256', Buffer.from(snsSignedText(env)), priv).toString('base64');
    assert.equal(snsSignatureValid(env, pem), true);

    const mismatch = {...env, TopicArn: 'arn:aws:sns:eu-west-1:123:topic'};
    assert.equal(await snsVerdict(mismatch), 'invalid');

    const realNow = Date.now;
    Date.now = () => Date.parse('2035-01-01T00:00:00.000Z');
    try { assert.equal(snsSignatureValid(env, pem), false); }
    finally { Date.now = realNow; }

    const bigEnv = {...env, SigningCertURL: 'https://sns.us-east-1.amazonaws.com/SimpleNotificationService-big999.pem'};
    t.mock.method(globalThis, 'fetch', async () => new Response('x'.repeat(25_000), {status: 200}));
    assert.equal(await snsVerdict(bigEnv), 'unreachable');
  } finally { rmSync(dir, {recursive: true}); }
});

test('SEC-13: inlineScripts ignores data-src and corrupt prerender-manifest falls back safely', () => {
  const html = '<script data-src="/fake.js">run()</script><script src="/real.js">skip()</script>';
  assert.deepEqual(inlineScripts(html), ['sha256-' + createHash('sha256').update('run()').digest('base64')]);

  const home = process.cwd(), dir = mkdtempSync(join(tmpdir(), 'csp-bad-'));
  mkdirSync(join(dir, '.next/server/app'), {recursive: true});
  writeFileSync(join(dir, '.next/prerender-manifest.json'), '{not-json');
  process.chdir(dir);
  try {
    const policy = pagePolicy('/');
    assert.match(policy, /script-src /);
  } finally { process.chdir(home); rmSync(dir, {recursive: true}); }
});

// ---- Group C & D: PR #102 bidi/PDF/email & PR #99 theme fallback -----------------------------------
test('PDF-06: paragraphDirection handles ALM, visualPieces handles long alternating RTL/LTR without stack overflow, and wrap handles long RTL words', async () => {
  assert.equal(paragraphDirection('\u061c123 Hello'), 'rtl');
  const alternating = Array.from({length: 12000}, (_, i) => i % 2 === 0 ? 'ش' : 'a').join(' ');
  const pieces = visualPieces(alternating);
  assert.ok(pieces.length > 1000);

  setPdfShaper(await ensurePdfFonts());
  const longWord = 'م'.repeat(120);
  const lines = wrap(longWord, 60, 12);
  assert.ok(lines.length >= 2);
  const doc = new PdfDocument({info: {Title: 'Hello \u4e2d'}});
  assert.equal(doc.unprintable, true);
});

test('localMail wraps Arabic HTML in dir="rtl" lang="ar" and other languages in lang attribute', () => {
  const ar = localMail('scope', 'ar', {title: 'موقع', client: 'عميل', link: 'https://x.test/r/1'});
  assert.match(ar.html, /^<div dir="rtl" lang="ar">.*<\/div>$/);
  const hi = localMail('scope', 'hi', {title: 'साइट', client: 'ग्राहक', link: 'https://x.test/r/1'});
  assert.match(hi.html, /^<div lang="hi">.*<\/div>$/);
});

test('PR #99: old-look themes keep dark fallback when mode is null, and shadeNote checks theme a', () => {
  assert.deepEqual(parseChoice({theme: 'a', mode: null}), {theme: 'a', mode: 'dark'});
  assert.deepEqual(parseChoice({theme: 'e', mode: null}), {theme: 'e', mode: 'system'});
  const ds = {};
  new Function('document', 'localStorage', 'location', 'matchMedia', themeScript)(
    {documentElement: {dataset: ds}},
    {getItem: k => k === THEME_KEY ? 'b' : k === MODE_KEY ? null : null},
    {pathname: '/'},
    () => ({matches: false}),
  );
  assert.equal(ds.theme, 'b');
  assert.equal(ds.mode, 'dark');
  assert.equal(ds.scheme, 'dark');
  // #1F3FA8 is dark on #0F1D55 (old look A dark) -> returns a note; on #FFFFFF (E light) it would pass.
  assert.match(shadeNote('#1F3FA8', false), /lighter shade/);
});
