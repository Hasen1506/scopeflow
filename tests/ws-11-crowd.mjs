// A crowd at work: many owners and their clients live through whole projects at the same time, and a ledger kept
// here, by hand rules and in whole paise, must agree with the app at the end. Every person picks at random
// (CROWD_SEED repeats a run) between what people really do: send back, agree, ask for more, price it, say yes or no,
// change their mind, pay in parts, pay twice, deliver, object, start a new version. Some press two buttons at once.
// Then: nobody sees or changes anyone else's project, and every record passes the public checker, which runs
// outside the app. CROWD=<owners> sets the size.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash, randomUUID} from 'node:crypto';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {coAck, cookiesOf, exchange, firebaseToken, requireLocalDatabase} from './support/local.mjs';

const base = process.env.SCOPEFLOW_TEST_URL || 'http://localhost:5173';
assert.equal(new URL(base).hostname, 'localhost', 'Local fixtures only.');
requireLocalDatabase();
const OWNERS = Number(process.env.CROWD || 24), PROJECTS = 2, SEED = Number(process.env.CROWD_SEED || Math.floor(Math.random() * 1e9));
let passed = 0;
const tally = {};
const count = (k, n = 1) => { tally[k] = (tally[k] ?? 0) + n; };
const same = (a, b, m) => { assert.deepEqual(a, b, `${m} (CROWD_SEED=${SEED})`); passed++; };
function random(seed) { let a = seed >>> 0; const next = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return {next, int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)), pick: list => list[Math.floor(next() * list.length)], chance: p => next() < p}; }
const from = i => `10.77.${i >> 8}.${i & 255}`;
let people = 0;
/** One person's requests: their own network address, cookie and page origin. Server errors always fail the run. */
function person(cookie) {
  const ip = from(++people);
  return async (path, method = 'GET', body) => {
    const r = await fetch(base + path, {method, headers: {Origin: base, 'X-Forwarded-For': ip, ...(cookie ? {Cookie: cookie} : {}), ...(body === undefined ? {} : {'Content-Type': 'application/json'})}, body: body === undefined ? undefined : JSON.stringify(body)});
    const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
    assert.ok(r.status < 500, `${method} ${path.replace(/[a-f0-9]{64}/, '<link>')} → ${r.status} ${text.slice(0, 200)} (CROWD_SEED=${SEED})`);
    count('requests');
    return {status: r.status, data};
  };
}
const sha = v => createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex');
const CURRENCIES = [['INR', 18, 2], ['EUR', 19, 2], ['JPY', 10, 0], ['NGN', 7.5, 2], ['KWD', 0, 3]];
const today = new Date().toISOString().slice(0, 10);
const DUE = new Date(Date.now() + 200 * 86400_000).toISOString().slice(0, 10);
/** Tax on a fee, half up, in the smallest unit: exact integers, no floating point. */
const taxOf = (fee, pct) => Number((BigInt(fee) * BigInt(Math.round(pct * 100)) + 5000n) / 10000n);

async function live(o, n, rnd) {
  const [currency, pct, digits] = rnd.pick(CURRENCIES), unit = 10 ** digits, client = person(null), who = `Client ${o.id}-${n}`;
  const price = () => rnd.int(20, 900) * 10 * unit + (digits ? rnd.int(0, unit - 1) : 0);
  // What this ledger believes, in the smallest unit.
  const my = {fee: 0, days: 0, paid: 0, version: 0, agreed: false, changes: 0, open: [], pays: 0};
  const content = fee => ({title: `Crowd ${o.id}-${n}`, client: who, deliverables: '', items: [{id: 'a', title: 'The work', qty: 1, unit: '', price: fee / unit, acceptance: ''}], client_inputs: [], exclusions: '', fee: fee / unit, currency, tax_label: 'Tax', tax_pct: pct, deposit_pct: rnd.pick([0, 30, 50]), revisions: 2, due: DUE, notes: ''});
  let quote = price();
  const made = await o.call('/api/scopes', 'POST', content(quote));
  assert.equal(made.status, 201, JSON.stringify(made.data) + ` CROWD_SEED=${SEED}`);
  const id = made.data.scope.project_id; let token = made.data.scope.token; my.version = 1;
  const old = [];
  const decide = async (link, version, decision) => {
    const seen = await client('/api/review/' + link);
    return client('/api/review/' + link, 'POST', {decision, signer: who, comment: decision === 'approved' ? '' : 'Please change the price', version, acknowledged: true, content_sha256: sha(seen.data.scope.content)});
  };
  const ledger = (kind, payload) => o.call(`/api/scopes/${id}/ledger`, 'POST', {kind, baseline_version: my.version, payload});
  const newVersion = async () => {
    quote = price();
    const r = await o.call(`/api/scopes/${id}`, 'POST', {content: content(quote), expected_version: my.version, ...(my.agreed ? {supersede_agreement: true} : {})});
    assert.ok([200, 201].includes(r.status), `new version: ${r.status} ${JSON.stringify(r.data)} CROWD_SEED=${SEED}`);
    old.push(token); token = r.data.scope.token; count('versions');
    return r.data.scope.version;
  };
  // Until they agree: some send it back, and the owner answers with a new version.
  let version = 1;
  while (!my.agreed) {
    if (rnd.chance(0.35)) {
      same((await decide(token, version, 'changes_requested')).status, 200, 'sent back'); count('sent back');
      version = await newVersion(); my.version = version;
      continue;
    }
    // A double press, or the same link open on two devices: exactly one decision lands.
    const presses = await Promise.all(Array.from({length: rnd.chance(0.4) ? 2 : 1}, () => decide(token, version, 'approved')));
    same(presses.filter(r => r.status === 200).length, 1, 'one yes, however often it was pressed'); count('agreed');
    my.agreed = true; my.fee = quote;
  }
  for (let turn = 0, turns = rnd.int(4, 9); turn < turns; turn++) {
    const act = rnd.next();
    if (act < 0.34) { // a change: priced by the owner, answered by the client
      const delta = rnd.chance(0.2) ? -Math.min(my.fee, rnd.int(1, 40) * unit) : rnd.int(1, 300) * unit, days = rnd.int(0, 5);
      const c = await ledger('change_order', {title: `Change ${turn}`, reason: '', request_quote: '', add_items: [], remove_item_ids: [], fee_delta: delta / unit, days_delta: days, revisions_delta: 0});
      same(c.status, 201, 'change proposed: ' + JSON.stringify(c.data).slice(0, 200)); count('changes');
      const seq = c.data.seq, seen = await coAck(base, token, {seq, decision: 'approved', signer: who, comment: ''}), yes = () => client(`/api/review/${token}/change-order`, 'POST', seen), no = () => client(`/api/review/${token}/change-order`, 'POST', {seq, decision: 'declined', signer: who, comment: 'No'}), back = () => ledger('settle', {ref_seq: seq, outcome: 'withdrawn', signer: '', comment: ''});
      const how = rnd.next();
      // The client says yes at the moment the owner takes it back: one of the two counts, never both and never neither.
      const [a, b] = how < 0.25 ? await Promise.all([yes(), back()]) : how < 0.8 ? [await yes(), null] : [null, await (rnd.chance(0.5) ? no() : back())];
      const done = [a, b].filter(r => r && (r.status === 200 || r.status === 201));
      same(done.length, 1, `one answer to a change: ${a?.status}/${b?.status} ${JSON.stringify(a?.data ?? b?.data).slice(0, 200)}`);
      if (how < 0.25) count('yes and withdrawal at once');
      if (done[0] === a) { my.fee += delta; my.days += days; my.changes++; }
    } else if (act < 0.62) { // money: said by the client and confirmed, or written down by the owner
      const total = my.fee + taxOf(my.fee, pct), left = total - my.paid; if (left <= 0) continue;
      const amount = rnd.chance(0.3) ? left : Math.max(1, Math.floor(left * rnd.next())), reference = `REF${o.id}X${n}X${++my.pays}X${SEED % 1000}`;
      if (rnd.chance(0.5)) {
        const said = await client(`/api/review/${token}/payment-claim`, 'POST', {purpose: 'balance', amount_minor: amount, method: 'bank_transfer', utr: reference, payer_name: who});
        if (said.status === 409 || said.status === 400) { count('claims refused: ' + (said.data.code ?? said.data.error).slice(0, 60)); continue; }
        const claim = said.data.claim?.id ?? said.data.id; assert.ok(claim, JSON.stringify(said.data));
        const confirm = () => o.call(`/api/payments/claims/${claim}`, 'POST', {action: 'confirm', received: today});
        const both = await Promise.all(rnd.chance(0.4) ? [confirm(), confirm()] : [confirm()]);
        assert.ok(both.some(r => r.status < 300), JSON.stringify(both[0].data)); count('payments said and confirmed');
      } else {
        const r = await ledger('payment_received', {amount: amount / unit, method: 'bank_transfer', received: today, reference, note: ''});
        same(r.status, 201, 'payment written down: ' + JSON.stringify(r.data).slice(0, 200)); count('payments written down');
        // The same bank reference again is the same money.
        if (rnd.chance(0.3)) { const again = await ledger('payment_received', {amount: amount / unit, method: 'bank_transfer', received: today, reference, note: ''}); assert.ok(again.status === 409 || again.data.replayed, `a second entry with one reference: ${again.status}`); passed++; }
      }
      my.paid += amount;
    } else if (act < 0.76) { // the client asks
      const r = await client(`/api/review/${token}/request`, 'POST', {text: `Can you also do thing ${turn}?`, name: who}); assert.ok(r.status < 300, JSON.stringify(r.data)); count('requests by clients');
      const seq = r.data.receipt?.entry_seq ?? r.data.seq;
      if (rnd.chance(0.6)) same((await ledger('request_answer', {request_seq: seq, answer: rnd.pick(['included', 'declined']), note: ''})).status, 201, 'answered'); else my.open.push(seq);
    } else if (act < 0.9) { // work handed over
      const d = await ledger('delivery', {delivered: today, note: rnd.chance(0.5) ? '' : `Part ${rnd.int(1, 3)}`}); if (d.status === 409 || d.status === 400) { count('deliveries refused: ' + d.data.error.slice(0, 60)); continue; }
      const answer = rnd.pick(['accepted', 'objected']);
      const r = await client(`/api/review/${token}/delivery`, 'POST', {delivery_seq: d.data.seq, answer, signer: who, comment: answer === 'objected' ? 'The colours are wrong' : '', delivered: today}); assert.ok(r.status < 300, JSON.stringify(r.data)); count('deliveries ' + answer);
    } else { // a new version of what was agreed: the money stays, the old agreement holds until the new yes
      const was = my.fee, before = my.version, v = await newVersion();
      if (rnd.chance(0.5)) { same((await decide(token, v, 'approved')).status, 200, 'the new version is agreed'); my.fee = quote; my.version = v; my.open = []; my.days = 0; count('replaced agreements'); }
      else {
        const held = (await o.call('/api/overview')).data.projects.find(p => p.project_id === id);
        same([held.in_force, Math.round(held.agreed_fee * unit)], [before, was], 'the old agreement holds while the new one waits');
        return {id, token, old, my: {...my, waiting: v}, currency, pct, unit, who};
      }
    }
  }
  return {id, token, old, my, currency, pct, unit, who};
}

const started = Date.now();
const owners = await Promise.all(Array.from({length: OWNERS}, async (_, i) => { const signedIn = await exchange(base, await firebaseToken(`crowd-${i}-${randomUUID()}@example.test`, undefined, {name: `Owner ${i}`}), {'X-Forwarded-For': `10.78.0.${i % 250 + 1}`}); assert.equal(signedIn.status, 200, await signedIn.clone().text()); return {id: i, call: person(cookiesOf(signedIn))}; }));
const lives = await Promise.all(owners.flatMap(o => Array.from({length: PROJECTS}, async (_, n) => ({o, ...(await live(o, n, random(SEED + o.id * 100 + n)))}))));

// The sums: this ledger against the owner's home, the owner's record and the client's page.
const dir = mkdtempSync(join(tmpdir(), 'cl-crowd-')), stranger = person(null);
writeFileSync(join(dir, 'keys.json'), JSON.stringify((await stranger('/api/signing-key')).data));
for (const p of lives) {
  const {my, unit} = p, tax = taxOf(my.fee, p.pct), due = Math.max(0, my.fee + tax - my.paid), m = v => Math.round(v * unit);
  const home = (await p.o.call('/api/overview')).data.projects.find(x => x.project_id === p.id);
  same({in_force: home.in_force, fee: m(home.agreed_fee), total: m(home.agreed_total), paid: m(home.paid), balance: m(home.balance)}, {in_force: my.version, fee: my.fee, total: my.fee + tax, paid: my.paid, balance: due}, `home of ${p.who} in ${p.currency}`);
  if (!my.waiting) {
    const {ledger} = (await stranger('/api/review/' + p.token)).data;
    same({fee: m(ledger.agreement.fee), days: ledger.agreement.days_shift, waiting: home.open_requests}, {fee: my.fee, days: my.days, waiting: my.open.length}, `the client's page of ${p.who}`);
  }
  // Outside the app: the published checker reads the client's own copy.
  const link = my.waiting ? p.old.at(-1) : p.token, copy = await person()(`/api/review/${link}/record`);
  assert.equal(copy.status, 200, `${p.who} could not download the record (CROWD_SEED=${SEED})`);
  const file = join(dir, p.id + '.json'); writeFileSync(file, typeof copy.data === 'string' ? copy.data : JSON.stringify(copy.data));
  const check = spawnSync(process.execPath, ['public/contractlock-verify.mjs', file, '--keys', join(dir, 'keys.json')], {encoding: 'utf8'});
  assert.equal(check.status, 0, `${check.stdout}${check.stderr} CROWD_SEED=${SEED}`); count('records checked outside the app'); passed++;
}
// Nobody reaches a neighbour's project, whatever they try.
await Promise.all(lives.map(async (p, i) => {
  const other = lives[(i + PROJECTS) % lives.length].o.call, path = `/api/scopes/${p.id}`;
  const tries = [[path], [path + '/ledger'], [path + '/record'], [path + '/export'], [path + '/ledger', 'POST', {kind: 'payment_received', baseline_version: p.my.version, payload: {amount: 1, method: 'cash', received: today, reference: '', note: ''}}], [path, 'PATCH', {archived: true}], [path, 'DELETE', {confirmation: 'DELETE'}]];
  for (const t of tries) for (const call of [other, stranger]) { const r = await call(...t); assert.ok([401, 403, 404].includes(r.status), `${t[1] ?? 'GET'} ${t[0]} by someone else → ${r.status} CROWD_SEED=${SEED}`); passed++; }
}));
count('people', people); count('projects', lives.length);
console.log(JSON.stringify({suite: 'ws-11-crowd', passed, seed: SEED, seconds: Math.round((Date.now() - started) / 1000), ...tally}));
