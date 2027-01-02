// ContractLock record checker. No dependencies, no network, nothing from ContractLock's servers.
//
//   node contractlock-verify.mjs my-record.json --keys signing-keys.json
//   node contractlock-verify.mjs my-record.json --keys signing-keys.json --file photo.jpg     is this photo on it?
//
// my-record.json is the file behind "Download the full record" on the client's page.
// signing-keys.json is what https://<the ContractLock site>/api/signing-key returned. Save it yourself,
// ideally on the day you sign: the keys inside the record file are only a convenience, because
// somebody who forges a record can also write their own key into it.
//
// The same file runs in a browser (the "Check a saved copy" box on /verify imports it).
// The format is described in docs/record-format.md of the public repository.

const GENESIS = '0'.repeat(64);
const encode = s => new TextEncoder().encode(s);
const sha256 = text => sha256Bytes(encode(text));
async function sha256Bytes(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
}
function fromBase64Url(s) {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error('not base64url');
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/')), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Keys by id. The id must really be the first 16 hex digits of SHA-256(x), or the key is ignored. */
async function keyring(keys) {
  const ring = new Map();
  for (const k of keys ?? []) if (k && typeof k.x === 'string' && (await sha256(k.x)).slice(0, 16) === k.kid) ring.set(k.kid, k);
  return ring;
}
/** 'valid' | 'invalid' | 'unknown_key' | 'unsigned' | 'unsupported' */
async function checkSignature(ring, message, signature) {
  if (!signature) return 'unsigned';
  const [kid, value, ...more] = String(signature).split('.');
  if (!value || more.length) return 'invalid';
  const jwk = ring.get(kid);
  if (!jwk) return 'unknown_key';
  let key;
  try { key = await crypto.subtle.importKey('jwk', {kty: 'OKP', crv: 'Ed25519', x: jwk.x}, {name: 'Ed25519'}, false, ['verify']); } catch { return 'unsupported'; }
  try { return await crypto.subtle.verify({name: 'Ed25519'}, key, fromBase64Url(value), encode(message)) ? 'valid' : 'invalid'; } catch { return 'invalid'; }
}

/** From this day ContractLock saves nothing without a seal, so an unsealed part with a later date is not one of its records. */
const SEALING_REQUIRED_FROM = Date.parse('2027-01-01T00:00:00.000Z');
const mustBeSealed = at => !!at && !(Date.parse(at) < SEALING_REQUIRED_FROM);

// ---- Timestamps (RFC 3161): just enough DER to read a token and check the signature on it ----------------
function der(bytes, at = 0) {
  const id = bytes[at];
  let i = at + 2, n = bytes[at + 1];
  if (n === undefined || (id & 31) === 31) throw new Error('DER');
  if (n & 128) { let k = n & 127; if (!k || k > 4) throw new Error('DER'); for (n = 0; k--;) n = n * 256 + bytes[i++]; }
  if (!(i + n <= bytes.length)) throw new Error('DER');
  const node = {id, all: bytes.subarray(at, i + n), body: bytes.subarray(i, i + n), kids: []};
  if (id & 32) for (let p = 0; p < n;) { const kid = der(node.body, p); node.kids.push(kid); p += kid.all.length; }
  return node;
}
const hex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
const isOid = (n, value) => n?.id === 6 && hex(n.body) === value;
const PKCS7 = '2a864886f70d0107', PKCS9 = '2a864886f70d0109';
const HASH = {'2b0e03021a': 'SHA-1', '608648016503040201': 'SHA-256', '608648016503040202': 'SHA-384', '608648016503040203': 'SHA-512'};
const CURVE = {'2a8648ce3d030107': ['P-256', 32], '2b81040022': ['P-384', 48], '2b81040023': ['P-521', 66]};
/** Whether `t.token` is a signed timestamp over `t.digest` at `t.gen_time`: {state: 'valid' | 'invalid' | 'unsupported', by}. */
async function checkToken(t) {
  try {
    const raw = atob(t.token), bytes = Uint8Array.from(raw, c => c.charCodeAt(0)), root = der(bytes);
    if (root.all.length !== bytes.length || root.kids.length !== 2 || root.kids[1].id !== 160 || root.kids[1].kids.length !== 1) return {state: 'invalid'};
    // Every part is read from its one place: a date anywhere else in the token is not signed.
    const signedData = root.kids[1].kids[0];
    if (signedData.kids.length < 4) return {state: 'invalid'};
    const [, algs, encap] = signedData.kids, infos = signedData.kids.at(-1), signer = infos.kids[0];
    if (!isOid(root.kids[0], PKCS7 + '02') || encap.id !== 48 || encap.kids.length !== 2 || !isOid(encap.kids[0], PKCS9 + '100104') || encap.kids[1].id !== 160 || encap.kids[1].kids.length !== 1) return {state: 'invalid'};
    const info = encap.kids[1].kids[0];
    if (info.id !== 4 || infos.id !== 49 || infos.kids.length !== 1 || algs.id !== 49 || !algs.kids.length) return {state: 'invalid'};
    const parsedInfo = der(info.body);
    if (parsedInfo.all.length !== info.body.length) return {state: 'invalid'};
    const [, , imprint, , time] = parsedInfo.kids, date = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\.\d+)?Z$/.exec(String.fromCharCode(...time.body));
    if (HASH[hex(imprint.kids[0].kids[0].body)] !== 'SHA-256' || hex(imprint.kids[1].body) !== t.digest || !date) return {state: 'invalid'};
    const dt = new Date(`${date[1]}-${date[2]}-${date[3]}T${date[4]}:${date[5]}:${date[6]}${date[7] ?? ''}Z`);
    if (Number.isNaN(dt.getTime()) || dt.getUTCFullYear() !== Number(date[1]) || dt.getUTCMonth() + 1 !== Number(date[2]) || dt.getUTCDate() !== Number(date[3])
      || dt.getUTCHours() !== Number(date[4]) || dt.getUTCMinutes() !== Number(date[5]) || dt.getUTCSeconds() !== Number(date[6])
      || dt.getTime() !== Date.parse(t.gen_time)) return {state: 'invalid'};
    // The signer's certificate: the one named by issuer and serial number, and by its own fingerprint.
    if (signer.kids[1]?.id !== 48 || signer.kids[1].kids.length !== 2) return {state: 'invalid'};
    const [issuer, serial] = signer.kids[1].kids, certs = signedData.kids.find(k => k.id === 160)?.kids ?? [];
    const fields = c => { const tbs = c.kids[0].kids; return tbs.slice(tbs[0].id === 160 ? 1 : 0); };
    const named = certs.filter(c => hex(fields(c)[0].all) === hex(serial.all)), cert = named.find(c => hex(fields(c)[2].all) === hex(issuer.all));
    const algorithm = HASH[hex(signer.kids[2].kids[0].body)], attrs = signer.kids.find(k => k.id === 160), signature = signer.kids.find(k => k.id === 4).body;
    const attribute = oid => attrs.kids.find(a => isOid(a.kids[0], PKCS9 + oid))?.kids[1].kids[0];
    const digest = async (name, bytes) => hex(new Uint8Array(await crypto.subtle.digest(name, bytes)));
    if (!cert || !algorithm || !isOid(attribute('03'), PKCS9 + '100104') || hex(attribute('04').body) !== await digest(algorithm, info.body)) return {state: 'invalid'};
    let sawCertId = false;
    for (const [oid, usual] of [['10020c', 'SHA-1'], ['10022f', 'SHA-256']]) {
      const id = attribute(oid)?.kids[0].kids[0].kids;
      if (!id) continue;
      sawCertId = true;
      if (hex(id.find(k => k.id === 4).body) !== await digest(id[0].id === 48 ? HASH[hex(id[0].kids[0].body)] : usual, cert.all)) return {state: 'invalid'};
    }
    if (!sawCertId) return {state: 'invalid'};
    const subject = fields(cert)[4], spki = fields(cert)[5], [type, parameters] = spki.kids[0].kids;
    const by = subject.kids.map(k => k.kids[0]).find(a => isOid(a.kids[0], '550403')), curve = CURVE[hex(parameters?.body ?? [])];
    let scheme, value = signature;
    if (isOid(type, '2a864886f70d010101')) scheme = {name: 'RSASSA-PKCS1-v1_5', hash: algorithm};
    else if (isOid(type, '2a8648ce3d0201') && curve) {
      scheme = {name: 'ECDSA', namedCurve: curve[0], hash: algorithm};
      const parts = der(signature).kids.map(k => k.body[0] === 0 ? k.body.subarray(1) : k.body);
      value = new Uint8Array(2 * curve[1]); parts.forEach((b, i) => value.set(b, (i + 1) * curve[1] - b.length));
    } else return {state: 'unsupported'};
    // Signed attributes are signed as a SET (0x31), not in the form they are stored in.
    const signed = attrs.all.slice(); signed[0] = 49;
    let key;
    try { key = await crypto.subtle.importKey('spki', spki.all.slice(), scheme, false, ['verify']); } catch { return {state: 'unsupported'}; }
    return {state: await crypto.subtle.verify(scheme, key, value.slice(), signed) ? 'valid' : 'invalid', by: by ? new TextDecoder().decode(by.kids[1].body) : null};
  } catch { return {state: 'invalid'}; }
}
async function checkStamp(t, covers, add) {
  const name = `Timestamp by ${t.tsa}`;
  if (!covers) return add(name, 'fail', 'This timestamp is for something else.');
  const {state, by} = await checkToken(t);
  if (state === 'invalid') return add(name, 'fail', 'The token is not a signed timestamp of this fingerprint at the time stated.');
  if (state === 'unsupported') return add(name, 'warn', 'This checker cannot read the kind of key the token was signed with.');
  add(name, 'pass', `${t.gen_time}: ${t.subject.startsWith('side:') ? t.subject.replace('side:', 'entry ') : t.subject === 'decision' ? 'the decision' : t.subject.replace('ledger:', 'entry ').replace(/^cosign:.*/, 'the countersignature')} already existed, signed by the holder of the certificate “${by ?? 'without a name'}”. Not checked here: that this certificate belongs to a real authority. For that: openssl ts -verify -digest ${t.digest} -in token.tst -token_in -CAfile <authority CA>.`);
}

const identityJson = i => (i.method === 'email_otp'
  ? JSON.stringify({method: i.method, email: i.email, verified_at: i.verified_at, otp_id: i.otp_id})
  : JSON.stringify({method: i.method, phone: i.phone, verified_at: i.verified_at, otp_id: i.otp_id}));
/** The decision's facts with their keys in the sealed order. */
const factsJson = f => JSON.stringify({
  status: f.status, comment: f.comment, acknowledged: f.acknowledged, owner_session: f.owner_session, via_api: f.via_api, contact_since: f.contact_since,
  identity: f.identity ? JSON.parse(identityJson(f.identity)) : null,
});

/** Checks the side record: photos and messages kept, questions and answers, in a chain of their own. */
async function checkSide(side, ring, seal, add, requireSideCheckpoint = false) {
  const {project_id: p, entries} = side;
  let prev = GENESIS, broken = '';
  const states = [];
  for (const [n, e] of entries.entries()) {
    const at = `Entry ${n + 1}`;
    if (e.seq !== n + 1 || e.prev_hash !== prev) { broken = `${at} does not follow the one before it.`; break; }
    if (e.payload !== null && await sha256(JSON.stringify(e.payload)) !== e.payload_hash) { broken = `${at}: its contents do not match its fingerprint.`; break; }
    if (await sha256(['contractlock-side-v1', e.prev_hash, e.seq, p, e.kind, e.actor, e.created, e.payload_hash].join('|')) !== e.hash) { broken = `${at}: its fingerprint does not match.`; break; }
    states.push(await checkSignature(ring, 'contractlock-side-entry-v1:' + e.hash, e.signature));
    prev = e.hash;
  }
  if (broken) add('Kept, asked and answered', 'fail', broken);
  else {
    const late = states.findIndex((s, i) => s === 'unsigned' && (states.slice(0, i).includes('valid') || mustBeSealed(entries[i].created)));
    if (late >= 0) add('Kept, asked and answered', 'fail', `Entry ${late + 1} has no seal although it must have one.`);
    else seal('Kept, asked and answered', ['invalid', 'unknown_key', 'unsupported', 'unsigned'].find(s => states.includes(s)) ?? 'valid', `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'} in an unbroken chain, each one sealed.`);
    const hidden = entries.filter(e => e.payload === null && e.kind === 'kept').length;
    if (hidden) add('Private entries', 'pass', `${hidden} private ${hidden === 1 ? 'entry is' : 'entries are'} in the chain by fingerprint only.`);
    // Only a private entry, and the removal of its copy, may be without contents; once shown it is not private.
    const shown = new Set(entries.filter(e => e.kind === 'shown').map(e => e.payload?.ref_seq));
    leftOut(entries.filter(e => e.payload === null && (e.kind === 'kept' ? shown.has(e.seq) : e.kind !== 'file_removed' || shown.size > 0)), add);
  }
  const c = side.checkpoint;
  if (!c) add('Length of what was kept', requireSideCheckpoint ? 'fail' : 'warn', requireSideCheckpoint ? 'The sealed count is missing from a version 2 file: entries could be missing from the end.' : 'No sealed count: entries could be missing from the end.');
  else if ((c.project_id ?? p) !== p) add('Length of what was kept', 'fail', 'The sealed count belongs to another agreement.');
  else if (c.count !== entries.length || (!broken && c.head !== prev)) add('Length of what was kept', 'fail', `The sealed count says ${c.count} entries, but this file has ${entries.length}.`);
  else seal('Length of what was kept', await checkSignature(ring, `contractlock-side-head-v1:${p}:${c.count}:${c.head}:${c.at}`, c.signature), `Sealed at ${c.count} ${c.count === 1 ? 'entry' : 'entries'} on ${c.at}.`, requireSideCheckpoint ? '2027-01-01T00:00:00.000Z' : c.at);
  for (const t of side.timestamps ?? []) await checkStamp(t, entries.some(e => 'side:' + e.seq === t.subject && e.hash === t.digest), add);
}
function leftOut(entries, add) {
  for (const e of entries) add('Contents left out', 'warn', `Entry ${e.seq} (${e.kind}) is here by fingerprint only: this copy does not say what it held.`);
}
/** Which kept entry a file on your own device belongs to: the original or the copy ContractLock stored. */
export async function findKeptFile(record, bytes) {
  const fingerprint = await sha256Bytes(bytes);
  for (const e of record?.side?.entries ?? []) for (const f of (e.kind === 'kept' && e.payload?.files) || []) {
    if (f.sha256 === fingerprint) return {entry: e.seq, title: e.payload.title, kept: e.created, which: 'original', fingerprint};
    if (f.copy_sha256 === fingerprint) return {entry: e.seq, title: e.payload.title, kept: e.created, which: 'copy', fingerprint};
  }
  return null;
}

/**
 * Checks one record file. `options.keys`: the public keys you trust ([{kid, x}] from /api/signing-key).
 * Without them the keys inside the file are used and the result can only be "self-consistent".
 * `options.earlier`: an older copy of the same record (the whole file); this one must still contain it.
 * `options.expect`, `options.expect_side`: only the {count, head} of the older copy's chains.
 * Returns {verdict: 'verified' | 'incomplete' | 'failed', checks: [{name, result: 'pass' | 'fail' | 'warn', detail}]}.
 */
export async function verifyRecordFile(record, options = {}) {
  const checks = [];
  const add = (name, result, detail) => { checks.push({name, result, detail}); };
  try { return await checkRecord(record, options, checks, add); }
  catch { add('File', 'fail', 'Part of this file is missing or damaged, so it cannot be checked.'); return {verdict: 'failed', checks}; }
}
async function checkRecord(record, options, checks, add) {
  const done = () => ({verdict: checks.some(c => c.result === 'fail') ? 'failed' : checks.some(c => c.result === 'warn') ? 'incomplete' : 'verified', checks});
  const sideOnly = record?.format === 'contractlock-side-v1' && Array.isArray(record.side?.entries);
  if (!sideOnly && (!record || !['contractlock-record-v1', 'contractlock-record-v2'].includes(record.format) || !record.decision)) { add('File', 'fail', 'This is not a ContractLock record file (contractlock-record-v1 or contractlock-record-v2), or it is newer than this checker.'); return done(); }
  // A file that calls itself "only what was kept" is checked as that alone, so it may hold nothing else.
  if (sideOnly && ['decision', 'entries', 'anchors', 'checkpoint', 'cosigns', 'timestamps'].some(k => record[k] !== undefined)) { add('File', 'fail', 'This file says it holds only what was kept, but there is an agreement in it.'); return done(); }
  if (record.side != null && !Array.isArray(record.side.entries)) add('Kept, asked and answered', 'fail', 'This part of the file is damaged.');
  const earlier = options.earlier;
  if (earlier !== undefined && !earlier?.decision && !Array.isArray(earlier?.side?.entries)) add('Compared with your earlier copy', 'fail', 'The earlier copy is not a ContractLock record file.');
  const endOf = (part, project_id) => part.checkpoint ?? {count: part.entries?.length ?? 0, head: part.entries?.at(-1)?.hash, project_id};
  const expect = options.expect ?? (earlier?.decision ? endOf(earlier, earlier.project_id) : undefined);
  const expectSide = options.expect_side ?? (earlier?.side?.entries?.length ? {...endOf(earlier.side), project_id: earlier.side.project_id} : undefined);
  const trusted = Array.isArray(options.keys) && options.keys.length > 0;
  const ring = await keyring(trusted ? options.keys : record.keys);
  if (!trusted) add('Public key', 'warn', 'The key came from the file itself. Compare it with /api/signing-key on the ContractLock site, or with a copy you saved earlier.');
  else add('Public key', 'pass', `Checked with ${ring.size === 1 ? 'the key' : 'the ' + ring.size + ' keys'} you supplied.`);
  const seal = (name, state, good, on) => {
    if (state === 'unsigned' && mustBeSealed(on)) add(name, 'fail', 'Not sealed, although ContractLock saves nothing without a seal since 1 January 2027.');
    else if (state === 'valid') add(name, 'pass', good);
    else if (state === 'invalid') add(name, 'fail', 'The seal does not match: this part was changed after it was sealed.');
    else if (state === 'unsupported') add(name, 'warn', 'This browser cannot check Ed25519 signatures. Use a current browser or run the checker with Node.');
    else if (state === 'unknown_key') add(name, trusted ? 'fail' : 'warn', 'The seal was made with a key that is not among the keys supplied.');
    else add(name, 'warn', 'Not sealed, so a change could not be detected.');
    return state === 'valid';
  };
  const side = Array.isArray(record.side?.entries) ? record.side : null;
  if (side && side.project_id !== record.project_id) add('Kept, asked and answered', 'fail', 'This part belongs to another agreement.');
  const sideContains = name => add(name, (expectSide.project_id ?? side?.project_id) === side?.project_id && side?.entries.some(e => e.seq === expectSide.count && e.hash === expectSide.head) ? 'pass' : 'fail', `The earlier copy had ${expectSide.count}.`);
  if (sideOnly) {
    add('Agreement', 'pass', 'This copy holds only what was kept, asked and answered. It does not say whether anything was agreed.');
    await checkSide(side, ring, seal, add, false);
    // Honest while a newer version waits for its answer, but then nothing was compared either.
    if (expect && (expect.project_id ?? record.project_id) !== record.project_id) add('Compared with your earlier copy', 'fail', 'The earlier copy belongs to another agreement.');
    else if (expect) add('Agreement, compared with your earlier copy', 'warn', 'The earlier copy holds a decision. This copy does not show it, so that part could not be compared.');
    if (expectSide) sideContains('Compared with your earlier copy');
    return done();
  }

  const p = record.project_id, d = record.decision, f = d.facts;
  const anchor = await sha256(['scopeflow-baseline-v1', p, d.version, JSON.stringify(d.content), d.signer ?? '', d.decided ?? ''].join('|'));
  add('Agreed text', anchor === d.anchor ? 'pass' : 'fail', anchor === d.anchor ? `Fingerprint ${anchor}` : 'The text, name or date in this file does not produce the stated fingerprint.');
  const answer = f.status === 'approved' ? 'approved' : f.status === 'changes_requested' ? 'changes requested' : String(f.status);
  let decisionSealed = false;
  const v2 = await checkSignature(ring, `scopeflow-anchor-v2:${anchor}:${await sha256('scopeflow-decision-v2|' + factsJson(f))}`, d.signature);
  if (v2 === 'invalid' && await checkSignature(ring, 'scopeflow-anchor-v1:' + anchor, d.signature) === 'valid') {
    decisionSealed = true;
    add('Decision seal', 'pass', `The text, the name "${d.signer}" and the date ${d.decided} are sealed (older seal).`);
    add('Answer', 'warn', `The older seal does not cover the answer (${answer}), the comment or how it was given.`);
  } else decisionSealed = seal('Decision seal', v2, `"${d.signer}" ${answer} version ${d.version} on ${d.decided}; the answer, the comment and how it was given are sealed.`, d.decided);
  // The decision's own seal covers the identity check too.
  const own = f.identity && await checkSignature(ring, `scopeflow-evidence-v1:${anchor}:${await sha256(identityJson(f.identity))}`, d.identity_signature);
  if (f.identity) seal('Identity check', own === 'unsigned' && v2 === 'valid' ? 'valid' : own, `A one-time code sent to ${f.identity.email ?? f.identity.phone} was entered.`);

  // The ledger: every change and payment since, in order.
  const anchors = {...(record.anchors ?? {}), [d.version]: anchor};
  const entries = record.entries ?? [];
  let prev = GENESIS, broken = '';
  const states = [];
  for (const [n, e] of entries.entries()) {
    const at = `Entry ${n + 1}`;
    if (e.seq !== n + 1 || e.prev_hash !== prev) { broken = `${at} does not follow the one before it.`; break; }
    if (e.payload !== null && await sha256(JSON.stringify(e.payload)) !== e.payload_hash) { broken = `${at}: its contents do not match its fingerprint.`; break; }
    if (!anchors[e.baseline_version]) { broken = `${at} belongs to version ${e.baseline_version}, which is not in this file.`; break; }
    const hash = await sha256(['scopeflow-entry-v1', e.prev_hash, e.seq, e.kind, e.baseline_version, anchors[e.baseline_version], e.actor, e.created, e.payload_hash].join('|'));
    if (hash !== e.hash) { broken = `${at}: its fingerprint does not match.`; break; }
    states.push(await checkSignature(ring, 'scopeflow-entry-v1:' + e.hash, e.signature));
    prev = e.hash;
  }
  if (broken) add('Changes and payments', 'fail', broken);
  else if (entries.length) {
    const worst = ['invalid', 'unknown_key', 'unsupported', 'unsigned'].find(s => states.includes(s)) ?? 'valid';
    // Sealing never stops once it has started: an unsealed entry after a sealed one was not written by ContractLock.
    const late = states.findIndex((s, i) => s === 'unsigned' && (states.slice(0, i).includes('valid') || (decisionSealed && entries[i].baseline_version >= d.version) || mustBeSealed(entries[i].created)));
    if (late >= 0) add('Changes and payments', 'fail', `Entry ${late + 1} has no seal although it must have one.`);
    else seal('Changes and payments', worst, `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'} in an unbroken chain, each one sealed.`);
    // The same for the decision: it cannot be the one part without a seal once entries before it have theirs.
    if (v2 === 'unsigned' && entries.some((e, i) => states[i] === 'valid' && e.baseline_version < d.version)) add('Decision seal', 'fail', 'Not sealed, although earlier entries are.');
    leftOut(entries.filter(e => e.payload === null && e.kind !== 'goodwill'), add);
    const hidden = entries.filter(e => e.payload === null && e.kind === 'goodwill').length;
    if (hidden) add('Private notes', 'pass', `${hidden} private ${hidden === 1 ? 'note' : 'notes'} by the creator ${hidden === 1 ? 'is' : 'are'} in the chain by fingerprint only.`);
  }
  if (record.checkpoint) {
    const c = record.checkpoint;
    if (broken) add('Length of the record', 'fail', 'The chain is broken, so its final fingerprint cannot be checked.');
    else if (c.project_id !== p || c.count !== entries.length || c.head !== prev) add('Length of the record', 'fail', `The sealed count says ${c.count} entries, but this file has ${entries.length}.`);
    else if (record.format === 'contractlock-record-v2') {
      // REC-12: this end covers countersignatures, timestamps and what was kept as well, so none of them can be taken out either.
      const cosigns = record.cosigns ?? [], stamps = record.timestamps ?? [], row = t => [t.subject, t.digest, t.tsa, t.gen_time, t.token];
      const parts = await sha256(JSON.stringify([cosigns.map(x => [x.cosigner_id, x.role, x.signer, x.signed, x.signature]), stamps.map(row), record.side ? [side?.entries.length, side?.entries.at(-1)?.hash ?? GENESIS, (side?.timestamps ?? []).map(row)] : null]));
      if (c.version !== d.version) add('Length of the record', 'fail', `The sealed end is of version ${c.version}, but this file holds version ${d.version}.`);
      else if (c.cosigns !== cosigns.length || c.timestamps !== stamps.length) add('Length of the record', 'fail', `The sealed end says ${c.cosigns} countersignatures and ${c.timestamps} timestamps, but this file has ${cosigns.length} and ${stamps.length}.`);
      else if (c.parts !== parts) add('Length of the record', 'fail', 'The countersignatures, the timestamps or what was kept are not what was sealed.');
      else seal('Length of the record', await checkSignature(ring, `contractlock-head-v2:${p}:${c.version}:${c.count}:${c.head}:${c.cosigns}:${c.timestamps}:${c.parts}:${c.at}`, c.signature), `Sealed on ${c.at} with ${c.count} ${c.count === 1 ? 'entry' : 'entries'}, ${c.cosigns} ${c.cosigns === 1 ? 'countersignature' : 'countersignatures'} and ${c.timestamps} ${c.timestamps === 1 ? 'timestamp' : 'timestamps'}, so none can be dropped from this copy.`, '2027-01-01T00:00:00.000Z');
    } else seal('Length of the record', await checkSignature(ring, `scopeflow-head-v1:${p}:${c.count}:${c.head}:${c.at}`, c.signature), `Sealed at ${c.count} ${c.count === 1 ? 'entry' : 'entries'} on ${c.at}, so none can be dropped from this copy. This older kind of file does not count countersignatures and timestamps: compare an earlier copy to see whether one is missing.`);
  } else if (record.format === 'contractlock-record-v2') add('Length of the record', 'fail', 'The sealed end is missing. Every file of this kind has one, so something was taken out.');
  else if (mustBeSealed(d.decided) || mustBeSealed(record.generated)) add('Length of the record', 'fail', 'The sealed end is missing, although every record created since 1 January 2027 must have one.');
  else if (f.status === 'approved') add('Length of the record', 'warn', 'No sealed count: entries could be missing from the end.');
  if (earlier?.format === 'contractlock-record-v2' && record.format !== 'contractlock-record-v2') add('Format', 'fail', 'Your earlier copy used contractlock-record-v2, and this copy was downgraded to an older format.');
  if (expect) {
    const {count, head, project_id} = expect, same = (project_id ?? p) === p;
    add('Compared with your earlier copy', same && (count === 0 || entries.some(e => e.seq === count && e.hash === head)) ? 'pass' : 'fail', same ? `The earlier copy had ${count} ${count === 1 ? 'entry' : 'entries'}.` : 'The earlier copy belongs to another agreement.');
  }
  if (earlier?.decision && earlier.decision.version > d.version) add('Version', 'warn', `Your earlier copy is of version ${earlier.decision.version}; this one is of version ${d.version}.`);
  if (earlier?.decision && earlier.decision.version === d.version) {
    if (earlier.decision.anchor !== anchor || earlier.decision.facts?.status !== f.status) add('Decision', 'fail', 'Your earlier copy holds another decision on the same version.');
    // In an older file (v1) countersignatures are not in the sealed count, so only an earlier copy shows that one was taken out.
    for (const c of earlier.cosigns ?? []) if (!(record.cosigns ?? []).some(x => x.cosigner_id === c.cosigner_id && x.signature === c.signature)) add(`Countersignature (${c.role})`, 'fail', 'It is in your earlier copy and missing here.');
    const hasStamp = (list, t) => (list ?? []).some(x => x.subject === t.subject && x.digest === t.digest && x.token === t.token);
    for (const t of earlier.timestamps ?? []) if (!hasStamp(record.timestamps, t)) add('Timestamps', 'fail', `A timestamp (${t.subject}) from your earlier copy is missing here.`);
  }
  if (earlier?.side?.timestamps?.length) {
    const hasStamp = (list, t) => (list ?? []).some(x => x.subject === t.subject && x.digest === t.digest && x.token === t.token);
    for (const t of earlier.side.timestamps) if (!hasStamp(side?.timestamps, t)) add('Side timestamps', 'fail', `A side timestamp (${t.subject}) from your earlier copy is missing here.`);
  }

  const digests = new Map([['decision', new Set([anchor, await sha256(`scopeflow-anchor-v2:${anchor}:${await sha256('scopeflow-decision-v2|' + factsJson(f))}`)])]]);
  for (const c of record.cosigns ?? []) {
    const message = `scopeflow-cosign-v1:${anchor}:${await sha256(JSON.stringify({cosigner_id: c.cosigner_id, role: c.role, signer: c.signer, signed: c.signed}))}`;
    digests.set('cosign:' + c.cosigner_id, new Set([await sha256(message)]));
    seal(`Countersignature (${c.role})`, await checkSignature(ring, message, c.signature), `"${c.signer}" countersigned on ${c.signed}.`, c.signed);
  }
  for (const t of record.timestamps ?? []) {
    await checkStamp(t, digests.get(t.subject)?.has(t.digest) || entries.some(e => 'ledger:' + e.seq === t.subject && e.hash === t.digest && e.baseline_version <= d.version), add);
  }
  if (side) await checkSide(side, ring, seal, add, record.format === 'contractlock-record-v2');
  if (expectSide) sideContains('What was kept, compared with your earlier copy');
  return done();
}

// ---- Command line -----------------------------------------------------------------------------------
async function main(args) {
  const {readFile} = await import('node:fs/promises');
  const option = name => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : null; };
  const keysFile = option('--keys'), older = option('--earlier-copy'), photo = option('--file'), file = args[0];
  if (!file) { console.log('Usage: node contractlock-verify.mjs <record.json> [--keys signing-keys.json] [--earlier-copy older-record.json] [--file photo.jpg]'); return 2; }
  const read = async path => JSON.parse(await readFile(path, 'utf8'));
  const keys = keysFile ? await read(keysFile) : null, before = older ? await read(older) : null;
  const record = await read(file);
  const {verdict, checks} = await verifyRecordFile(record, {keys: keys ? keys.keys ?? [].concat(keys) : undefined, ...(older ? {earlier: before} : {})});
  for (const c of checks) console.log(`${{pass: 'OK  ', fail: 'FAIL', warn: 'NOTE'}[c.result]}  ${c.name}: ${c.detail}`);
  console.log(`\n${{verified: 'VERIFIED: every part of this record holds.', incomplete: 'NOT FULLY VERIFIED: nothing is broken, but see the notes above.', failed: 'FAILED: do not rely on this record.'}[verdict]}`);
  if (photo) {
    const found = await findKeptFile(record, await readFile(photo));
    console.log(found ? `\nON THE RECORD: this file is the ${found.which === 'original' ? 'original' : 'stored copy'} of "${found.title}" (entry ${found.entry}, kept ${found.kept}).` : '\nNOT ON THE RECORD: no kept entry has this fingerprint.');
    if (!found) return 1;
  }
  return verdict === 'verified' ? 0 : verdict === 'incomplete' ? 2 : 1;
}
// Run as a program, whatever the file is called: a second download is saved as "contractlock-verify (1).mjs", and a
// checker that quietly did nothing would look like a record that passed.
const lastPart = p => String(p).split(/[\\/]/).pop();
const isProgram = () => typeof process !== 'undefined' && !!process.versions?.node && !!process.argv?.[1]
  && (import.meta.main ?? (/contractlock-verify/.test(process.argv[1]) || decodeURIComponent(lastPart(import.meta.url)) === lastPart(process.argv[1])));
if (isProgram()) main(process.argv.slice(2)).then(code => { process.exitCode = code; }, e => { console.error(e.message); process.exitCode = 2; });
