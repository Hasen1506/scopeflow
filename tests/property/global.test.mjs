// The app outside India: countries, tax names, clear money marks, big-number currencies and prices as people write them.
import '../support/fc-setup.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fc} from '../support/property.mjs';
const {PLACES, placeFromBrowser, placeOf, taxNameFor, phoneExample} = await import('../../lib/places.ts');
const {currencyList, currencyMark, formatMoney, formatMinor} = await import('../../lib/currency.ts');
const {currencies} = await import('../../config/currencies.ts');
const {scopeSchema, blank, MAX_AMOUNT} = await import('../../lib/scope.ts');
const {fromMinor, toMinor} = await import('../../lib/minor.ts');
const {draftFromChat} = await import('../../lib/from-chat.ts');
const {ensurePdfFonts} = await import('../../lib/pdf-fonts.ts');
const {hasUnprintable} = await import('../../lib/pdf.ts');

test('every country has a currency the editor offers, a real time zone and a tax name', () => {
  assert.equal(new Set(PLACES.map(p => p.code)).size, PLACES.length);
  for (const p of PLACES) {
    assert.ok(currencyList.some(c => c.code === p.currency), `${p.code}: ${p.currency}`);
    for (const z of [p.timezone, ...(p.zones ?? [])]) assert.doesNotThrow(() => new Intl.DateTimeFormat('en', {timeZone: z}), `${p.code}: ${z}`);
    assert.ok(p.tax && p.tax_id && p.dial.startsWith('+'), p.code);
  }
  for (const code of ['IN', 'US', 'GB', 'AE', 'SG', 'AU', 'CA', 'NZ', 'DE', 'FR', 'NL', 'IE', 'LK', 'BD', 'NP', 'OTHER']) assert.equal(placeOf(code).code, code, 'a stored country is never dropped');
  assert.deepEqual(currencies.map(c => c.code).slice(0, 6), ['USD', 'INR', 'EUR', 'GBP', 'AUD', 'CAD']);
});

test('the time zone says where someone is, even with a US English browser', () => {
  assert.equal(placeFromBrowser('en-US', 'Europe/Berlin'), 'DE');
  assert.equal(placeFromBrowser('en-US', 'Africa/Lagos'), 'NG');
  assert.equal(placeFromBrowser('en-US', 'America/Los_Angeles'), 'US');
  assert.equal(placeFromBrowser('en-GB', 'America/Mexico_City'), 'MX');
  assert.equal(placeFromBrowser('zh-Hant-TW', 'UTC'), 'TW');
  assert.equal(placeFromBrowser('en', 'Antarctica/Troll'), 'OTHER');
});

test('tax is named the way the country names it, and an example phone number is local', () => {
  assert.equal(taxNameFor('INR'), 'GST'); assert.equal(taxNameFor('GBP'), 'VAT'); assert.equal(taxNameFor('EUR', 'DE'), 'USt');
  assert.equal(taxNameFor('USD'), 'Sales tax'); assert.equal(taxNameFor('AUD'), 'GST'); assert.equal(taxNameFor('BRL'), 'ISS');
  assert.match(phoneExample('GB'), /^\+44\d{7,}$/); assert.equal(phoneExample('IN'), '+919876543210');
});

test('no two currencies look the same on a page', () => {
  const marks = new Map();
  for (const c of currencyList) {
    const m = currencyMark(c.code);
    assert.ok(!marks.has(m), `${c.code} and ${marks.get(m)} both show "${m}"`);
    marks.set(m, c.code);
    assert.ok(formatMoney(1234, c.code).includes(m), c.code);
  }
  assert.equal(formatMoney(2400, 'USD'), '$2,400.00');
  assert.equal(formatMoney(2400, 'AUD'), 'A$2,400.00');
  assert.equal(formatMoney(180000, 'INR'), '₹1,80,000.00');
});

test('a normal price fits in every currency, exactly', () => {
  // About 60,000 US dollars in rupiah and dong: refused while the limit was 10,000,000 for everyone.
  for (const [currency, fee] of [['IDR', 950_000_000], ['VND', 1_500_000_000], ['KRW', 80_000_000], ['COP', 240_000_000], ['INR', 12_500_000]]) {
    const r = scopeSchema.safeParse({...blank, title: 'A website', client: 'Client', items: [{id: 'i1', title: 'Site', qty: 1, unit: '', price: fee, acceptance: ''}], deliverables: 'Site', fee, currency});
    assert.ok(r.success, currency + ' ' + JSON.stringify(r.error?.issues?.[0]));
  }
  fc.assert(fc.property(fc.constantFrom(...currencyList), fc.double({min: 0, max: MAX_AMOUNT, noNaN: true}), (c, n) => {
    const minor = toMinor(n.toFixed(c.exponent), c.code);
    assert.ok(Number.isSafeInteger(minor)); assert.equal(toMinor(fromMinor(minor, c.code), c.code), minor);
    assert.ok(formatMinor(minor, c.code).length > 1);
  }));
});

test('every currency prints in a PDF', async () => {
  assert.ok(await ensurePdfFonts());
  for (const c of currencyList) assert.ok(!hasUnprintable(formatMoney(1234.5, c.code)), c.code);
});

test('a pasted chat keeps the price as people write it at home', () => {
  const read = (price, home) => { const d = draftFromChat(`Client: Can you design a logo and a menu for my cafe?\nMe: Yes, I can do it for ${price}\nClient: ok, deal`, {currency: home, today: '2026-12-01'}); return [d.scope.fee, d.scope.currency]; };
  assert.deepEqual(read('1.200 €', 'EUR'), [1200, 'EUR']);
  assert.deepEqual(read('€1.250,50', 'EUR'), [1250.5, 'EUR']);
  assert.deepEqual(read('£1,250.50', 'GBP'), [1250.5, 'GBP']);
  assert.deepEqual(read("CHF 2'400", 'CHF'), [2400, 'CHF']);
  assert.deepEqual(read('Rp 7.500.000', 'IDR'), [7500000, 'IDR']);
  assert.deepEqual(read('8 juta', 'IDR'), [8000000, 'IDR']);
  assert.deepEqual(read('$900', 'AUD'), [900, 'AUD']);
  assert.deepEqual(read('$900', 'INR'), [900, 'USD']);
  assert.deepEqual(read('15000 pesos', 'MXN'), [15000, 'MXN']);
  assert.deepEqual(read('Rs 45,000', 'PKR'), [45000, 'PKR']);
  assert.deepEqual(read('Rs 1,20,000', 'INR'), [120000, 'INR']);
  assert.deepEqual(read('12000 kr', 'SEK'), [12000, 'SEK']);
  assert.deepEqual(read('₦350,000', 'NGN'), [350000, 'NGN']);
  assert.deepEqual(read('R$ 3.500,00', 'BRL'), [3500, 'BRL']);
});

test('a pay link becomes a button only for known payment sites, over https, with nobody else named in the address', async () => {
  const {payLinks, payLinkFor} = await import('../../lib/pay-links.ts');
  assert.deepEqual(payLinks('IBAN DE89 3704 0044 0532 0130 00\npaypal.me/anaberlin.'), [{site: 'PayPal', url: 'https://paypal.me/anaberlin'}]);
  assert.equal(payLinkFor({site: 'PayPal', url: 'https://paypal.me/anaberlin'}, '1200.50', 'EUR'), 'https://paypal.me/anaberlin/1200.50EUR');
  assert.equal(payLinks('http://wise.com/pay/me/ana')[0].url, 'https://wise.com/pay/me/ana');
  for (const bad of ['https://paypal.me.evil.test/ana', 'https://evil.test/paypal.me/ana', 'https://paypal.me@evil.test/ana', 'https://ana:pw@paypal.me/x', 'https://paypal.me:8443/ana', 'ana@paypal.me/x', 'https://xn--pypal-4ve.com/ana', 'paypal.me'])
    assert.deepEqual(payLinks(bad), [], bad);
  assert.equal(payLinks('paypal.me/a paypal.me/b paypal.me/c paypal.me/d').length, 3);
  assert.deepEqual(payLinks(null), []);
});

test('every message a client route can answer with has a line in the client’s language', async () => {
  const {errorKey} = await import('../../lib/i18n/errors.ts');
  const {readFileSync, readdirSync} = await import('node:fs');
  const root = new URL('../../', import.meta.url), files = ['lib/otp-send.ts', 'lib/otp-limits.ts', 'lib/otp.ts', 'lib/checkout-server.ts'];
  for (const dir of ['app/api/review', 'app/api/cosign']) for (const f of readdirSync(new URL(dir, root), {recursive: true})) if (String(f).endsWith('route.ts')) files.push(dir + '/' + f);
  const missing = [], seen = new Set();
  for (const f of files) {
    const src = readFileSync(new URL(f, root), 'utf8');
    for (const m of src.matchAll(/(?:error|reason): (?:[^'"`,{}]*\? )?(?:'((?:[^'\\]|\\.)+)'|"([^"]+)"|`([^`]+)`)/g)) {
      const text = (m[1] ?? m[2] ?? m[3]).replace(/\\'/g, "'");
      if (!/\s/.test(text)) continue; // a code, not a sentence
      seen.add(text);
      if (!errorKey(text) && !/^That code is not right/.test(text)) missing.push(`${f}: ${text}`);
    }
  }
  assert.ok(seen.size > 25, `the scan found the messages (${seen.size})`);
  assert.deepEqual(missing, []);
});

test('an email in the client’s language names the project, carries one link and cannot be stretched by the owner’s words', async () => {
  const {localMail} = await import('../../lib/mail.ts');
  const {LANGS} = await import('../../lib/i18n/core.ts');
  const link = 'https://contractlock.example/review/' + 'c'.repeat(64);
  const v = {client: 'Ana <b>\nBcc: x@y.test', title: 'Website https://evil.test/x <script>', link, seller: 'Studio', seq: 2, co_title: 'One more page', amount: '€200.00', number: 'INV-1', due: '2026-12-01'};
  assert.equal(localMail('scope', 'en', v), null, 'English keeps its own wording'); assert.equal(localMail('scope', 'xx', v), null); assert.equal(localMail('scope', null, v), null);
  for (const lang of LANGS.slice(1)) for (const kind of ['scope', 'change_order', 'invoice', 'reminder']) {
    const m = localMail(kind, lang, v), at = `${lang}/${kind}`;
    assert.ok(m.subject.length > 5 && !/[\r\n{}]/.test(m.subject), at + ' subject');
    assert.ok(m.text.includes(link) && !/[{}]/.test(m.text), at + ' text');
    assert.doesNotMatch(m.html, /<script|<b>|href="https:\/\/evil/, at);
    assert.equal(m.html.match(/<a /g)?.length, 1, at + ' has one link');
    assert.doesNotMatch(m.text + m.subject, /https:\/\/evil/, at + ' owner text is link-free');
  }
});

test('dates read naturally in each client language, with digits everyone can read', async () => {
  const {formatDay, formatInZone} = await import('../../lib/time.ts');
  assert.equal(formatDay('2026-03-04', 'de'), '4. März 2026'); assert.match(formatDay('2026-03-04', 'fr'), /^4 mars 2026$/);
  assert.match(formatDay('2026-03-04', 'es'), /^4 (?:de )?mar/); assert.match(formatDay('2026-03-04', 'pt'), /^4 de mar/);
  for (const l of ['hi', 'ta', 'ar', 'es', 'fr', 'de', 'pt']) { assert.match(formatDay('2026-03-04', l), /4/); assert.match(formatInZone('2026-03-04T23:30:00Z', 'Asia/Kolkata', l), /5/, 'the day in the project’s zone'); }
});

test('guided drafts and the deposit check work outside India and the US without quoting anyone’s law', async () => {
  const {buildGuidedScope, GUIDED_PACKS} = await import('../../lib/protection-packs.ts');
  const L = await import('../../lib/legal-shield.ts');
  for (const pack of GUIDED_PACKS) {
    const {scope, whatsappRecap} = buildGuidedScope({packId: pack.id, jurisdiction: 'XX', currency: 'EUR', subject: 'Flat 3', party: 'Ana', amount: 2400, date: '2026-12-01'});
    assert.equal(scope.currency, 'EUR'); assert.ok(scopeSchema.safeParse(scope).success, pack.id);
    assert.doesNotMatch(JSON.stringify(scope) + whatsappRecap, /\bUPI\b|\bUTRs?\b|NEFT|GST|BSA|₹|India|Indian Contract/, pack.id);
  }
  for (const sc of L.SCENARIOS) {
    const ladder = L.buildEscalationLadder({scenario: sc.id, jurisdiction: 'XX', currency: 'EUR', partyName: 'Ana', yourName: 'Ben', subject: 'Flat 3', amount: 2400, date: '2026-12-01'});
    assert.doesNotMatch(JSON.stringify(ladder), /\bUPI\b|\bUTRs?\b|NEFT|Daakhil|Indian|₹|U\.S\.C/, sc.id);
  }
  const report = L.analyzeAgreementText('One month painting deduction regardless of condition. Deposit is non-refundable. Pay cash only.', 'rental', 'XX');
  assert.ok(report.findings.length >= 2); assert.doesNotMatch(JSON.stringify(report), /\bUPI\b|\bUTRs?\b|Daakhil|Indian Contract|\bBSA\b/);
  assert.match(JSON.stringify(L.buildEscalationLadder({scenario: 'rental', jurisdiction: 'IN-KA', partyName: 'A', yourName: 'B', subject: 'C', amount: 1, date: ''})), /UTR/, 'India keeps its own words');
});

test('the record reads in the client’s language: every kind of entry has a line, and only what people typed stays as typed', async () => {
  const {sayEntry, sayChange, taxWord} = await import('../../lib/i18n/entries.ts');
  const {describeEntry} = await import('../../lib/ledger.ts');
  const {makeTranslator} = await import('../../lib/i18n/core.ts');
  const {readFileSync} = await import('node:fs');
  const cat = l => JSON.parse(readFileSync(new URL(`../../messages/${l}.json`, import.meta.url), 'utf8'));
  const de = makeTranslator({en: cat('en'), de: cat('de')}, 'de'), en = makeTranslator({en: cat('en')}, 'en');
  const co = {title: 'Bestellformular', add_items: [{id: 'x', title: 'Formular', qty: 2, unit: 'Seiten'}], remove_item_ids: ['a'], fee_delta: 480, days_delta: 2, revisions_delta: 0}, items = [{id: 'a', title: 'Logo'}];
  const at = {seq: 3, created: '2026-03-04T10:00:00Z', actor: 'client'};
  assert.equal(sayChange(co, 'EUR', items, de), 'neu: Formular ×2 Seiten · entfällt: Logo · +€480.00 · Tage: +2');
  assert.equal(sayEntry({...at, kind: 'change_order', payload: co}, 'EUR', items, [], en), describeEntry({...at, kind: 'change_order', payload: co}, 'EUR', items));
  assert.equal(sayEntry({...at, kind: 'settle', payload: {ref_seq: 2, outcome: 'approved', signer: 'Jonas', comment: ''}}, 'EUR', items, [], de), 'CO-2 zugestimmt: Jonas');
  assert.equal(sayEntry({...at, kind: 'payment_received', payload: {amount: 1200, method: 'bank', received: '2026-03-04', reference: 'R1'}}, 'EUR', items, [], de), 'Zahlung erhalten: €1,200.00, 4. März 2026 (R1)');
  const kinds = [...readFileSync(new URL('../../lib/ledger.ts', import.meta.url), 'utf8').split('export function describeEntry')[1].matchAll(/case '(\w+)':/g)].map(m => m[1]);
  assert.ok(kinds.length > 18, 'the kinds were found');
  for (const kind of kinds) assert.notEqual(sayEntry({...at, kind, payload: {add_items: [], remove_item_ids: [], item_ids: [], lines: [], overage_cos: [], currency: 'EUR', amount_minor: 100, paid_minor: 100}}, 'EUR', items, [], de), de('entry.other'), kind);
  assert.equal(taxWord('Tax', de), 'Steuer'); assert.equal(taxWord('USt', de), 'USt');
});
