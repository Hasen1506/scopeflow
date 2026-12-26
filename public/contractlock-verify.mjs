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
  const [kid, value] = String(signature).split('.');
  if (!value) return 'invalid';
  const jwk = ring.get(kid);
  if (!jwk) return 'unknown_key';
  let key;
  try { key = await crypto.subtle.importKey('jwk', {kty: 'OKP', crv: 'Ed25519', x: jwk.x}, {name: 'Ed25519'}, false, ['verify']); } catch { return 'unsupported'; }
  try { return await crypto.subtle.verify({name: 'Ed25519'}, key, fromBase64Url(value), encode(message)) ? 'valid' : 'invalid'; } catch { return 'invalid'; }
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
async function checkSide(side, ring, seal, add) {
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
    const late = states.findIndex((s, i) => s === 'unsigned' && states.slice(0, i).includes('valid'));
    if (late >= 0) add('Kept, asked and answered', 'fail', `Entry ${late + 1} has no seal although earlier ones do.`);
    else seal('Kept, asked and answered', ['invalid', 'unknown_key', 'unsupported', 'unsigned'].find(s => states.includes(s)) ?? 'valid', `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'} in an unbroken chain, each one sealed.`);
    const hidden = entries.filter(e => e.payload === null && e.kind === 'kept').length;
    if (hidden) add('Private entries', 'pass', `${hidden} private ${hidden === 1 ? 'entry is' : 'entries are'} in the chain by fingerprint only.`);
  }
  const c = side.checkpoint;
  if (!c) add('Length of what was kept', 'warn', 'No sealed count: entries could be missing from the end.');
  else if (c.count !== entries.length || (!broken && c.head !== prev)) add('Length of what was kept', 'fail', `The sealed count says ${c.count} entries, but this file has ${entries.length}.`);
  else seal('Length of what was kept', await checkSignature(ring, `contractlock-side-head-v1:${p}:${c.count}:${c.head}:${c.at}`, c.signature), `Sealed at ${c.count} ${c.count === 1 ? 'entry' : 'entries'} on ${c.at}.`);
  for (const t of side.timestamps ?? []) {
    const covers = entries.some(e => 'side:' + e.seq === t.subject && e.hash === t.digest);
    add(`Timestamp by ${t.tsa}`, covers ? 'pass' : 'fail', covers ? `${t.gen_time}: ${t.subject.replace('side:', 'entry ')} already existed. To check the authority's own signature: openssl ts -verify -digest ${t.digest} -in token.tst -token_in -CAfile <authority CA>.` : 'This timestamp is for something else.');
  }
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
 * `options.expect`: {count, head} from an older copy; the record must still contain it.
 * Returns {verdict: 'verified' | 'incomplete' | 'failed', checks: [{name, result: 'pass' | 'fail' | 'warn', detail}]}.
 */
export async function verifyRecordFile(record, options = {}) {
  const checks = [];
  const add = (name, result, detail) => { checks.push({name, result, detail}); };
  const done = () => ({verdict: checks.some(c => c.result === 'fail') ? 'failed' : checks.some(c => c.result === 'warn') ? 'incomplete' : 'verified', checks});
  const sideOnly = record?.format === 'contractlock-side-v1' && Array.isArray(record.side?.entries);
  if (!sideOnly && (!record || record.format !== 'contractlock-record-v1' || !record.decision)) { add('File', 'fail', 'This is not a ContractLock record file (contractlock-record-v1).'); return done(); }
  const trusted = Array.isArray(options.keys) && options.keys.length > 0;
  const ring = await keyring(trusted ? options.keys : record.keys);
  if (!trusted) add('Public key', 'warn', 'The key came from the file itself. Compare it with /api/signing-key on the ContractLock site, or with a copy you saved earlier.');
  else add('Public key', 'pass', `Checked with ${ring.size === 1 ? 'the key' : 'the ' + ring.size + ' keys'} you supplied.`);
  const seal = (name, state, good) => {
    if (state === 'valid') add(name, 'pass', good);
    else if (state === 'invalid') add(name, 'fail', 'The seal does not match: this part was changed after it was sealed.');
    else if (state === 'unsupported') add(name, 'warn', 'This browser cannot check Ed25519 signatures. Use a current browser or run the checker with Node.');
    else if (state === 'unknown_key') add(name, trusted ? 'fail' : 'warn', 'The seal was made with a key that is not among the keys supplied.');
    else add(name, 'warn', 'Not sealed, so a change could not be detected.');
    return state === 'valid';
  };
  const side = Array.isArray(record.side?.entries) ? record.side : null;
  if (side && side.project_id !== record.project_id) add('Kept, asked and answered', 'fail', 'This part belongs to another agreement.');
  if (sideOnly) {
    add('Agreement', 'pass', 'Nothing had been agreed yet when this copy was made: it holds only what was kept, asked and answered.');
    await checkSide(side, ring, seal, add);
    if (options.expect_side) add('Compared with your earlier copy', side.entries.some(e => e.seq === options.expect_side.count && e.hash === options.expect_side.head) ? 'pass' : 'fail', `The earlier copy had ${options.expect_side.count}.`);
    return done();
  }

  const p = record.project_id, d = record.decision, f = d.facts;
  const anchor = await sha256(['scopeflow-baseline-v1', p, d.version, JSON.stringify(d.content), d.signer ?? '', d.decided ?? ''].join('|'));
  add('Agreed text', anchor === d.anchor ? 'pass' : 'fail', anchor === d.anchor ? `Fingerprint ${anchor}` : 'The text, name or date in this file does not produce the stated fingerprint.');
  const answer = f.status === 'approved' ? 'approved' : f.status === 'changes_requested' ? 'changes requested' : String(f.status);
  const v2 = await checkSignature(ring, `scopeflow-anchor-v2:${anchor}:${await sha256('scopeflow-decision-v2|' + factsJson(f))}`, d.signature);
  if (v2 === 'invalid' && await checkSignature(ring, 'scopeflow-anchor-v1:' + anchor, d.signature) === 'valid') {
    add('Decision seal', 'pass', `The text, the name "${d.signer}" and the date ${d.decided} are sealed (older seal).`);
    add('Answer', 'warn', `The older seal does not cover the answer (${answer}), the comment or how it was given.`);
  } else seal('Decision seal', v2, `"${d.signer}" ${answer} version ${d.version} on ${d.decided}; the answer, the comment and how it was given are sealed.`);
  if (f.identity) seal('Identity check', await checkSignature(ring, `scopeflow-evidence-v1:${anchor}:${await sha256(identityJson(f.identity))}`, d.identity_signature), `A one-time code sent to ${f.identity.email ?? f.identity.phone} was entered.`);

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
    const late = states.findIndex((s, i) => s === 'unsigned' && (states.slice(0, i).includes('valid') || v2 === 'valid'));
    if (late >= 0) add('Changes and payments', 'fail', `Entry ${late + 1} has no seal although earlier ones do.`);
    else seal('Changes and payments', worst, `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'} in an unbroken chain, each one sealed.`);
    const hidden = entries.filter(e => e.payload === null).length;
    if (hidden) add('Private notes', 'pass', `${hidden} private ${hidden === 1 ? 'note' : 'notes'} by the creator ${hidden === 1 ? 'is' : 'are'} in the chain by fingerprint only.`);
  }
  if (record.checkpoint) {
    const c = record.checkpoint;
    if (c.project_id !== p || c.count !== entries.length || c.head !== (broken ? c.head : prev)) add('Length of the record', 'fail', `The sealed count says ${c.count} entries, but this file has ${entries.length}.`);
    else seal('Length of the record', await checkSignature(ring, `scopeflow-head-v1:${p}:${c.count}:${c.head}:${c.at}`, c.signature), `Sealed at ${c.count} ${c.count === 1 ? 'entry' : 'entries'} on ${c.at}, so none can be dropped from this copy.`);
  } else if (f.status === 'approved') add('Length of the record', 'warn', 'No sealed count: entries could be missing from the end.');
  if (options.expect) {
    const {count, head} = options.expect;
    add('Compared with your earlier copy', count === 0 || entries.some(e => e.seq === count && e.hash === head) ? 'pass' : 'fail', `The earlier copy had ${count} ${count === 1 ? 'entry' : 'entries'}.`);
  }

  const digests = new Map([['decision', new Set([anchor, await sha256(`scopeflow-anchor-v2:${anchor}:${await sha256('scopeflow-decision-v2|' + factsJson(f))}`)])]]);
  for (const c of record.cosigns ?? []) {
    const message = `scopeflow-cosign-v1:${anchor}:${await sha256(JSON.stringify({cosigner_id: c.cosigner_id, role: c.role, signer: c.signer, signed: c.signed}))}`;
    digests.set('cosign:' + c.cosigner_id, new Set([await sha256(message)]));
    seal(`Countersignature (${c.role})`, await checkSignature(ring, message, c.signature), `"${c.signer}" countersigned on ${c.signed}.`);
  }
  for (const t of record.timestamps ?? []) {
    const covers = digests.get(t.subject)?.has(t.digest) || (String(t.subject).startsWith('ledger:') && entries.some(e => e.hash === t.digest));
    add(`Timestamp by ${t.tsa}`, covers ? 'pass' : 'fail', covers ? `Covers this record. To check the authority's own signature: openssl ts -verify -digest ${t.digest} -in token.tst -token_in -CAfile <authority CA>.` : 'This timestamp is for something else.');
  }
  if (side) await checkSide(side, ring, seal, add);
  if (options.expect_side) add('What was kept, compared with your earlier copy', side?.entries.some(e => e.seq === options.expect_side.count && e.hash === options.expect_side.head) ? 'pass' : 'fail', `The earlier copy had ${options.expect_side.count}.`);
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
  const {verdict, checks} = await verifyRecordFile(record, {keys: keys ? keys.keys ?? [].concat(keys) : undefined, expect: before?.checkpoint, expect_side: before?.side?.checkpoint});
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
