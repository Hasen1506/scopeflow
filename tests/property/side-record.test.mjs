// The side record (lib/side-record.ts): a second chain for what is kept, asked and answered. Pure.
import '../support/fc-setup.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fc, freezeClock, tick} from '../support/property.mjs';
freezeClock();
process.env.SCOPEFLOW_SIGNING_SECRET ??= 'scopeflow-property-tests-signing-secret-0123456789';
const K = await import('../../lib/side-record.ts');
const {sha256, GENESIS} = await import('../../lib/ledger.ts');
const S = await import('../../lib/signing.ts');
const {verifyRecordFile, findKeptFile} = await import('../../public/contractlock-verify.mjs');
const P = 'p_side';

async function add(entries, kind, payload, actor) {
  const parsed = K.sideSchemas[kind].parse(payload), problem = K.checkSide(kind, parsed, actor, entries);
  if (problem) throw new Error(problem);
  const base = {seq: entries.length + 1, kind, actor, created: tick(entries.length * 60), payload: parsed, payload_hash: await sha256(JSON.stringify(parsed)), prev_hash: entries.at(-1)?.hash ?? GENESIS};
  const hash = await K.sideHash({...base, project_id: P});
  entries.push({...base, hash, signature: S.signRecord(K.sideMessage(hash))});
  return entries.at(-1);
}
const seal = (entries) => { const at = tick(9999), head = entries.at(-1).hash; return {format: 'contractlock-side-v1', project_id: P, side: {format: 'contractlock-side-v1', project_id: P, entries, checkpoint: {count: entries.length, head, at, signature: S.signRecord(K.sideHeadMessage(P, entries.length, head, at))}, timestamps: []}, keys: S.publishedKeys()}; };
const keys = () => S.publishedKeys();
const photo = async (text) => ({id: 'a'.repeat(32), name: 'wall.jpg', mime: 'image/jpeg', size: 10, sha256: await sha256(text), copy_sha256: await sha256(text + '-small')});
const note = {title: 'What the landlord said', what: 'message', note: 'The deposit comes back in 7 days.', said_by: 'Landlord'};

test('a point goes back and forth, and only the other side can agree to it', async () => {
  const e = [];
  await add(e, 'point', {topic: 'Guests', text: '240 guests now, not 200', wants_price: true}, 'owner');
  assert.equal(K.pointsOf(e)[0].turn, 'client');
  await assert.rejects(add(e, 'point_reply', {ref_seq: 1, to_seq: 1, reply: 'agree'}, 'owner'), /your own words/);
  await add(e, 'point_reply', {ref_seq: 1, to_seq: 1, reply: 'offer', text: 'Yes, for 1,400 more', amount: 1400, name: 'Ravi'}, 'client');
  // Words that were overtaken cannot be agreed to.
  await assert.rejects(add(e, 'point_reply', {ref_seq: 1, to_seq: 1, reply: 'agree'}, 'owner'), /something new in the meantime/);
  await add(e, 'point_reply', {ref_seq: 1, to_seq: 2, reply: 'offer', text: '1,000 is what we have', amount: 1000}, 'owner');
  assert.equal(K.middle(K.pointsOf(e)[0], 'INR'), 1200);
  await add(e, 'point_reply', {ref_seq: 1, to_seq: 3, reply: 'agree', name: 'Ravi'}, 'client');
  const p = K.pointsOf(e)[0];
  assert.deepEqual([p.state, p.turn, p.outcome.text, p.outcome.amount], ['settled', null, '1,000 is what we have', 1000]);
  await assert.rejects(add(e, 'point_reply', {ref_seq: 1, to_seq: 4, reply: 'no'}, 'owner'), /already settled/);
});

test('a no can be followed by another offer, but nobody can agree to a no', async () => {
  const e = [];
  await add(e, 'point', {topic: 'Price', text: 'Can it be 30,000?', amount: 30000, amount_is: 'total'}, 'client');
  await add(e, 'point_reply', {ref_seq: 1, to_seq: 1, reply: 'no'}, 'owner');
  await assert.rejects(add(e, 'point_reply', {ref_seq: 1, to_seq: 2, reply: 'agree'}, 'client'), /nothing to agree to/);
  await add(e, 'point_reply', {ref_seq: 1, to_seq: 2, reply: 'offer', text: '32,000?', amount: 32000}, 'client');
  assert.equal(K.pointsOf(e)[0].state, 'open'); assert.equal(K.pointsOf(e)[0].turn, 'owner');
});

test('an answer the asker offered settles the point at once; anything else stays a suggestion', async () => {
  const ask = {topic: 'Guests', text: '240 guests now', options: ['Smaller menu', 'Second sitting']}, e = [];
  await add(e, 'point', ask, 'owner');
  await add(e, 'point_reply', {ref_seq: 1, to_seq: 1, reply: 'offer', text: 'Smaller menu', name: 'Ravi'}, 'client');
  assert.deepEqual([K.pointsOf(e)[0].state, K.pointsOf(e)[0].outcome.text], ['settled', 'Smaller menu']);
  for (const other of [{text: 'smaller menu please'}, {text: 'Smaller menu', amount: 500}]) {
    const f = []; await add(f, 'point', ask, 'owner'); await add(f, 'point_reply', {ref_seq: 1, to_seq: 1, reply: 'offer', ...other}, 'client');
    assert.equal(K.pointsOf(f)[0].state, 'open', JSON.stringify(other));
  }
  // Once new words were said, the first options are no longer what is on the table.
  const g = []; await add(g, 'point', ask, 'owner'); await add(g, 'point_reply', {ref_seq: 1, to_seq: 1, reply: 'no'}, 'client');
  await add(g, 'point_reply', {ref_seq: 1, to_seq: 2, reply: 'offer', text: 'Then 220?'}, 'owner'); await add(g, 'point_reply', {ref_seq: 1, to_seq: 3, reply: 'offer', text: 'Smaller menu'}, 'client');
  assert.equal(K.pointsOf(g)[0].state, 'open');
});

test('kept, seen, disputed and agreed are told apart', async () => {
  const e = [];
  await add(e, 'kept', {title: 'Wall by the window', what: 'photo', files: [await photo('one')]}, 'owner');
  const s = opened => K.keptItems(e, opened)[0].strength;
  assert.equal(s(null), 'kept');
  assert.equal(s(e[0].created), 'kept', 'opened before or as it was kept is not seen');
  assert.equal(s(tick(3600)), 'seen');
  await assert.rejects(add(e, 'kept_answer', {ref_seq: 1, answer: 'right', signer: 'Me Myself'}, 'owner'), /Only the other side/);
  await add(e, 'kept_answer', {ref_seq: 1, answer: 'wrong', note: 'That crack was there before', signer: 'Asha Rao'}, 'client');
  assert.equal(s(null), 'disputed');
  await add(e, 'kept_answer', {ref_seq: 1, answer: 'right', signer: 'Asha Rao'}, 'client');
  assert.equal(s(null), 'agreed');
});

test('a private entry cannot be answered until it is shown, and its fingerprint holds without it', async () => {
  const e = [];
  await add(e, 'kept', {...note, visible: false, salt: 'x'}, 'owner');
  await assert.rejects(add(e, 'kept_answer', {ref_seq: 1, answer: 'right', signer: 'Asha Rao'}, 'client'), /not found/);
  const theirs = e.map(x => ({...x, payload: null}));
  assert.equal((await K.verifySideChain(P, theirs)).intact, true);
  assert.equal(K.hiddenCount(theirs), 1); assert.equal(K.keptItems(theirs).length, 0);
  await add(e, 'shown', {ref_seq: 1}, 'owner');
  await add(e, 'kept_answer', {ref_seq: 1, answer: 'right', signer: 'Asha Rao'}, 'client');
  assert.equal(K.keptItems(e)[0].strength, 'agreed');
});

test('a removed copy keeps its fingerprints; nothing is removed twice', async () => {
  const e = [], f = await photo('one');
  await add(e, 'kept', {title: 'Kitchen', what: 'photo', files: [f]}, 'owner');
  await add(e, 'file_removed', {ref_seq: 1, file_id: f.id, copy_sha256: f.copy_sha256}, 'owner');
  assert.deepEqual(K.keptItems(e)[0].removed, [f.id]); assert.equal(K.keptItems(e)[0].files[0].sha256, f.sha256);
  await assert.rejects(add(e, 'file_removed', {ref_seq: 1, file_id: f.id, copy_sha256: f.copy_sha256}, 'owner'), /already removed/);
});

test('an empty photo entry, an unexplained "wrong" and an offer without words are refused', () => {
  assert.equal(K.keptSchema.safeParse({title: 'Nothing', what: 'photo'}).success, false);
  assert.equal(K.keptAnswerSchema.safeParse({ref_seq: 1, answer: 'wrong', signer: 'Asha Rao'}).success, false);
  assert.equal(K.pointReplySchema.safeParse({ref_seq: 1, to_seq: 1, reply: 'offer'}).success, false);
});

test('the checker outside the app accepts a true copy and finds a photo by its original', async () => {
  const e = [];
  await add(e, 'kept', {title: 'Day one', what: 'photo', files: [await photo('one')]}, 'owner');
  await add(e, 'kept_answer', {ref_seq: 1, answer: 'right', signer: 'Asha Rao'}, 'client');
  const file = JSON.parse(JSON.stringify(seal(e))), out = await verifyRecordFile(file, {keys: keys()});
  assert.equal(out.verdict, 'verified', JSON.stringify(out.checks));
  assert.equal((await findKeptFile(file, new TextEncoder().encode('one'))).which, 'original');
  assert.equal((await findKeptFile(file, new TextEncoder().encode('one-small'))).which, 'copy');
  assert.equal(await findKeptFile(file, new TextEncoder().encode('two')), null);
  file.side.entries.pop();
  assert.equal((await verifyRecordFile(file, {keys: keys()})).verdict, 'failed');
});

test('any change to any field of any entry is caught, here and outside', async () => {
  const e = [];
  await add(e, 'kept', {...note}, 'owner');
  await add(e, 'point', {topic: 'Deposit', text: 'When does it come back?'}, 'owner');
  await add(e, 'point_reply', {ref_seq: 2, to_seq: 2, reply: 'offer', text: 'In 7 days', name: 'Asha Rao'}, 'client');
  await fc.assert(fc.asyncProperty(fc.nat({max: 2}), fc.constantFrom('kind', 'actor', 'created', 'payload', 'hash', 'prev_hash', 'seq', 'drop', 'swap'), async (i, what) => {
    const file = JSON.parse(JSON.stringify(seal(e))), x = file.side.entries;
    if (what === 'drop') x.splice(i, 1);
    else if (what === 'swap') [x[i], x[(i + 1) % 3]] = [x[(i + 1) % 3], x[i]];
    else if (what === 'payload') x[i].payload = {...x[i].payload, extra: 1};
    else if (what === 'actor') x[i].actor = x[i].actor === 'owner' ? 'client' : 'owner';
    else if (what === 'kind') x[i].kind = 'shown';
    else if (what === 'seq') x[i].seq += 1;
    else x[i][what] = what === 'created' ? tick(77777) : 'f'.repeat(64);
    assert.equal((await verifyRecordFile(file, {keys: keys()})).verdict, 'failed', what + i);
    if (what !== 'drop' || i !== 2) assert.equal((await K.verifySideChain(P, x)).intact, false, what + i);
  }), {numRuns: 60});
  // Another project's chain cannot be passed off as this one's.
  assert.equal((await K.verifySideChain('p_other', e)).intact, false);
});

test('the same thing photographed again points at the earlier photo, and only at one that is there', async () => {
  const e = [], first = await photo('first day'), last = {...await photo('last day'), id: 'c'.repeat(32)};
  await add(e, 'kept', {title: 'Hall wall', what: 'photo', files: [first]}, 'owner');
  await add(e, 'kept', note, 'owner');
  const again = again_of => ({title: 'Hall wall, again', what: 'photo', files: [last], again_of});
  await assert.rejects(add(e, 'kept', again(2), 'owner'), /earlier photo/, 'a note is not a photo');
  await assert.rejects(add(e, 'kept', again(9), 'owner'), /earlier photo/);
  await add(e, 'kept', again(1), 'owner');
  const items = K.keptItems(e);
  assert.equal(K.earlierOf(items[2], items).seq, 1); assert.equal(K.earlierOf(items[0], items), null);
  assert.equal(K.earlierOf(items[2], items.slice(1)), null, 'a reader who may not see the first one sees no pair');
  assert.equal((await verifyRecordFile(seal(e), {keys: await keys()})).verdict, 'verified');
  // An entry written before there was such a field is hashed exactly as it was.
  assert.ok(!('again_of' in e[0].payload));
});
