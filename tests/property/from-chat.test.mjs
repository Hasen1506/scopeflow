// A draft from a pasted conversation (lib/from-chat.ts). Every expected value is worked out by hand from the
// text. The rule under test: report what somebody wrote, name what nobody wrote, and never add to the price
// something asked for after it was agreed.
import '../support/ts-resolve.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
const {draftFromChat, parseMessages, CHAT_MAX} = await import('../../lib/from-chat.ts');
const {scopeSchema} = await import('../../lib/scope.ts');
const read = (text, o = {}) => draftFromChat(text, {today: '2026-10-14', ...o});
const titles = d => d.scope.items.map(i => i.title);

const CAFE = `[12/10/26, 10:21:05 AM] Priya Nair: Hi! We need a 5 page website and a logo for our cafe
[12/10/26, 10:24:00 AM] Arun: Sure. It will be ₹60,000 total, 50% advance and balance on delivery
[12/10/26, 10:30:00 AM] Priya Nair: Bit high, can you do 45k?
[12/10/26, 10:31:00 AM] Arun: 50k final. 2 rounds of changes included. Hosting is not included
[12/10/26, 10:35:00 AM] Priya Nair: Ok done. Need it by 20 November. I'll send the photos and menu tomorrow
[13/10/26, 09:00:00 AM] Priya Nair: can you also just add an online order form?`;

test('an iPhone export: the agreed price wins, and a later request is not in it', () => {
  const d = read(CAFE);
  assert.equal(d.client, 'Priya Nair');
  assert.deepEqual(titles(d), ['5 page website', 'Logo']);
  assert.equal(d.scope.fee, 50000); assert.equal(d.scope.currency, 'INR'); assert.equal(d.priceAgreed, true);
  assert.equal(d.scope.deposit_pct, 50); assert.equal(d.scope.due, '2026-11-20'); assert.equal(d.scope.revisions, 2);
  assert.match(d.scope.exclusions, /Hosting is not included/);
  assert.deepEqual(d.later.map(l => l.text), ['can you also just add an online order form?']);
  assert.match(d.scope.exclusions, /online order form/);
  assert.deepEqual(d.scope.client_inputs.map(c => c.title), ['Photos and menu']);
  assert.deepEqual(d.missing, []);
  assert.equal(d.found.price.quote, '50k final. 2 rounds of changes included. Hosting is not included');
  assert.equal(d.found.price.from, 'Arun');
});

test('an Android export with an unsaved number: no name is invented for the client', () => {
  const d = read(`12/10/2026, 10:21 - Messages and calls are end-to-end encrypted. No one outside of this chat can read them.
12/10/2026, 10:21 - +91 98765 43210: Looking for a wedding photographer on 14 Feb, one day, 300 edited photos and an album
12/10/2026, 10:25 - Meera Studio: Hello! Package is 1.2 lakh. 30k advance to book the date
12/10/2026, 10:26 - +91 98765 43210: 👍`);
  assert.equal(d.client, '+91 98765 43210'); assert.equal(d.scope.client, ''); assert.ok(d.missing.includes('client'));
  assert.deepEqual(titles(d), ['Wedding photographer', 'One day', '300 edited photos', 'Album']);
  assert.equal(d.scope.fee, 120000); assert.equal(d.scope.deposit_pct, 25); assert.equal(d.scope.due, '2027-02-14'); assert.equal(d.priceAgreed, true);
});

test('an email: subject, sender, dollars and a relative deadline', () => {
  const d = read(`From: John Smith <john@acme.example>
Sent: Monday, October 12, 2026 9:00 AM
Subject: Re: Landing page redesign

Hi Dana,
We'd like a landing page redesign and three email templates. Budget is $2,400. We need this in 3 weeks.`, {currency: 'USD'});
  assert.equal(d.scope.title, 'Landing page redesign'); assert.equal(d.scope.client, 'John Smith');
  assert.deepEqual(titles(d), ['Landing page redesign', 'Three email templates']);
  assert.equal(d.scope.fee, 2400); assert.equal(d.scope.currency, 'USD'); assert.equal(d.scope.due, '2026-11-02'); assert.equal(d.priceAgreed, false);
});

test('a priced list: line prices are kept only when they add up to the total', () => {
  const list = total => `Quote for Kiran Traders\n1. Logo design - 8000\n2. Business cards - 2,000\n3. Packaging for 4 products - 20,000\nTotal ${total}. Delivery in 3 weeks`;
  const d = read(list('30,000'));
  assert.equal(d.scope.fee, 30000); assert.deepEqual(d.scope.items.map(i => i.price), [8000, 2000, 20000]);
  const off = read(list('27,000'));
  assert.equal(off.scope.fee, 27000); assert.deepEqual(off.scope.items.map(i => i.price), [null, null, null]);
});

test('Hinglish, Hindi and pounds', () => {
  const h = read('Rahul: bhai ek logo aur 10 instagram posts chahiye\nYou: 12k lagega, 5k advance\nRahul: theek hai');
  assert.equal(h.scope.client, 'Rahul'); assert.deepEqual(titles(h), ['Logo', '10 instagram posts']); assert.equal(h.scope.fee, 12000);
  assert.equal(h.scope.deposit_pct, undefined); assert.match(h.scope.payment_terms, /5k/); // 5,000 of 12,000 is no exact percentage
  const hi = read('सुनील: मुझे एक वेबसाइट चाहिए\nआप: 25 हज़ार रुपये लगेंगे, 50% एडवांस\nसुनील: ठीक है');
  assert.equal(hi.scope.client, 'सुनील'); assert.deepEqual(titles(hi), ['वेबसाइट']); assert.equal(hi.scope.fee, 25000); assert.equal(hi.priceAgreed, true);
  const uk = read('Sam: Could you design a brochure (8 pages) for our open day?\nLee: Sure, £650, delivered by 3 March 2027\nSam: Sounds good');
  assert.equal(uk.scope.currency, 'GBP'); assert.equal(uk.scope.fee, 650); assert.equal(uk.scope.due, '2027-03-03');
});

test('numbers that are not money stay out of the price', () => {
  const d = read('call me on 9876543210 about the 2026 catalogue, need 40 product photos, budget 15000');
  assert.equal(d.scope.fee, 15000);
  const none = read('Just had a nice lunch yesterday with everyone, see you at 7:30');
  assert.equal(none.scope.fee, 0); assert.deepEqual(none.missing.slice(0, 3), ['client', 'work', 'price']);
});

test('the person can say who the client is, and month-first dates are read when asked', () => {
  assert.equal(read(CAFE, {client: 'Arun'}).scope.client, 'Arun');
  const text = '10/12/26, 10:21 - A: need a logo by friday\n10/12/26, 10:22 - B: ok 5k';
  assert.equal(parseMessages(text).messages[0].at, '2026-12-10');
  assert.equal(parseMessages(text, {monthFirst: true}).messages[0].at, '2026-10-12');
});

test('property: a complete draft always fits the scope schema, and any text is read without an error', () => {
  const word = fc.constantFrom('need', 'a logo', '₹5,000', '5k', 'ok', 'done', '50% advance', 'by 3 March', 'also add', '\n', 'Asha: ', '12/10/26, 10:21 - Ravi: ', '- item 400\n', '$20', 'half upfront', '100% advance', '2 rounds', 'not included', '1,00,000', 'எனக்கு', '👍', '99999999999', '0.5', 'total');
  fc.assert(fc.property(fc.oneof(fc.string({maxLength: 400}), fc.array(word, {maxLength: 40}).map(a => a.join(' '))), text => {
    const d = read(text);
    if (!d) return;
    const {scope} = d, filled = {...scope, title: scope.title.length < 3 ? 'Work' : scope.title, client: scope.client.length < 2 ? 'Client' : scope.client, items: scope.items.length ? scope.items : [{id: 'i1', title: 'Work', qty: 1, unit: '', price: null, acceptance: ''}], fee: Math.min(scope.fee, 10000000)};
    const r = scopeSchema.safeParse(filled);
    assert.ok(r.success, JSON.stringify(r.error?.issues) + JSON.stringify(text));
    for (const f of Object.values(d.found)) assert.ok(f.quote, 'every value shows the words it came from');
  }), {numRuns: 600});
});

test('a very long paste is cut at the limit and read quickly', () => {
  const t = Date.now();
  read('12/10/26, 10:21 - Ravi: need a logo and a website, also 5k '.repeat(2000));
  read('a'.repeat(CHAT_MAX)); read('1 '.repeat(CHAT_MAX)); read('need ' + 'x '.repeat(CHAT_MAX));
  assert.ok(Date.now() - t < 1500, `${Date.now() - t} ms`);
});

test('one thing asked for: the number of concepts promised is part of it, and "my" becomes "the"', () => {
  const d = read(`[12/12/26, 10:21:05 AM] Meena: Hi Karthik, need a logo for my boutique
[12/12/26, 10:24:00 AM] Karthik: Sure! ₹18,000 for the logo, 2 concepts, 50% advance
[12/12/26, 10:35:00 AM] Meena: done 👍`);
  assert.equal(d.scope.items[0].title, 'Logo for the boutique, 2 concepts');
  assert.equal(d.scope.fee, 18000); assert.equal(d.scope.deposit_pct, 50);
});
