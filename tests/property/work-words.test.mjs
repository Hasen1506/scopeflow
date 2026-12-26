// The working panels (changes, money, invoices, approval) in Hindi and Tamil: every sentence is there with the same
// blanks, and what the shared rules answer in English is said again in the reader's language.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import fc from 'fast-check';
const {WORK, SAID} = await import('../../lib/i18n/work-strings.ts');
const {sayWork, sayText, scriptOf} = await import('../../lib/i18n/work.ts');
const {checkRequest} = await import('../../lib/check.ts');
const {scopeSchema, itemLine, label} = await import('../../lib/scope.ts');
const {PAYMENT_METHOD_LABEL} = await import('../../lib/ledger.ts');
const {creditReasonProblem} = await import('../../lib/a11y.ts');
const {changeOrderNudges} = await import('../../lib/ledger-form.ts');
const {msmedWarnings, MSMED_DISCLAIMER} = await import('../../lib/msmed.ts');
const {TDS_BANNER} = await import('../../lib/tds.ts');
const {checkGstin} = await import('../../lib/gstin.ts');
const {sayOwnerError} = await import('../../lib/i18n/owner-errors.ts');
const {amountProblem} = await import('../../lib/editor.ts');

const book = {WORK, SAID}, holes = s => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]))].sort();
const FILES = ['change-desk', 'ledger-panel', 'workspace/money', 'workspace/changes', 'workspace/approval', 'workspace/client-notices', 'invoice-panel', 'items-editor', 'scope-check', 'trust-settings', 'components/slots/rate-card-picker', 'components/slots/whatsapp-share', 'components/slots/tds-field', 'components/slots/msmed-terms'];
/** A sentence that still has English in it, once the names, numbers and terms people use as they are have been taken out. */
const english = (text, own = []) => own.reduce((t, x) => t.split(x).join(''), text).match(/\b(?!AI|PDF|JSON|ZIP|GSTIN|GST|PAN|TDS|MSMED|MSME|RBI|CA|QR|UPI|UTR|CO|CN|BSA|JPY|INR|Figma|Instagram|WhatsApp|ContractLock|Udyam|Silpi|Mahakali|NBCC|reference|pending|Income|tax|Act|receipt|voucher|AAPFU|ZV|FU|Z\b)[A-Za-z]{2,}\b/g) ?? [];

test('every sentence is there in Hindi and Tamil, with the same blanks and no English left in it', () => {
  for (const [key, pair] of [...Object.entries(WORK), ...Object.entries(SAID)]) pair.forEach((line, i) => {
    assert.ok(line.trim(), key); assert.deepEqual(holes(line), holes(key), `${['hi', 'ta'][i]}: ${key}`);
    assert.deepEqual(english(line.replace(/\{\w+\}/g, '')), [], `${['hi', 'ta'][i]}: ${key}`);
    if (/\p{L}{3}/u.test(key.replace(/\{\w+\}/g, '')) && !/^(UPI|ZIP)$/.test(key)) assert.match(line, i ? /\p{Script=Tamil}/u : /\p{Script=Devanagari}/u, key);
  });
});

test('no sentence is left over once the panels stop using it', () => {
  const code = FILES.map(f => readFileSync(new URL(`../../app/${f}.tsx`, import.meta.url), 'utf8')).join('\n');
  assert.deepEqual(Object.keys(WORK).filter(k => !code.includes(`'${k}'`)), []);
});

const scope = scopeSchema.parse({title: 'Brand', client: 'Asha', deliverables: 'Logo design', items: [
  {id: 'a1b2c3d4', title: 'Logo design', qty: 1, unit: '', price: 20000}, {id: 'b1b2c3d4', title: 'Social media posts', qty: 5, unit: 'posts', price: 10000},
], exclusions: 'Printing\nPaid advertising', fee: 30000, currency: 'INR', revisions: 2, due: '2027-03-01', notes: ''});
const agreement = used => ({items: scope.items, revisions_allowed: 2, revisions_used: used, currency: 'INR'});

test('every reason and reply of the check has the reader’s words, whatever the client wrote', () => {
  const said = new Set(), own = [...scope.items.map(itemLine), ...scope.items.map(i => i.title), 'Printing', 'Paid advertising', '5 posts'];
  const messages = ['Can you also print 500 flyers?', 'Printing of the cards please', 'We need 12 social media posts', 'More social media posts please', 'Could you add a landing page and an email template too?', 'Please change the colour of the logo, I do not like it', 'When is the logo design ready?', 'Hello there', 'Can you change the logo design and the social media posts?', 'Also a video for the logo design', 'paid advertising on Instagram'];
  for (const text of messages) for (const used of [0, 2]) {
    const r = checkRequest(text, scope, agreement(used));
    for (const line of [...r.reasons, r.reply].filter(Boolean)) for (const lang of ['hi', 'ta']) {
      const out = sayText(book, lang, line), theirs = [...line.matchAll(/“([^”]*)”/g)].map(m => m[1]);
      said.add(line.slice(0, 18));
      assert.notEqual(out, line, `${lang} does not know: ${line}`);
      assert.deepEqual(english(out, [...own, ...theirs]), [], `${lang}: ${line} → ${out}`);
      for (const x of theirs) assert.ok(out.includes(x), 'what the client or the agreement says is quoted, never translated');
    }
  }
  assert.ok(said.size >= 8, [...said].join(' | '));
});

test('statuses, ways to pay and the warnings of the forms have them too', () => {
  const lines = [
    ...['pending', 'approved', 'changes_requested', 'declined', 'withdrawn', 'superseded'].map(label), ...Object.values(PAYMENT_METHOD_LABEL).filter(x => x !== 'UPI'), 'Refund · Bank transfer', 'Refund · UPI',
    ...['', 'x', 'x'.repeat(5000)].map(creditReasonProblem), ...changeOrderNudges({fee_delta: 5, add_items: []}), TDS_BANNER, MSMED_DISCLAIMER,
    ...['', '27', '99AAPFU0939F1ZV', '27AAPFU0939F1ZX'].map(g => checkGstin(g)).filter(g => !g.ok).map(g => g.message),
    ...[{profile: null, contract_date: null}, {profile: {category: 'medium', registered_on: '2026-05-01'}, contract_date: '2026-01-01T00:00:00Z', agreed_days: 60, covered: false}].flatMap(msmedWarnings).map(w => w.message),
    ...[-1, Infinity, -Infinity].map(n => amountProblem(n, 'INR')), amountProblem(-1, 'INR', 'Price each'),
  ];
  assert.ok(lines.length > 25 && lines.every(Boolean));
  for (const line of lines) for (const lang of ['hi', 'ta']) { const out = sayText(book, lang, line); assert.notEqual(out, line, `${lang} does not know: ${line}`); assert.deepEqual(english(out), [], out); }
});

test('a refusal while invoicing, recording or refunding says what to do, with its own figures', () => {
  const at = lang => m => sayOwnerError(m, lang);
  for (const lang of ['hi', 'ta']) {
    for (const [message, keeps] of [['Only ₹1,200.00 is left to invoice on this agreement.', '₹1,200.00'], ['Reference UTR99 is already on the record: ₹500.00 received 2 Jan 2027 (entry 4). Record it again only if this is another payment.', 'UTR99'], ['A refund cannot be more than the ₹900.00 paid so far.', '₹900.00'], ['At most 55.00 of this payment can still be refunded.', '55.00']]) {
      const out = at(lang)(message); assert.notEqual(out, message); assert.ok(out.includes(keeps), out); assert.doesNotMatch(out, /\$\d|undefined/);
    }
    assert.notEqual(at(lang)('Add your business name in Settings (Business details) first: it is printed on the invoice.'), 'Add your business name in Settings (Business details) first: it is printed on the invoice.');
  }
  assert.equal(sayOwnerError('A detail only the server knows', 'hi'), 'A detail only the server knows');
});

test('an unknown sentence stays as it is, English readers see the key, and names are never eaten', () => {
  assert.equal(sayText(book, 'hi', 'Something new'), 'Something new');
  assert.equal(sayText(null, 'hi', 'Approved'), 'Approved');
  assert.equal(sayWork(null, 'ta', 'Copied'), 'Copied');
  fc.assert(fc.property(fc.string({maxLength: 30}), fc.constantFrom('hi', 'ta', 'en'), (name, lang) => {
    assert.ok(sayWork(book, lang, 'Waiting for {who}', {who: name}).includes(name));
    if (name) assert.ok(sayText(book, lang, `Relates to the agreed deliverable “${name}”.`).includes(name));
  }));
});

test('an answer to a message is in the language the message is written in', () => {
  for (const [text, lang] of [['Can you also…', 'en'], ['', 'en'], ['12345 !!', 'en'], ['क्या आप logo भी बना देंगे?', 'hi'], ['லோகோ நிறத்தை மாற்ற முடியுமா?', 'ta'], ['Please add a क', 'en']]) assert.equal(scriptOf(text), lang, text);
});
