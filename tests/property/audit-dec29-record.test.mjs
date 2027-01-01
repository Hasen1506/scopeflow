// The audit of 29 December 2026, area "record": the signed record, its proofs and its outside checker.
import '../support/ts-resolve.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {makeTsa} from '../support/tsa.mjs';

process.env.SCOPEFLOW_SIGNING_SECRET ??= 'record-audit-signing-secret-0123456789abcdef';
const der = await import('../../lib/der.ts');
const tsa = await import('../../lib/tsa.ts');
const {tokenHolds} = await import('../../lib/record-proofs.ts');
const sha = s => createHash('sha256').update(s).digest('hex');

// ---- RFC 3161 timestamps -------------------------------------------------------------------------------
const authority = makeTsa(), at = {url: 'https://tsa.test/', auth: null};
const fixture = name => new Uint8Array(readFileSync(new URL(`../fixtures/tsa/${name}.der`, import.meta.url)));
/** The token again with the parts of its SignedData changed. */
function rebuilt(token, change) {
  const root = der.parse(token), parts = root.children[1].children[0].children.map(c => c.bytes);
  return der.seq(root.children[0].bytes, der.ctx(0, der.seq(...change(parts))));
}
const tstInfoFor = (digest, time) => der.seq(der.int(1), der.oid('1.2.3.4.1'), der.seq(der.seq(der.oid('2.16.840.1.101.3.4.2.1'), der.nul()), der.octets(der.fromHex(digest))), der.int(7), der.tlv(0x18, new TextEncoder().encode(time)));

test('REC-01: a date written into an unsigned part of a genuine token is not read, wherever it is put', async () => {
  const mine = sha('a rewritten record');
  for (const token of [(await tsa.requestTimestamp(sha('something else'), at, authority.fetchImpl)).token, fixture('digicert'), fixture('freetsa')]) {
    const forged = der.seq(der.oid('1.2.840.113549.1.9.16.1.4'), der.ctx(0, der.octets(tstInfoFor(mine, '20200101000000Z'))));
    for (const bad of [
      rebuilt(token, ([v, algs, ...rest]) => [v, der.tlv(0x31, forged, der.parse(algs).children[0].bytes), ...rest]),
      rebuilt(token, ([v, algs, ...rest]) => [v, algs, forged, ...rest]),
      rebuilt(token, ([, algs, encap, ...rest]) => [forged, algs, encap, ...rest]),
    ]) {
      let read = null;
      try { read = tsa.readToken(bad, mine); } catch { /* refused: right */ }
      assert.ok(!read || !tsa.verifyToken(bad), 'what is read is what was signed');
      assert.equal(tokenHolds({digest: mine, token: Buffer.from(bad).toString('base64'), gen_time: '2020-01-01T00:00:00.000Z'}), false);
    }
  }
});
test('REC-01: what is read is exactly what the signature covers, for tokens of real authorities too', () => {
  const digest = sha('contractlock-test-fixture');
  for (const name of ['digicert', 'freetsa']) {
    const t = tsa.readToken(fixture(name), digest);
    assert.equal(tokenHolds({digest, token: Buffer.from(t.token).toString('base64'), gen_time: t.gen_time}), true, name);
  }
});
test('REC-01, INF-03: an answer to another request is refused, so nobody on the way can replay one', async () => {
  const digest = sha('x'), old = authority.reply(Buffer.from(tsa.timestampRequest(digest)));
  await assert.rejects(tsa.requestTimestamp(digest, at, async () => new Response(old)), /another request/);
  const none = authority.reply(execFileSync('openssl', ['ts', '-query', '-digest', digest, '-sha256', '-cert', '-no_nonce'], {stdio: ['ignore', 'pipe', 'ignore']}));
  await assert.rejects(tsa.requestTimestamp(digest, at, async () => new Response(none)), /another request/);
  for (let i = 0; i < 3; i++) assert.equal((await tsa.requestTimestamp(digest, at, authority.fetchImpl)).digest, digest);
});
/** Another certificate for the test authority's own key, name and serial number. */
function reissued(usage) {
  const out = join(authority.dir, `again-${sha(usage).slice(0, 6)}.crt`), serial = execFileSync('openssl', ['x509', '-in', authority.cert, '-noout', '-serial'], {encoding: 'utf8'}).trim().split('=')[1];
  execFileSync('openssl', ['req', '-x509', '-key', authority.key, '-out', out, '-days', '60', '-set_serial', '0x' + serial, '-subj', '/CN=ContractLock Test TSA', '-addext', `extendedKeyUsage=${usage}`, '-addext', 'basicConstraints=CA:FALSE'], {stdio: 'pipe'});
  const pem = readFileSync(out, 'utf8');
  return {pem, der: new Uint8Array(Buffer.from(pem.replace(/-----[^-]+-----|\s/g, ''), 'base64'))};
}
const withCertificate = (token, cert) => rebuilt(token, ([v, algs, encap, _certs, infos]) => [v, algs, encap, der.ctx(0, cert), infos]);
test('REC-14: the certificate must be the very one the authority signed for, and one made only for timestamps', async () => {
  const digest = sha('y'), {token} = await tsa.requestTimestamp(digest, at, authority.fetchImpl);
  const swapped = withCertificate(token, reissued('critical,timeStamping').der);
  assert.equal(tsa.verifyToken(swapped), false);
  assert.equal(tsa.verifyToken(withCertificate(token, der.parse(token).children[1].children[0].children[3].children[0].bytes)), true, 'the same certificate put back is fine');
  assert.equal(tsa.authorityTrusted(token, {SCOPEFLOW_TSA_CA: authority.cert}), true);
  for (const usage of ['timeStamping', 'critical,timeStamping,serverAuth']) {
    const other = reissued(usage);
    assert.equal(tsa.authorityTrusted(withCertificate(token, other.der), {SCOPEFLOW_TSA_CA: other.pem}), false, usage);
  }
});
test('REC-14: a new token over SHA-1 is refused, one already stored keeps verifying', async () => {
  const weak = makeTsa({signerDigest: 'sha1'}), digest = sha('z');
  await assert.rejects(tsa.requestTimestamp(digest, at, weak.fetchImpl), /SHA-1/);
  const reply = new Uint8Array(weak.reply(Buffer.from(tsa.timestampRequest(digest)))), node = der.parse(reply).children[1];
  assert.equal(tsa.verifyToken(reply.slice(node.start, node.end)), true);
});

// ---- The outside checker (public/contractlock-verify.mjs) ----------------------------------------------
const {verifyRecordFile} = await import('../../public/contractlock-verify.mjs');
const S = await import('../../lib/signing.ts');
const L = await import('../../lib/ledger.ts');
const Seal = await import('../../lib/decision-seal.ts');
const Side = await import('../../lib/side-record.ts');
const {cosignMessage} = await import('../../lib/cosign.ts');
const {evidenceMessageSync} = await import('../../lib/otp-evidence.ts');
const {sealHistory, sealState} = await import('../../lib/ledger-server.ts');
const keys = S.publishedKeys(), day = n => new Date(Date.parse('2026-12-01T10:00:00.000Z') + n * 86400_000).toISOString();
const copy = x => JSON.parse(JSON.stringify(x));
async function chain(P, list, side) {
  const out = [];
  for (const [i, e] of list.entries()) {
    const base = {seq: i + 1, kind: e.kind, actor: e.actor ?? 'owner', created: e.created ?? day(i + 2), payload: e.payload, payload_hash: sha(JSON.stringify(e.payload)), prev_hash: out.at(-1)?.hash ?? L.GENESIS};
    const hash = side ? await Side.sideHash({...base, project_id: P}) : await L.entryHash({...base, baseline_version: e.baseline_version ?? 1}, e.anchor);
    out.push({...base, ...(side ? {} : {baseline_version: e.baseline_version ?? 1}), payload: e.hidden ? null : e.payload, hash, signature: e.unsealed ? null : S.signRecord(side ? Side.sideMessage(hash) : S.entryMessage(hash))});
  }
  return out;
}
/** The sealed end as docs/record-format.md describes it, written here from the description and not with the app's own code. */
async function endV2({P, version, list, end, at, signed, proofs, side}) {
  const row = t => [t.subject, t.digest, t.tsa, t.gen_time, t.token];
  const parts = sha(JSON.stringify([signed.map(c => [c.cosigner_id, c.role, c.signer, c.signed, c.signature]), proofs.map(row), side ? [side.entries.length, side.entries.at(-1).hash, side.timestamps.map(row)] : null]));
  return {project_id: P, version, count: list.length, head: end, cosigns: signed.length, timestamps: proofs.length, parts, at, signature: S.signRecord(`contractlock-head-v2:${P}:${version}:${list.length}:${end}:${signed.length}:${proofs.length}:${parts}:${at}`)};
}
/** A record file as lib/record-file.ts writes it. `format` 1: as it was before January 2027. `seal`: 2, 1 (older) or 0 (none). */
async function record({P = 'p_one', version = 1, seal = 2, status = 'approved', entries = [], side = [], cosigns = [], stamps = [], identity = null, decided = day(1), older = {}, format = 2} = {}) {
  const content = {title: 'Kitchen', fee: 1000}, signer = 'Ada', anchor = await L.anchorHash({project_id: P, version, content, signer, decided});
  const facts = Seal.decisionFacts({status, comment: '', decision_context: {acknowledged: true, identity}});
  const list = await chain(P, entries.map(e => ({anchor: older[e.baseline_version ?? 1] ?? anchor, ...e}))), end = list.at(-1)?.hash ?? L.GENESIS, at = day(9);
  const kept = await chain(P, side, true), keptEnd = kept.at(-1)?.hash;
  const signed = await Promise.all(cosigns.map(async c => ({...c, signature: S.signRecord(await cosignMessage(anchor, c))})));
  const proofs = await Promise.all(stamps.map(s => s(anchor, facts, list)));
  const kept_ = kept.length ? {format: 'contractlock-side-v1', project_id: P, entries: kept, checkpoint: {count: kept.length, head: keptEnd, at, signature: S.signRecord(Side.sideHeadMessage(P, kept.length, keptEnd, at))}, timestamps: []} : null;
  return copy({
    format: 'contractlock-record-v' + format, project_id: P,
    decision: {version, content, signer, decided, anchor, facts, signature: seal === 2 ? S.signRecord(Seal.decisionMessage(anchor, facts)) : seal === 1 ? S.signRecord(S.anchorMessage(anchor)) : null, identity_signature: identity ? S.signRecord(evidenceMessageSync(anchor, facts.identity)) : null},
    anchors: {...older, ...(list.length ? {[version]: anchor} : {})}, entries: list,
    checkpoint: format === 2 ? await endV2({P, version, list, end, at, signed, proofs, side: kept_}) : {project_id: P, count: list.length, head: end, at, signature: S.signRecord(`scopeflow-head-v1:${P}:${list.length}:${end}:${at}`)},
    cosigns: signed, timestamps: proofs,
    ...(kept_ ? {side: kept_} : {}),
    keys,
  });
}
const check = async (r, options) => (await verifyRecordFile(r, {keys, ...options}));
const verdict = async (r, options) => (await check(r, options)).verdict;
const pay = (over = {}) => ({kind: 'payment_received', payload: {amount: 500, method: 'upi'}, ...over});
const note = {kind: 'kept', payload: {title: 'Wall', what: 'note', note: 'It was wet', files: [], visible: true}};
async function stamp(subject, digest) {
  const t = await tsa.requestTimestamp(digest, at, authority.fetchImpl);
  return {subject, digest, tsa: t.tsa, gen_time: t.gen_time, token: Buffer.from(t.token).toString('base64')};
}
const whole = (more = {}) => record({...more, entries: [pay(), {kind: 'goodwill', payload: {note: 'x', visible: false}, hidden: true}, pay()], side: [note, {...note, hidden: true}], cosigns: [{cosigner_id: 'c1', role: 'Finance', signer: 'Bo', signed: day(2)}],
  identity: {method: 'email_otp', email: 'a***@x.test', verified_at: day(1), otp_id: 'o1'}, stamps: [(a, f) => stamp('decision', sha(Seal.decisionMessage(a, f))), (a, f, l) => stamp('ledger:3', l[2].hash)]});

test('honest record files of every kind keep verifying outside the app', async () => {
  const full = await whole(), out = await check(full, {earlier: await record({P: 'p_one'})});
  assert.equal(out.verdict, 'verified', JSON.stringify(out.checks));
  assert.equal(await verdict(await record({status: 'changes_requested'})), 'verified');
  assert.equal(await verdict(await record({stamps: [a => stamp('decision', a)]})), 'verified', 'an older timestamp over the anchor');
  const older = {format: 'contractlock-side-v1', generated: day(9), project_id: 'p_one', how_to_check: '', side: full.side, keys};
  assert.equal(await verdict(older), 'verified');
  assert.equal(await verdict(full, {earlier: older}), 'verified');
  assert.equal(await verdict(full, {expect: full.checkpoint, expect_side: full.side.checkpoint}), 'verified');
  assert.equal(await verdict(await record({seal: 1})), 'incomplete', 'the older seal does not cover the answer');
});
test('REC-06: a record renamed to "only what was kept" is not checked as less than it is', async () => {
  const full = await whole(), renamed = {...copy(full), format: 'contractlock-side-v1'};
  renamed.decision.facts.status = 'changes_requested';
  assert.equal(await verdict(renamed), 'failed');
  // With the agreement cut out as well, the earlier copy tells.
  const {format: _f, project_id, side} = full, cut = {format: 'contractlock-side-v1', project_id, side, keys};
  assert.notEqual(await verdict(cut, {earlier: full}), 'verified');
  assert.notEqual(await verdict(cut, {expect: full.checkpoint}), 'verified');
  assert.ok(!(await check(cut)).checks.some(c => /Nothing had been agreed/.test(c.detail)), 'and nothing is said that was not checked');
});
test('REC-07: contents taken out of anything but a private note are not passed over', async () => {
  for (const kind of ['payment_received', 'change_order', 'settle', 'refund']) {
    const out = await check(await record({entries: [pay(), {kind, payload: {amount: 1}, hidden: true}]}));
    assert.notEqual(out.verdict, 'verified', kind);
    assert.ok(out.checks.some(c => c.result === 'warn' && c.detail.includes(kind)));
  }
  for (const side of [[note, {kind: 'point', payload: {topic: 't'}, hidden: true}], [{...note, hidden: true}, {kind: 'shown', payload: {ref_seq: 1}}]]) assert.notEqual(await verdict(await record({side})), 'verified');
});
test('REC-08: a timestamp counts only with a token that is signed over that very entry', async () => {
  // In the older kind of file, whose seal does not cover timestamps, so each is judged by its own token alone.
  const good = await whole({format: 1});
  for (const spoil of [t => { t.token = 'NOT_A_TOKEN'; }, t => { t.token = Buffer.from('GARBAGE').toString('base64'); }, t => { t.gen_time = '2020-01-01T00:00:00.000Z'; }, t => { t.subject = 'ledger:999'; }, t => { t.subject = 'ledger:1'; }, (t, r) => { t.token = r.timestamps[0].token; },
    t => { const b = Buffer.from(t.token, 'base64'); b[b.length - 5] ^= 1; t.token = b.toString('base64'); }]) {
    const r = copy(good); spoil(r.timestamps[1], r);
    assert.equal(await verdict(r), 'failed', String(spoil));
  }
  const r = copy(good); r.side.timestamps = [{subject: 'side:1', digest: r.side.entries[0].hash, tsa: 'X', gen_time: day(3), token: 'GARBAGE'}];
  assert.equal(await verdict(r), 'failed');
  r.side.timestamps = [await stamp('side:1', r.side.entries[0].hash)];
  assert.equal(await verdict(r), 'verified');
});
test('REC-01, REC-08: the outside checker reads tokens of real authorities, and never a forged date in one', async () => {
  const digest = sha('contractlock-test-fixture');
  // A side entry cannot be made to hash to the recorded digest, so only the token's own check is looked at.
  for (const name of ['digicert', 'freetsa']) {
    const t = tsa.readToken(fixture(name)), side = {project_id: 'p', entries: [{seq: 1, hash: digest}], timestamps: [{subject: 'side:1', digest, tsa: name, gen_time: t.gen_time, token: Buffer.from(t.token).toString('base64')}]};
    const look = async s => (await verifyRecordFile({format: 'contractlock-side-v1', project_id: 'p', side: s}, {keys})).checks.find(c => c.name === 'Timestamp by ' + name);
    const ok = await look(side);
    assert.equal(ok.result, 'pass', ok.detail);
    assert.match(ok.detail, /Not checked here: that this certificate belongs to a real authority/);
    const mine = sha('mine'), forged = rebuilt(t.token, ([ver, algs, ...rest]) => [ver, der.tlv(0x31, der.seq(der.oid('1.2.840.113549.1.9.16.1.4'), der.ctx(0, der.octets(tstInfoFor(mine, '20200101000000Z')))), der.parse(algs).children[0].bytes), ...rest]);
    assert.equal((await look({...side, entries: [{seq: 1, hash: mine}], timestamps: [{...side.timestamps[0], digest: mine, gen_time: '2020-01-01T00:00:00.000Z', token: Buffer.from(forged).toString('base64')}]})).result, 'fail');
  }
});
test('REC-08: the checker reads tokens signed with an elliptic-curve key too', async () => {
  const ec = makeTsa({newkey: ['ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1']});
  for (let i = 0; i < 4; i++) {
    const r = await record({stamps: [async a => { const t = await tsa.requestTimestamp(a, at, ec.fetchImpl); return {subject: 'decision', digest: a, tsa: t.tsa, gen_time: t.gen_time, token: Buffer.from(t.token).toString('base64')}; }]});
    assert.equal(await verdict(r), 'verified');
  }
});
test('REC-09: an earlier copy is compared whether or not it had a sealed count, and only with its own agreement', async () => {
  const before = await record({entries: [pay(), pay()]}), now = await record({entries: [pay()]});
  delete before.checkpoint;
  assert.equal(await verdict(now, {earlier: before}), 'failed');
  assert.equal(await verdict(await record({entries: [pay(), pay(), pay()]}), {earlier: before}), 'verified');
  const empty = await record({P: 'p_other'});
  assert.equal(await verdict(now, {earlier: empty}), 'failed', 'another agreement');
  assert.equal(await verdict(now, {expect: empty.checkpoint}), 'failed', 'also when only its end is given');
  assert.equal(await verdict(now, {earlier: {hello: 1}}), 'failed'); assert.equal(await verdict(now, {earlier: null}), 'failed');
  assert.equal(await verdict(now, {earlier: await record()}), 'verified');
});
test('REC-10: the checker and the server agree about parts without a seal', async () => {
  // The server's rule: an unsealed part after a sealed one is invalid, whatever the version of the seal.
  const server = states => sealState(sealHistory(states.map(check => ({at: day(1), check}))));
  assert.equal(server(['valid', 'unsigned']), 'invalid');
  assert.equal(await verdict(await record({seal: 1, entries: [pay({unsealed: true})]})), 'failed');
  assert.equal(await verdict(await record({seal: 2, entries: [pay({unsealed: true})]})), 'failed');
  // Sealing came on between version 1 and version 2: nothing is wrong, part is not proved.
  const older = {1: sha('version one')};
  assert.equal(server(['unsigned', 'unsigned', 'valid']), 'unsigned');
  assert.equal(await verdict(await record({version: 2, older, entries: [pay({unsealed: true})]})), 'incomplete');
  assert.equal(server(['valid', 'valid', 'unsigned']), 'invalid');
  assert.equal(await verdict(await record({version: 2, seal: 0, older, entries: [pay()]})), 'failed');
  assert.equal(await verdict(await record({seal: 0})), 'incomplete');
  assert.equal(await verdict(await record({seal: 0, decided: '2027-02-01T00:00:00.000Z'})), 'failed', 'nothing is saved unsealed from 2027 on');
});
test('REC-10: a side count of another project, and a damaged file, fail in plain words', async () => {
  const r = await whole(); r.side.checkpoint.project_id = 'p_other';
  assert.equal(await verdict(r), 'failed');
  for (const spoil of [x => { delete x.decision.facts; }, x => { x.entries = 5; }, x => { x.side = {project_id: x.project_id}; }, x => { x.side.entries = [null]; }]) {
    const bad = await whole(); spoil(bad);
    assert.equal(await verdict(bad), 'failed', String(spoil));
  }
});
test('REC-12: what was taken out of a copy is noticed without an earlier one', async () => {
  const full = await whole();
  const out = {
    countersignature: r => { r.cosigns = []; }, timestamp: r => { r.timestamps.pop(); }, 'what was kept': r => { delete r.side; }, 'the sealed end': r => { delete r.checkpoint; },
    'and the counts with it': r => { r.cosigns = []; r.checkpoint.cosigns = 0; r.checkpoint.parts = sha(JSON.stringify([[], [], null])); },
    'the newer format': r => { r.cosigns = []; r.format = 'contractlock-record-v1'; }, 'the last entry of what was kept': r => { r.side.entries.pop(); delete r.side.checkpoint; },
  };
  for (const [what, edit] of Object.entries(out)) { const r = copy(full); edit(r); assert.equal(await verdict(r), 'failed', what); }
  // The app writes the same end as the description says.
  const I = await import('../../lib/ledger-integrity.ts'), c = full.checkpoint, mine = await I.checkpoint('p_one', 1, {count: c.count, head: c.head}, full.cosigns, full.timestamps, full.side, c.at);
  assert.deepEqual({...mine, signature: null}, {...c, signature: null});
  assert.equal(S.verifyRecordDetailed(I.checkpointMessage(mine), c.signature), 'valid');
});
test('REC-12: a file from before January 2027 still checks, and says what its seal leaves out', async () => {
  const old = await record({format: 1, entries: [pay()], cosigns: [{cosigner_id: 'c1', role: 'Finance', signer: 'Bo', signed: day(2)}]}), r = await check(old);
  assert.equal(r.verdict, 'verified', JSON.stringify(r.checks));
  assert.match(r.checks.find(c => c.name === 'Length of the record').detail, /does not count countersignatures/);
  // Its seal under a file of the newer kind proves nothing.
  assert.equal(await verdict({...copy(old), format: 'contractlock-record-v2'}), 'failed');
});
test('REC-12: a countersignature taken out is noticed against an earlier copy', async () => {
  const before = await record({format: 1, cosigns: [{cosigner_id: 'c1', role: 'Finance', signer: 'Bo', signed: day(2)}]}), now = copy(before); now.cosigns = [];
  assert.equal(await verdict(now), 'verified');
  const out = await check(now, {earlier: before});
  assert.equal(out.verdict, 'failed'); assert.ok(out.checks.some(c => c.name === 'Countersignature (Finance)' && c.result === 'fail'));
});
test('REC-16: a seal is exactly key and signature, and published keys follow the settings asked about', () => {
  const m = 'm', s = S.signRecord(m);
  assert.equal(S.verifyRecordDetailed(m, s), 'valid');
  for (const more of ['.garbage.more', '.', '=', '$', ' ']) assert.equal(S.verifyRecordDetailed(m, s + more), 'invalid', more);
  const other = {SCOPEFLOW_SIGNING_SECRET: 'another-signing-secret-0123456789-abcdef'}, [key] = S.publishedKeys(other);
  assert.equal(key.x, S.publicKeyOfSecret(other.SCOPEFLOW_SIGNING_SECRET));
  assert.deepEqual(S.publishedKeys({}), []);
});
test('REC-17: an unsealed record is judged by its moment, in whatever notation the date stands', () => {
  const production = {NODE_ENV: 'production'};
  for (const late of ['2027-01-01T00:00:00.000Z', '2027-01-01 00:00:00+00', '2027-01-01 05:30:00+05:30', 'someday']) assert.equal(Seal.unsealedIsForged(late, production), true, late);
  for (const early of ['2026-12-31T23:59:59.999Z', '2026-12-31 23:59:59+00', null, undefined]) assert.equal(Seal.unsealedIsForged(early, production), false, String(early));
  assert.equal(Seal.unsealedIsForged('2028-01-01T00:00:00.000Z', {}), false);
});

// ---- PDF signatures and stored files -------------------------------------------------------------------
const {ensurePdfFonts} = await import('../../lib/pdf-fonts.ts'), {PdfDocument} = await import('../../lib/pdf.ts');
const pades = await import('../../lib/pades.ts');
const {decryptFile, encryptFile} = await import('../../lib/side-files.ts');
const pdf = () => { const d = new PdfDocument({info: {Title: 'Receipt'}}); d.text(48, 780, 'Receipt', {size: 12}); return d.toBytes(); };
test('REC-15: a PDF is signed only with the key of its own certificate, and one that fell short is not kept', async () => {
  await ensurePdfFonts();
  const own = {SCOPEFLOW_PDF_SIGN_CERT: authority.cert, SCOPEFLOW_PDF_SIGN_KEY: authority.key}, quiet = console.warn; console.warn = () => {};
  try {
    assert.ok(pades.padesConfig(own));
    const swapped = {...own, SCOPEFLOW_PDF_SIGN_KEY: makeTsa().key}, original = pdf();
    assert.equal(pades.padesConfig(swapped), null);
    assert.deepEqual(await pades.signPdfAsConfigured(original, {}, swapped), {pdf: original, complete: false}, 'unsigned, and said to be unfinished');
    assert.equal((await pades.signPdfAsConfigured(original, {timestamp: null}, own)).complete, true);
    // The timestamp was asked for and the authority is down: signed without it, and not kept.
    const down = await pades.signPdfAsConfigured(original, {timestamp: {url: 'http://127.0.0.1:9/', auth: null}}, own);
    assert.equal(down.complete, false); assert.ok(down.pdf.length > original.length);
    assert.deepEqual(await pades.signPdfAsConfigured(original, {}, {}), {pdf: original, complete: true}, 'signing is off: nothing is missing');
    // A stored receipt is not reused once signing is turned on, or its certificate or timestamp changes.
    const levels = [{}, own, {...own, SCOPEFLOW_TSA_URL: 'https://tsa.test/'}, {...own, SCOPEFLOW_PDF_SIGN_CERT: makeTsa().cert}].map(e => JSON.stringify(pades.signingLevel(e)));
    assert.equal(new Set(levels).size, 4); assert.equal(levels[0], '{}');
  } finally { console.warn = quiet; }
});
test('REC-20: a file is never stored open because the encryption key is unusable', () => {
  const before = process.env.SCOPEFLOW_ENCRYPTION_KEY, quiet = console.error, bytes = new Uint8Array([1, 2, 3]); console.error = () => {};
  try {
    delete process.env.SCOPEFLOW_ENCRYPTION_KEY;
    assert.equal(encryptFile(bytes, 'a').encrypted, false, 'without a key each row says that it is not encrypted');
    process.env.SCOPEFLOW_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
    const box = encryptFile(bytes, 'a');
    assert.equal(box.encrypted, true); assert.deepEqual([...decryptFile({data: Buffer.from(box.data), encrypted: true}, 'a')], [1, 2, 3]);
    process.env.SCOPEFLOW_ENCRYPTION_KEY = 'too short';
    assert.throws(() => encryptFile(bytes, 'a'), {name: 'Unavailable'});
  } finally { console.error = quiet; if (before === undefined) delete process.env.SCOPEFLOW_ENCRYPTION_KEY; else process.env.SCOPEFLOW_ENCRYPTION_KEY = before; }
});
