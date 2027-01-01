// The audit of 29 December 2026, area "pages": pages, what they keep while you work, accessibility, languages and PDFs.
import '../support/ts-resolve.mjs';
import '../../lib/i18n/ar-app.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import fc from 'fast-check';

// The people reading are in India: a UTC timestamp's first ten characters are yesterday there until 05:30.
process.env.TZ = 'Asia/Kolkata';
const src = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const lib = p => import('../../lib/' + p + '.ts');
/** Browser globals for one test. */
function stub(t, globals) { for (const [k, v] of Object.entries(globals)) { const was = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, {configurable: true, writable: true, value: v}); t.after(() => was ? Object.defineProperty(globalThis, k, was) : delete globalThis[k]); } }
const store = (seed = {}, refuse = false) => { const m = new Map(Object.entries(seed)); return {getItem: k => m.get(k) ?? null, setItem: (k, v) => { if (refuse) throw new DOMException('full', 'QuotaExceededError'); m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, key: i => [...m.keys()][i] ?? null, get length() { return m.size; }}; };
const latin = bytes => Buffer.from(bytes).toString('latin1').replace(/\\([()])/g, '$1');
const tick = () => new Promise(r => setTimeout(r, 0));

// ---- PDFs -----------------------------------------------------------------------------------------------
const pdf = await lib('pdf'), {ensurePdfFonts} = await lib('pdf-fonts');
const shaper = await ensurePdfFonts();
const seller = {name: 'Ada Studio 🎨', address: 'Chennai', tax_id: '', payment_details: ''}, project = {id: 'p1', title: 'Packaging', version: 1};
const NOTE = /cannot be printed in this PDF/;

test('PDF-01: the audit report loads the fonts before it is drawn, and prints a Hindi title in Hindi', async () => {
  assert.match(src('app/api/audit/export/route.ts'), /await ensurePdfFonts\(\);[^\n]*\n\s*const pdf = toAuditPdf/);
  const {toAuditPdf} = await lib('audit-export-pdf');
  const report = title => latin(toAuditPdf([{type: 'project', project_id: 'p1', title, created: '2026-10-01', ledger_count: 0}]));
  assert.match(report('क्षत्रिय स्टूडियो'), /\/Type0/); assert.doesNotMatch(report('क्षत्रिय स्टूडियो'), NOTE);
  assert.match(report('工作室'), NOTE); assert.doesNotMatch(report('Plain title'), NOTE);
});

test('PDF-02: an invoice, a credit note, a voucher and the certificate say so when they print "?"', async () => {
  const I = await lib('invoice'), RV = await lib('receipt-voucher'), CN = await lib('credit-note'), D = await lib('dispute');
  const draw = who => {
    const inv = I.invoiceContent({number: 'A-1', issued: '2026-10-09', due_days: 15, description: '', amount: 100, seller: {...seller, name: who}, client: {name: 'Kaveri', email: 'a@b.test'}, project, currency: 'INR', tax_label: '', tax_pct: 0, agreed_total: 100, paid: 0, payment_terms: ''});
    return [I.renderInvoicePdf(inv),
      CN.renderCreditNotePdf(CN.creditNoteContent({seq: 1, issued: '2026-10-11', reason: 'Cancelled', invoice_seq: 1, invoice: inv, live: inv.breakdown.total, live_taxable: inv.breakdown.taxable, amount: null})),
      RV.renderReceiptVoucherPdf(RV.receiptVoucherContent({seq: 1, issued: '2026-10-09', received: '2026-10-08', amount: 100, currency: 'INR', seller: {...seller, name: who, state: ''}, client: {name: 'Kaveri', email: ''}, project, tax_label: '', tax_pct: 0, payment: {ledger_seq: 2, method: 'upi', reference: ''}})),
      D.renderSection63Pdf({project_id: 'p1', title: who, client: 'Kaveri', origin: 'https://x.test', generated: '2026-10-09T00:00:00Z', versions: 1, decided: 1, entries: 0, ledger_head: null, files: []})].map(latin);
  };
  for (const text of draw('Studio 漢字')) assert.match(text.replace(/\) Tj ET\n[^\n(]*\(/g, ' '), NOTE);
  for (const text of [...draw('Ada Studio'), ...draw('ஆடா ஸ்டுடியோ')]) assert.doesNotMatch(text, NOTE);
});

test('PDF-04: a long word is cut between letters, never inside one', () => {
  fc.assert(fc.property(fc.array(fc.constantFrom('🎨', '👩‍👩‍👧', 'क्षि', 'स्टू', 'ஸ்ரீ', 'கொ', 'é', 'a'), {minLength: 1, maxLength: 60}), fc.integer({min: 48, max: 90}), (letters, width) => {
    const word = letters.join(''), lines = pdf.wrap(word, width, 12), whole = new Intl.Segmenter('en', {granularity: 'grapheme'});
    assert.equal(lines.join(''), word, 'nothing is lost');
    const edges = new Set([...whole.segment(word)].map(s => s.index)); let at = 0;
    for (const l of lines) { assert.ok(edges.has(at), `${JSON.stringify(lines)} cuts a letter`); at += l.length; }
  }));
});

test('PDF-05: a mark no font has is told, and a character that draws nothing is not printed as "?"', () => {
  assert.equal(pdf.hasUnprintable('a\u0f71'), true, 'a Tibetan vowel sign');
  for (const text of ['Ada\u200e Studio', 'Co\u00adoperate', 'Ada\ufe0f', 'Tab\u0085']) {
    pdf.setPdfShaper(null);
    try { assert.equal(pdf.hasUnprintable(text), false); assert.ok(!pdf.winAnsi(text).includes(0x3f), text); } finally { pdf.setPdfShaper(shaper); }
  }
  // Told exactly when something is drawn as "?".
  fc.assert(fc.property(fc.string({unit: 'grapheme', maxLength: 30}).filter(s => !s.includes('?')), text => {
    const d = new pdf.PdfDocument(); d.text(0, 0, text);
    const drawn = [...latin(d.toBytes()).matchAll(/Td \((.*?)\) Tj/gs)].some(m => m[1].includes('?'));
    assert.equal(d.unprintable, drawn, JSON.stringify(text));
  }));
});

// ---- The workspace ----------------------------------------------------------------------------------------
test('UX-01: a payment that is still being confirmed is never called cancelled', async () => {
  const {paymentReturned} = await lib('payment-return');
  assert.deepEqual(['success', 'pending', 'cancel'].map(paymentReturned), ['ok', 'ok', 'cancel']);
});

test('UX-02: a slow project never replaces the one opened after it, and a late re-read never lands on another', async () => {
  const {projectLoads} = await lib('nav-guard'), loads = projectLoads(), page = {shown: null, busy: false}, answers = {};
  const get = id => new Promise(done => { answers[id] = () => done(id); });
  const open = async id => { const load = loads.open(); page.busy = true; const got = await get(id); if (load.current()) { loads.moved(); page.shown = got; } if (load.last()) page.busy = false; };
  const reread = async id => { const same = loads.reread(); const got = await get(id + ' again'); if (same()) page.shown = got; };
  const a = open('A'), b = open('B');
  answers.B(); await b; assert.deepEqual(page, {shown: 'B', busy: false});
  answers.A(); await a; assert.deepEqual(page, {shown: 'B', busy: false}, 'A came last and is dropped');
  const again = reread('B'), c = open('C'); answers['B again'](); await again; answers.C(); await c; assert.equal(page.shown, 'C');
  // A re-read that finishes while another project is on its way must not stop that one.
  const d = open('D'), late = reread('C'); answers['C again'](); await late; answers.D(); await d; assert.equal(page.shown, 'D');
  // A new draft begun meanwhile stays, and the page is not left busy.
  const e = open('E'); loads.moved(); page.shown = 'new draft'; answers.E(); await e; assert.deepEqual(page, {shown: 'new draft', busy: false});
  const state = src('app/workspace/state.tsx');
  assert.match(state, /async function select\([^\n]*loads\.current\.open\(\)[^\n]*if\(!load\.current\(\)\)return;/);
  assert.match(state, /async function reloadProject\([^\n]*if\(!same\(\)\)return;/); assert.match(state, /async function refreshDecision\([^\n]*if\(!same\(\)\)return;/);
});

test('UX-02: once a link is replaced or closed, the old one is not on the page, whatever the re-read does', async () => {
  const {afterLinkChange} = await lib('review-link-copy'), v = {token: 'old', revoked: 0, version: 2};
  assert.deepEqual(afterLinkChange(v, {revoked: false, review_path: '/review/new'}), {token: 'new', revoked: 0, version: 2});
  assert.deepEqual(afterLinkChange(v, {revoked: true}), {token: 'old', revoked: 1, version: 2});
});
test('UX-02, UX-03: a link that was replaced closes the question before the page is read again; a refusal is said inside it', () => {
  const code = src('app/workspace/project-actions.ts'), link = code.slice(code.indexOf('async function manageLink'), code.indexOf('return {manageLink'));
  const closed = link.indexOf('setLinkAction(null)'), again = link.indexOf("await api(`/api/scopes/${active.project_id}`)");
  assert.ok(closed > link.indexOf('/review-link`') && again > closed); assert.match(link.slice(again), /^[^\n]*\}catch\{[^\n]*\}\}catch\(e\)\{(?:if\(same\(\)\))?setActionError\(/);
  assert.match(src('app/workspace/dialogs.tsx'), /linkCopy\.body\)\}<\/DialogDescription>\{linkAction&&actionError&&<p className="error" role="alert">/);
});

// ---- Events and money ---------------------------------------------------------------------------------------
const P = await lib('event-plan');
test('UX-04: everyone chosen is asked, twenty at a time, and answers in every currency are added up', async () => {
  const calls = [], ids = Array.from({length: 47}, (_, i) => 'p' + i);
  const out = await P.askEveryone(ids, async part => { calls.push(part.length); return {asked: part.map(project_id => ({project_id, seq: 1}))}; });
  assert.deepEqual(calls, [20, 20, 7]); assert.deepEqual(out.map(x => x.project_id), ids);
  assert.deepEqual(P.sumByCurrency([{currency: 'INR', amount: 500}, {currency: 'USD', amount: 20}, {currency: 'INR', amount: -100.5}, {currency: 'EUR', amount: 0}]), [['INR', 399.5], ['USD', 20]]);
});

test('UX-04: a plan opens even when the link to a new agreement could not be kept', () => {
  assert.match(src('app/look/event-page.tsx'), /try \{ await api\(`\/api\/events[^\n]*method: 'PUT'\}\); \} catch \{ return next; \}\n\s*arrived\(/);
});

test('UX-07: a sum, a share or two numbers is not glued into one amount, and any currency may be written beside one', () => {
  for (const text of ['500 (50%)', '10 + 5', '1/2', '50%', '10 5', '1000*2', 'Rs500 + GST', 'Rp 500.000']) assert.equal(P.typedAmount(text), null, text);
  for (const [text, n] of [['AED 500', 500], ['500 AED', 500], ['KES 1.5k', 1500], ['kr 500', 500], ['RM500', 500], ['R$ 500', 500], ['500 rs', 500], ['Rs. 500/-', 500], ['₹ 1,50,000 /-', 150000], ['25 000', 25000], ['1 50 000', 150000], ['CHF 1’500.50', 1500.5], ['5 cr', 50000000], ['2l', 200000]]) assert.equal(P.typedAmount(text), n, text);
  fc.assert(fc.property(fc.nat(1e6), fc.nat(1e6), fc.constantFrom('+', '/', '(', '*', '=', '%', '&'), (a, b, sign) => { assert.equal(P.typedAmount(`${a} ${sign} ${b}`), null); }));
});

test('UX-14: two quick changes to a plan both stay', async () => {
  let kept = [P.newPlan('marriage', {title: 'W', city: '', startDate: '', currency: 'INR', rules: 'IN-GEN'}, (await lib('i18n/plan-strings')).PLAN_STRINGS.en)];
  const api = async (path, o) => { await tick(); if (!o) return {collections: structuredClone(kept)}; const next = JSON.parse(o.body); await tick(); kept = [next]; return {}; };
  const plans = P.planStore('me', api), [one, two] = kept[0].subEvents, on = (d, eventDate) => plans.change(kept[0].id, c => P.putDay(c, {...c.subEvents.find(x => x.id === d.id), eventDate}));
  await Promise.all([on(one, '2027-02-10'), on(two, '2027-02-11')]);
  assert.deepEqual(kept[0].subEvents.slice(0, 2).map(d => d.eventDate), ['2027-02-10', '2027-02-11']);
});

// ---- Settings ------------------------------------------------------------------------------------------------
test('UX-05: a save asked for while one is on its way runs after it, once, and says the owner pressed it', async () => {
  const {oneSaveAtATime} = await lib('account-autosave'), saves = [], waiting = [];
  let text = 'a';
  const put = async auto => { saves.push([text, auto]); await new Promise(r => waiting.push(r)); }, save = oneSaveAtATime();
  const all = save(put, true); await tick();
  text = 'ab'; void save(put, true); void save(put, false); void save(put, true); await tick();
  assert.deepEqual(saves, [['a', true]], 'one at a time');
  waiting.shift()(); await tick(); assert.deepEqual(saves, [['a', true], ['ab', false]]);
  waiting.shift()(); await all; await tick(); assert.equal(saves.length, 2);
  // A failed one does not block the next.
  await assert.rejects(save(async () => { throw new Error('no'); }, false)); let ran = false; await save(async () => { ran = true; }, false); assert.ok(ran);
});
test('UX-05: a new mode keeps wording that is not saved yet, and leaving the page saves what is waiting', () => {
  const page = src('app/account/page.tsx'), mode = /async function saveMode\([^\n]*/.exec(page)[0];
  assert.match(mode, /if\(wordingDirty\)await saveSettings\(true\)/); assert.match(mode, /\{\.\.\.x,context_retention_days:/); assert.doesNotMatch(mode, /setWordingDirty\(false\)/);
  assert.match(page, /addEventListener\('pagehide',flush\)/); assert.match(page, /addEventListener\('beforeunload',ask\)/); assert.match(page, /removeEventListener\('beforeunload',ask\);flush\(\);/);
});

// ---- Photos ----------------------------------------------------------------------------------------------------
const picture = (bytes, type = 'image/jpeg', name = 'IMG_1.jpg') => { const f = new File([bytes], name, {type}), read = []; const was = f.arrayBuffer.bind(f); f.arrayBuffer = () => { read.push(1); return was(); }; f.read = read; return f; };
/** A browser that can (or cannot) draw a picture. `sizes`: the bytes of each copy it makes. */
function canvas(t, {draws, sizes = [1000]}) {
  const made = [];
  stub(t, {createImageBitmap: async () => { if (!draws) throw new Error('cannot'); return {width: 4000, height: 3000, close() {}}; }, Image: class { async decode() { throw new Error('cannot'); } },
    document: {createElement: () => ({getContext: () => ({fillRect() {}, drawImage() {}}), toBlob: (done, type, q) => { const n = sizes[Math.min(made.length, sizes.length - 1)]; made.push(q); done(new Blob([new Uint8Array(n)], {type})); }})}});
  return made;
}
test('UX-06: a photo is only ever sent as the drawn copy, never as the original with where it was taken', async t => {
  const {readyToKeep} = await lib('shrink-image'), gps = new TextEncoder().encode('Exif GPSLatitude 13.0827');
  canvas(t, {draws: false}); assert.deepEqual(await readyToKeep(picture(gps)), {why: 'type'}, 'one that cannot be drawn is refused');
  const made = canvas(t, {draws: true, sizes: [5_000_000, 900]}), r = await readyToKeep(picture(gps));
  assert.equal(r.blob.size, 900, 'too big: drawn once more, smaller'); assert.equal(made.length, 2); assert.equal(r.name, 'IMG_1.jpg');
  assert.equal(r.sha256, Buffer.from(await crypto.subtle.digest('SHA-256', gps)).toString('hex'), 'the print is the original’s');
  canvas(t, {draws: true, sizes: [5_000_000]}); assert.deepEqual(await readyToKeep(picture(gps)), {why: 'size'});
});
test('UX-06: what cannot be kept is refused before it is read', async () => {
  const {readyToKeep} = await lib('shrink-image');
  const film = picture('x', 'video/mp4', 'a.mp4'), paper = picture(new Uint8Array(4_000_001), 'application/pdf', 'a.pdf');
  assert.deepEqual([await readyToKeep(film), await readyToKeep(paper)], [{why: 'type'}, {why: 'size'}]); assert.equal(film.read.length + paper.read.length, 0);
  assert.equal((await readyToKeep(picture('x', 'application/pdf', 'a.pdf'))).name, 'a.pdf');
});

// ---- Paying -------------------------------------------------------------------------------------------------------
test('UX-08: the payment window loads once, a failed load can be tried again, and it settles when it closes', async t => {
  const tags = [], widgets = [], w = {};
  stub(t, {window: w, document: {querySelector: () => tags.find(s => s.on && !s.gone) ?? null, createElement: () => { const s = {on: {}, addEventListener(k, f) { s.on[k] = f; }, remove() { s.gone = true; }}; return s; }, head: {appendChild: s => { tags.push(s); }}}});
  const {openCheckout} = await lib('razorpay-checkout'), order = {key_id: 'k', order_id: 'o', amount_minor: 1, currency: 'INR', name: 'n', description: 'd'}, said = [];
  const on = {paid: r => { said.push('paid ' + r.razorpay_payment_id); }, closed: () => { said.push('closed'); }, failed: why => { said.push('failed ' + why); }};
  const first = [openCheckout(order, on), openCheckout(order, on)]; assert.equal(tags.length, 1, 'one script tag for two presses');
  tags[0].on.error(); for (const x of await Promise.allSettled(first)) assert.equal(x.status, 'rejected');
  let settled = false; const next = openCheckout(order, on).then(() => { settled = true; }); assert.equal(tags.length, 2, 'the failed tag is gone');
  w.Razorpay = class { constructor(o) { this.o = o; this.h = {}; widgets.push(this); } on(k, f) { this.h[k] = f; } open() {} }; tags[1].on.load(); await tick();
  widgets[0].h['payment.failed']({error: {description: 'Card declined'}}); await tick(); assert.equal(settled, false, 'they may try again in the window');
  widgets[0].o.modal.ondismiss(); await next; assert.deepEqual(said, ['failed Card declined', 'closed']);
  const paid = openCheckout(order, on); await tick(); widgets[1].o.handler({razorpay_payment_id: 'pay_1'}); widgets[1].o.modal.ondismiss(); await paid; assert.deepEqual(said.slice(2), ['paid pay_1']);
  for (const page of ['app/components/slots/pay-block.tsx', 'app/review/[token]/review.tsx']) { assert.match(src(page), /await openCheckout\(o, \{/); assert.doesNotMatch(src(page), /^import .*(razorpay-checkout|from 'qrcode')/m, page + ': the payment code comes with the payment, not with the page'); }
});

// ---- Writing an agreement ---------------------------------------------------------------------------------------------
test('UX-09: Enter in a tick box does not close the line, nor an Escape that closed the list in front of it', async () => {
  const {finishesLine} = await lib('line-keys'), key = o => finishesLine({key: 'Enter', taken: false, inside: true, composing: false, input: 'text', ...o});
  assert.equal(key({}), true); assert.equal(key({input: 'date'}), true); assert.equal(key({key: 'Escape', input: null}), true);
  for (const o of [{input: 'checkbox'}, {input: 'radio'}, {input: null}, {composing: true}, {taken: true}, {key: 'Escape', taken: true, inside: false}, {key: 'Escape', inside: false}, {key: 'a'}]) assert.equal(key(o), false, JSON.stringify(o));
});
test('UX-09: each refused save opens the line it is about, also when fewer problems are left', () => {
  assert.match(src('app/workspace/state.tsx'), /const refuse=\(f:Record<string,string>\)=>\{setFieldErrs\(f\);setRefusals\(n=>n\+1\);\}/); assert.equal(src('app/workspace/state.tsx').match(/refuse\(f\);/g).length, 2);
  assert.match(src('app/look/write-page.tsx'), /if \(refused\.current === w\.refusals\) return;/);
});

// ---- Days -------------------------------------------------------------------------------------------------------------
const time = await lib('time');
test('UX-10: a day is the reader’s own, not the day before it in UTC', () => {
  assert.equal(time.localDay('2026-12-28T20:00:00.000Z'), '2026-12-29'); assert.equal(time.localDay('2026-12-28T20:00:00.000Z', 'UTC'), '2026-12-28'); assert.equal(time.localDay('2026-12-28'), '2026-12-28');
  assert.equal(time.localToday(0, Date.parse('2026-12-31T19:00:00Z')), '2027-01-01'); assert.equal(time.localToday(14, Date.parse('2026-12-20T19:00:00Z')), '2027-01-04');
  fc.assert(fc.property(fc.date({min: new Date('2000-01-01'), max: new Date('2090-01-01'), noInvalidDate: true}), d => { assert.equal(time.localDay(d.toISOString()), `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); }));
});
test('UX-10: no page cuts a day out of a timestamp or out of the clock', () => {
  const pages = readdirSync(new URL('../../app', import.meta.url), {recursive: true}).filter(f => /\.tsx$/.test(f) && !f.startsWith('api/'));
  const cut = pages.filter(f => /new Date\([^;\n]{0,60}\)\.toISOString\(\)\.slice\(0, ?10\)|\b(?:created|createdAt|on|until|iso)\.slice\(0, ?10\)/.test(src('app/' + f).replace(/[^\n]*getTimezoneOffset[^\n]*/g, '')));
  assert.deepEqual(cut, []);
});
test('UX-11: a phone whose clock is ahead still finds the agreement made after "Get a yes"', async t => {
  const {heardFrom, serverNow} = await lib('server-clock'), {rememberVendor, going, joined} = await lib('event-link');
  stub(t, {localStorage: store()});
  const server = Date.now() - 7 * 60_000; // this phone is seven minutes ahead
  heardFrom(new Date(server).toUTCString()); t.after(() => heardFrom(new Date().toUTCString()));
  assert.ok(Math.abs(serverNow() - server) < 2500);
  rememberVendor('plan', 'v1');
  const made = {project_id: 'p1', version: 1, created: new Date(server + 60_000).toISOString(), content: {client: 'Saffron Kitchen'}}, before = {...made, project_id: 'p0', created: new Date(server - 60_000).toISOString()};
  const plan = {id: 'plan', vendors: [{id: 'v1', vendorName: 'Saffron Kitchen', projectId: null}]};
  assert.deepEqual(joined(plan, [made, before], going()), [{vendor: 'v1', project: 'p1'}]);
  heardFrom(null); heardFrom('nonsense'); assert.ok(Math.abs(serverNow() - server) < 2500, 'an answer without a date changes nothing');
});

// ---- Drafts set aside ----------------------------------------------------------------------------------------------------
const parked = await lib('parked-drafts'), {blank} = await lib('scope');
test('UX-12: a draft that differs in any field is another draft, and the same one is not kept twice', () => {
  const draft = {...blank, title: 'Website', client: 'Asha', fee: 1000}, one = parked.upsertParkedDraft([], draft, 'a@b.test');
  assert.equal(parked.upsertParkedDraft(one, {...draft, title: ' Website '}, 'A@b.test').length, 1);
  for (const change of [{revisions: 9}, {due: '2027-01-01'}, {currency: 'EUR'}, {tax_pct: 18}, {tax_label: 'GST'}, {deposit_pct: 30}, {payment_terms: 'x'}, {milestones: [{title: 'a', pct: 100, due: ''}]}, {client_inputs: [{id: 'c1', title: 'Photos', due: ''}]}, {payer: 'sender'}, {language: 'hi'}, {fx: {currency: 'USD', rate: 80, as_of: '', source: ''}}])
    assert.equal(parked.upsertParkedDraft(one, {...draft, ...change}, 'a@b.test').length, 2, JSON.stringify(change));
});
test('UX-12: a thirteenth draft or a full browser is said, and nothing is dropped', () => {
  let list = []; for (let i = 0; i < 12; i++) { assert.equal(parked.parkingIsFull(list, {...blank, title: 'New'}, ''), false); list = parked.upsertParkedDraft(list, {...blank, title: 'Draft ' + i}, ''); }
  assert.equal(parked.parkingIsFull(list, {...blank, title: 'New'}, ''), true); assert.equal(parked.parkingIsFull(list, {...blank, title: 'Draft 3'}, ''), false, 'the same one again takes no more room');
  assert.equal(parked.writeParkedDrafts(store(), 'me', list), true); assert.equal(parked.writeParkedDrafts(store({}, true), 'me', list), false); assert.equal(parked.writeParkedDrafts(null, 'me', list), false);
  const state = src('app/workspace/state.tsx'), park = state.slice(state.indexOf('async function parkAndNewScope'), state.indexOf('async function resumeParkedDraft'));
  assert.ok(park.indexOf('return notParked(PARKING_FULL)') > 0 && park.lastIndexOf('return notParked(') < park.indexOf('setDraft('), 'the draft on screen is only replaced once it is kept');
  // UX-14: the start page closes in the same step as the new page appears, after the last refusal. A step later the address still says ?new=1 and Today opens instead.
  assert.ok(park.lastIndexOf('return notParked(') < park.indexOf('ready?.()') && park.indexOf('ready?.()') > park.indexOf('setDraft('));
  assert.doesNotMatch(park.slice(park.indexOf('setShowLanding(')), /await/, 'nothing waits between the new page and closing the start page');
  assert.match(src('app/look/start.tsx'), /const blank = \(\) => void w\.parkAndNewScope\(\(\) => \{ close\(\); w\.setDraft\(/);
});

// ---- Small ones --------------------------------------------------------------------------------------------------------------
test('UX-13: a downloaded file’s address outlives the click', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const {saveFile} = await lib('download'), log = [];
  stub(t, {document: {createElement: () => ({click() { log.push('click ' + this.download); }, remove() {}}), body: {appendChild() {}}}});
  t.mock.method(URL, 'createObjectURL', () => 'blob:1'); t.mock.method(URL, 'revokeObjectURL', () => { log.push('revoked'); });
  saveFile(new Blob(['x']), 'a.json'); t.mock.timers.tick(5000); assert.deepEqual(log, ['click a.json']);
  t.mock.timers.tick(60_000); assert.deepEqual(log, ['click a.json', 'revoked']);
  const pages = readdirSync(new URL('../../app', import.meta.url), {recursive: true}).filter(f => /\.tsx?$/.test(f) && /\.download ?=/.test(src('app/' + f))); assert.deepEqual(pages, []);
});
test('UX-14: a failed draft save is tried again only when waiting can help', async () => {
  const {worthRetrying} = await lib('nav-guard');
  assert.deepEqual([undefined, 408, 429, 500, 503].map(worthRetrying), [true, true, true, true, true]); assert.deepEqual([400, 401, 403, 409, 413].map(worthRetrying), [false, false, false, false, false]);
});
test('UX-14: a broken timestamp on a record does not break the page or the PDF', () => { assert.equal(time.stamp('not a date', 'Asia/Kolkata'), 'not recorded'); assert.match(time.stamp('2026-10-07T09:00:00Z', 'Asia/Kolkata'), /^2026-10-07 09:00:00 UTC \(2026-10-07 14:30:00/); });
test('UX-14: signing out clears the question carried between pages and the vendor waiting for a yes', async t => {
  const local = store({'scopeflow:event-link': '[{}]', other: '1'}), session = store({'contractlock:plan-ask': '{}'});
  stub(t, {localStorage: local, sessionStorage: session}); (await lib('private-storage')).forgetOnSignOut('me');
  assert.deepEqual([local.getItem('scopeflow:event-link'), session.getItem('contractlock:plan-ask'), local.getItem('other')], [null, null, '1']);
});
test('UX-14: the note about the owner’s colour is about the page their client gets', async () => {
  const {shadeNote} = await lib('theme');
  assert.equal(shadeNote('#FFE08A', false), '', 'a light colour reads well on the Etched page, which is always dark'); assert.match(shadeNote('#1F3FA8', false), /lighter shade/);
  assert.match(shadeNote('#FFE08A', true), /on light client pages/); assert.equal(shadeNote('nonsense', true), '');
});
test('UX-14: a point answered with words and an amount shows both in the history', () => { assert.match(src('app/look/project.tsx'), /\[x\.text, x\.amount !== null \? formatMoney\(x\.amount, active\.content\.currency\) : ''\]\.filter\(Boolean\)\.join/); });
test('UX-14: the message for WhatsApp has the deposit of the agreement, to the paisa', () => {
  const page = src('app/components/client-preview-modal.tsx'); assert.match(page, /totals\(\{\.\.\.safeScope, deposit_pct: advPct\}\)/); assert.doesNotMatch(page, /Math\.round\(\(totalAmt/);
});
test('UX-14: what fails is said or let go, never left hanging', () => {
  assert.match(src('app/plans/upgrade.tsx'), /Your plan could not be loaded/); assert.match(src('app/share/share-client.tsx'), /\{shared: 'link'\}\)\)\.catch\(/);
  assert.match(src('app/verify/check-saved-copy.tsx'), /catch \{ setError\(w\('That photo could not be read/); assert.doesNotMatch(src('app/look/you-page.tsx'), /Promise\.all/);
  assert.equal(src('app/review/[token]/review.tsx').match(/addEventListener\('online'/g).length, 1); assert.match(src('app/review/[token]/review.tsx'), /if \(online\.current\) return;/);
});

// ---- Languages -----------------------------------------------------------------------------------------------------------------
test('I18N-01: a client’s page tells the browser the client’s language, and gives it back when it is left', async t => {
  const html = {lang: 'en'}; stub(t, {document: {documentElement: html}});
  const {setAppPageLang, setClientPageLang} = await lib('page-lang');
  const leave = setClientPageLang('ta'); setAppPageLang('hi'); assert.equal(html.lang, 'ta', 'the app’s own language comes second, whichever effect runs last');
  leave(); assert.equal(html.lang, 'hi'); setAppPageLang('en'); assert.equal(html.lang, 'en');
  assert.match(src('app/use-client-lang.ts'), /useEffect\(\(\) => setClientPageLang\(lang\), \[lang\]\)/);
});
test('I18N-02: every pop-up goes through the reader’s language, and those of translated pages are translated', async () => {
  const {SAID, WORK} = await lib('i18n/work-strings'), {sayText} = await lib('i18n/work'), files = readdirSync(new URL('../../app', import.meta.url), {recursive: true}).filter(f => /\.tsx?$/.test(f));
  assert.deepEqual(files.filter(f => /from ['"]sonner['"]/.test(src('app/' + f))).sort(), ['layout.tsx', 'sign-out.tsx', 'toast.ts'], 'sign-out has its own words');
  const translated = ['workspace/project-actions.ts', 'components/client-preview-modal.tsx', 'components/advisor-chat.tsx', 'components/guided-builder.tsx', 'components/voice-recorder-btn.tsx', 'hub/hub-client.tsx', 'vault/vault-client.tsx', 'events/events-hub.tsx'];
  const missing = translated.flatMap(f => [...src('app/' + f).matchAll(/\btoast(?:\.\w+)?\(\s*(?:[\w.!]+ \? )?(['`])((?:(?!\1).)+)\1(?: : '([^']+)')?/g)].flatMap(m => [m[2], m[3]]).filter(Boolean).map(x => x.replace(/\$\{[^}]*\? '([^']*)' : '[^']*'\}/g, '$1').replace(/\$\{[^}]*\}/g, '7')).filter(x => sayText({WORK, SAID}, 'hi', x) === x).map(x => f + ': ' + x));
  assert.deepEqual(missing, []);
});
test('I18N-02: the footer, the sign-out question, the looks and the currencies are in the reader’s language', async () => {
  assert.doesNotMatch(src('app/site-footer.tsx'), />[A-Z][a-z]+[^<{]*<\/(?:Link|h2|p|a|label)>/); assert.doesNotMatch(src('app/sign-out.tsx'), />[A-Z][a-z]+ [^<{]*</);
  const {getAppStrings} = await lib('i18n/app-strings');
  for (const lang of ['hi', 'ta', 'ar']) for (const [id, name] of Object.entries(getAppStrings(lang).nav.lookNames)) assert.notEqual(name, getAppStrings('en').nav.lookNames[id]);
  const {currencyName, currencyList} = await lib('currency'); assert.equal(currencyName(currencyList[0], 'en'), currencyList[0].name); assert.match(currencyName({code: 'INR', name: 'Indian rupee'}, 'ta'), /\p{Script=Tamil}/u);
});

// ---- Accessibility and speed --------------------------------------------------------------------------------------------------
test('A11Y-01: the advisor gives the focus back when it closes, and its roles are plain switches', () => {
  const chat = src('app/components/advisor-chat.tsx');
  assert.match(chat, /const back = opener\.current\?\.isConnected \? opener\.current : fab\.current;/); assert.match(chat, /'Escape' && !e\.defaultPrevented\) closeRef\.current\(\)/);
  assert.doesNotMatch(chat, /role="tab/); assert.match(chat, /aria-pressed=\{active\}/); assert.doesNotMatch(chat, /setOpen\(false\)\}/);
});
test('A11Y-02: the new look prints without its bars, in its daylight colours', () => {
  const css = src('app/look/look.module.css'), print = css.slice(css.lastIndexOf('@media print'));
  for (const c of ['saveBar', 'dock', 'tabs', 'thumb', 'acts', 'back']) { assert.match(css, new RegExp('^\\.' + c + '\\{', 'm'), c + ' still exists'); assert.match(print, new RegExp('\\.' + c + '[,{]')); }
  const day = /:root\[data-theme="e"\]\{([\s\S]*?)\n\}/.exec(src('app/globals.css'))[1], paper = /:root\[data-theme="e"\]\[data-scheme\] \{([\s\S]*?)\n  \}/.exec(src('app/print.css'))[1];
  for (const [, name, value] of paper.matchAll(/(--[\w-]+): (#\w+) !important/g)) assert.match(day, new RegExp(`${name}:${value};`, 'i'), name);
  for (const name of ['--you', '--them', '--both', '--on-both', '--bad', '--warn']) assert.ok(paper.includes(name + ':'), name);
});
test('A11Y-03: the soft patch on the front page’s first half stays readable by night', async () => {
  const {contrastRatio, parseColor} = await lib('theme'), css = src('app/globals.css'), soft = /\.lp-hero>:first-child\{[^}]*--accent-soft:(#\w+);/.exec(css)[1];
  assert.ok(contrastRatio(parseColor('#FFFFFF'), parseColor(soft)) >= 4.5);
});
test('A11Y-05: notes stand beside the quoted words, the currency has a label, and a broken page says so', async () => {
  assert.doesNotMatch(src('app/look/check-page.tsx'), /<mark[^>]*>[^\n]*<sup>[^\n]*<\/mark>/);
  assert.match(src('app/look/write-page.tsx'), /<label htmlFor="write-currency">[^\n]*<SelectTrigger id="write-currency"/);
  const {LOOK_STRINGS} = await lib('i18n/look-strings'); for (const f of ['app/error.tsx', 'app/global-error.tsx']) assert.match(src(f), /location\.reload\(\)/);
  assert.ok(src('app/global-error.tsx').includes(LOOK_STRINGS.en.errBody), 'both say the same');
});
test('SPD-01: the figures are fetched when they are opened', () => { for (const f of ['app/workspace/project-list.tsx', 'app/look/money-page.tsx']) { assert.doesNotMatch(src(f), /import \{InsightsPanel\}/); assert.match(src(f), /dynamic\(\(\) => import\('\.\.\/insights-panel'\)/); } });
