// What the app says must be what it does (audit TRU, PRD, FST). Each check failed on the previous theme.
import '../support/fc-setup.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {join} from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
const read = p => readFileSync(join(root, p), 'utf8');
function walk(dir, out = []) {
  for (const name of readdirSync(join(root, dir))) {
    const p = join(dir, name);
    if (statSync(join(root, p)).isDirectory()) walk(p, out);
    else if (/\.(tsx?|json|webmanifest)$/.test(name) && !/\.test\.ts$/.test(name)) out.push(p);
  }
  return out;
}
/** Source without comments, so only text that can reach a reader is judged. */
const shown = p => read(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/([;,{}\s])\/\/ .*$/gm, '$1');
const files = ['app', 'lib', 'components', 'config', 'messages', 'public'].flatMap(d => walk(d));

test('the old names never reach a reader', () => {
  const allowed = [/lib\/oauth\.ts$/]; // the reserved-name list has to spell them
  const hits = files.filter(f => !allowed.some(a => a.test(f))).flatMap(f => (shown(f).match(/\bS(?:cope|COPE) ?F(?:low|LOW)\b(?!_)|\bT(?:erms|ERMS) ?L(?:ock|OCK)\b(?!_)/g) ?? []).map(m => f + ': ' + m));
  assert.deepEqual(hits, []);
});

test('nothing claims to be tamper-proof, legally binding or automatically court-ready', () => {
  const claim = /tamper[- ]?proof|court[- ](?:ready|proof|admissible)|legally binding|bank[- ]grade|military[- ]grade|unbreakable/i;
  assert.deepEqual(files.filter(f => /\.(tsx|json|webmanifest)$/.test(f) || /i18n|plans|legal-shield|verticals|evidence-vault/.test(f)).flatMap(f => { const m = claim.exec(shown(f)); return m ? [`${f}: ${shown(f).slice(Math.max(0, m.index - 60), m.index + 60).replace(/\s+/g, ' ')}`] : []; })
    .filter(h => !/\b(?:not|isn’t|never|no)\b/i.test(h)), []);
});

test('nobody else’s name or money is ever put into a person’s own draft', async () => {
  const {buildUniversalScope, UNIVERSAL_VERTICALS} = await import('../../lib/universal-verticals.ts');
  for (const v of UNIVERSAL_VERTICALS) {
    const s = buildUniversalScope({verticalId: v.id, rawText: '', currency: 'INR', amount: 0, advancePct: 0, partyName: '', yourName: '', subject: '', date: '', enabledSafeguardIds: []});
    assert.equal(s.client, '', v.id); assert.equal(s.fee, 0, v.id);
    assert.doesNotMatch(JSON.stringify(s), /Universal Deal Engine|Generated from/);
  }
  const {createCollectionFromBlueprint, COLLECTION_BLUEPRINTS} = await import('../../lib/event-collections.ts');
  for (const b of COLLECTION_BLUEPRINTS) for (const v of createCollectionFromBlueprint(b.kind).vendors)
    assert.deepEqual([v.contactPerson, v.contactPhone, v.contactEmail ?? '', v.agreedFee, v.advancePaid, v.utrReference], ['', '', '', 0, 0, ''], b.kind);
});

test('private records start empty, and a deal is never saved as sent or paid because of a button press', () => {
  const vault = read('app/vault/vault-client.tsx'), hub = read('app/hub/hub-client.tsx');
  assert.doesNotMatch(vault, /createSeedVaultDeals/);
  assert.doesNotMatch(read('lib/evidence-vault.ts'), /export (?:async )?function createSeedVaultDeals/);
  assert.doesNotMatch(hub, /persistDealToVault\('link_sent'/);
  assert.match(hub, /paidAmount: utrRef\.trim\(\) \? advanceAmount : 0/);
  // Names in people's own data are theirs: no code rewrites them.
  for (const f of files) assert.doesNotMatch(shown(f), /replace\([^)]*(?:Apoorva|Mehta)/, f);
});

test('an app cannot connect under one of our names', async () => {
  const src = read('lib/oauth.ts');
  for (const n of ['contractlock', 'termslock', 'scopeflow']) assert.match(src, new RegExp(`'${n}'`));
});

test('AI is offered only where it can answer, and never on a page where someone signs, pays or signs in', () => {
  const src = read('app/components/advisor.tsx');
  const re = new RegExp(/const NO_ADVISOR = \/(.+)\/;/.exec(src)[1]);
  for (const p of ['/review/abc', '/cosign/abc', '/pay/abc', '/auth/sign-in', '/verify', '/oauth/authorize', '/onboarding', '/payment-return']) assert.match(p, re, p);
  for (const p of ['/', '/hub', '/events', '/account', '/reviewer-guide']) assert.doesNotMatch(p, re, p);
  assert.match(src, /return available \? <AdvisorChat \/> : null;/);
  assert.match(read('app/components/advisor-chat.tsx'), /if \(!available\) return null;/);
  for (const f of ['app/lint-panel.tsx', 'app/workspace/editor.tsx', 'app/events/events-hub.tsx']) assert.match(read(f), /useAdvisorAvailable\(\)/, f);
  assert.match(read('app/api/auth/session/route.ts'), /advisor: advisorConfigured\(\)/);
});

test('sign-out names what is only in this browser, and removing it takes the files with it', async () => {
  const P = await import('../../lib/private-storage.ts'), {VAULT_STORAGE_KEY} = await import('../../lib/evidence-vault.ts'), {parkedDraftsKey} = await import('../../lib/parked-drafts.ts');
  const m = new Map(), store = {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k), key: i => [...m.keys()][i] ?? null, get length() { return m.size; }};
  const mine = 'a'.repeat(64), shared = 'b'.repeat(64);
  store.setItem(P.privateKey(VAULT_STORAGE_KEY, 'A'), JSON.stringify([{id: '1', entries: [{attachments: [{sha256: mine}, {sha256: shared}]}]}]));
  store.setItem(P.privateKey(VAULT_STORAGE_KEY, 'B'), JSON.stringify([{id: '2', entries: [{attachments: [{sha256: shared}]}]}]));
  store.setItem(parkedDraftsKey('A'), '[{},{}]');
  assert.deepEqual(P.onlyInThisBrowser(store, 'A'), {drafts: 2, notes: 1});
  assert.deepEqual(P.onlyInThisBrowser(store, null), {drafts: 0, notes: 0});
  assert.deepEqual(P.removeOnlyInThisBrowser(store, 'A'), [mine], 'a file another account still uses stays');
  assert.deepEqual(P.onlyInThisBrowser(store, 'A'), {drafts: 0, notes: 0});
  assert.equal(P.onlyInThisBrowser(store, 'B').notes, 1);
});

test('emails to the owner say what happened, one per happening', async () => {
  const {ownerNews, CLIENT_ANSWERS} = await import('../../lib/owner-news.ts'), {ownerAlertEmail} = await import('../../lib/mail.ts');
  const claim = n => ({claim_id: 'c' + n, purpose: 'invoice', invoice_number: 'INV-7', amount_minor: 3540050, currency: 'INR', method: 'upi', utr: '…1234'});
  const a = ownerNews('payment_claim', claim(1)), b = ownerNews('payment_claim', claim(2));
  assert.notEqual(a.ref, b.ref, 'two payments in one hour are two emails');
  const mail = ownerAlertEmail({news: a, title: 'Site', workspaceUrl: 'https://app.example/?project=p'});
  assert.equal(mail.subject, 'Your client says they paid for Site');
  assert.match(mail.text, /₹35,400\.50 for invoice INV-7, by UPI, reference …1234/);
  assert.match(mail.text, /nothing is marked paid until you confirm it/);
  for (const k of CLIENT_ANSWERS) {
    const n = ownerNews('client_answered', {answer: k, what: 'Change order CO-3', signer: 'Mira <b>', comment: 'See https://evil.example now', ref: 'e9'});
    const e = ownerAlertEmail({news: n, title: 'Site', workspaceUrl: 'https://app.example/'});
    assert.match(e.subject, /Site/); assert.match(e.text, /Mira/); assert.doesNotMatch(e.html, /<b>/); assert.doesNotMatch(e.text, /https:\/\/evil/); assert.equal(n.ref, 'e9');
  }
  for (const k of ['payment_unrecorded', 'refund_unrecorded', 'claim_unrecorded', 'excess_payment', 'short_payment', 'stale_order']) assert.ok(ownerNews('payment_alert', {kind: k, ref: 'x'}).detail[0].length > 20, k);
});

test('plan limits on the cards are limits the server applies per plan', async () => {
  const P = await import('../../lib/plans.ts');
  const cards = P.planCards('INR', n => '₹' + n);
  // A line that reads the same on every card is not a difference between plans, so it is not sold as one.
  for (let i = 0; i < cards[0].lines.length; i++) assert.equal(new Set(cards.map(c => c.lines[i])).size, cards.length, cards[0].lines[i]);
});

test('a quick start or a checked quote never puts an example name, price or date into an agreement', async () => {
  const {GUIDED_PACKS, buildGuidedScope} = await import('../../lib/protection-packs.ts');
  for (const pack of GUIDED_PACKS) {
    const {scope, whatsappRecap} = buildGuidedScope({packId: pack.id, jurisdiction: 'IN-KA', subject: '', party: '', amount: 0, date: ''});
    assert.deepEqual([scope.client, scope.fee, scope.due], ['', 0, ''], pack.id);
    const all = JSON.stringify(scope) + whatsappRecap;
    for (const example of [pack.partyPlaceholder, pack.subjectPlaceholder, pack.extraPlaceholder]) assert.ok(!all.includes(example.replace(/^e\.g\.\s*/, '')), pack.id + ': ' + example);
    assert.doesNotMatch(all, /₹0|200 guaranteed|Asian Paints|5 responsive/, pack.id);
  }
  // The form must hand over what was typed, not its own placeholders; both tools start empty.
  assert.doesNotMatch(read('app/components/guided-builder.tsx'), /Placeholder\.replace/);
  assert.doesNotMatch(read('app/check/shield-client.tsx'), /DEFAULT_DEFAULTS|Rajesh/);
  assert.doesNotMatch(read('app/hub/hub-client.tsx'), /DEFAULT_HANDOVER_DATE/);
});
