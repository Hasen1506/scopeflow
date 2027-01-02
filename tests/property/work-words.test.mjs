// The workspace (editor, clarity check, changes, money, approval, settings) in Hindi, Tamil and Arabic: every sentence is there with the same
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
const {amountProblem, scopeFieldCopy, humanIssue, FIELD_LABELS, validationBanner, saveBlockReason, numberProblems} = await import('../../lib/editor.ts');
const {lintScope, applySmartFix} = await import('../../lib/lint.ts');
const {UNIVERSAL_VERTICALS, buildUniversalScope} = await import('../../lib/universal-verticals.ts');
const {templates} = await import('../../lib/templates.ts');
const {templateNotice} = await import('../../lib/template-notice.ts');
const {linkDialogCopy} = await import('../../lib/review-link-copy.ts');
const {DEPOSIT_SCHEDULE_CONFLICT} = await import('../../lib/scope.ts');
const {feeCheck} = await import('../../lib/money.ts');
const {STAGE_LABEL, trackerSteps} = await import('../../lib/stage.ts');
const {daysAgo} = await import('../../lib/time.ts');

const AR = await import('../../lib/i18n/ar-work.ts');
const bookOf = lang => lang === 'ar' ? AR : {WORK, SAID};
/** Each sentence with its words in the three languages. */
const all = [...Object.entries(WORK).map(([k, p]) => [k, [...p, AR.WORK[k]]]), ...Object.entries(SAID).map(([k, p]) => [k, [...p, AR.SAID[k]]])], SCRIPT = [/\p{Script=Devanagari}/u, /\p{Script=Tamil}/u, /\p{Script=Arabic}/u];
const holes = s => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]))].sort();
const FILES = ['change-desk', 'ledger-panel', 'workspace/money', 'workspace/changes', 'workspace/approval', 'workspace/client-notices', 'invoice-panel', 'items-editor', 'scope-check', 'trust-settings', 'components/slots/rate-card-picker', 'components/slots/whatsapp-share', 'components/slots/tds-field', 'components/slots/msmed-terms',
  'workspace/editor', 'workspace/settings', 'workspace/dialogs', 'workspace/shell', 'workspace/project-list', 'workspace/unsaved-card', 'workspace/home-cards', 'account/page', 'insights-panel', 'terms-editor', 'lint-panel', 'a11y', 'saved-status', 'retention-settings', 'inbound-panel', 'retainer-panel', 'look/project', 'look/write-page', 'components/contact-directory-picker', 'components/slots/timezone-select', 'components/slots/contact-change', 'components/slots/cosigner-editor', 'components/client-preview-modal', 'components/advisor-chat'];
/** A sentence that still has English in it, once the names, numbers and terms people use as they are have been taken out. */
const english = (text, own = []) => [...own, 'name@example.com', 'UPI ID',  'shcilestamp.com', '“etc.”', '“minor”'].reduce((t, x) => t.split(x).join(''), text).match(/\b(?!AI|PDF|JSON|CSV|SMS|ZIP|GSTIN|GST|PAN|TDS|MSMED|MSME|RBI|CA|QR|UPI|UTR|CO|CN|BSA|JPY|INR|Figma|Instagram|WhatsApp|ContractLock|Udyam|Silpi|Mahakali|NBCC|reference|pending|Income|tax|Act|receipt|refund|voucher|IGST|LUT|AAPFU|ZV|FU|SHCIL|SEO|VAT|DJ|OTP|EMI|RTO|RC|NEFT|BHK|Form|ECB|USD|API|DELETE|Ctrl|Parivahan|Stripe|SVG|PNG|Century|BWP|Hettich|Hafele|PG|B2B|GSM|Creta|SX|Hyundai|KA|MX|SaaS|NOC|IS|Esc|Wi|Fi|Z\b)[A-Za-z]{2,}\b/g) ?? [];

test('every sentence is there in Hindi, Tamil and Arabic, with the same blanks and no English left in it', () => {
  for (const [key, words] of all) words.forEach((line, i) => {
    assert.ok(line.trim(), key); assert.deepEqual(holes(line), holes(key), `${['hi', 'ta', 'ar'][i]}: ${key}`);
    assert.deepEqual(english(line.replace(/\{\w+\}/g, '')), [], `${['hi', 'ta', 'ar'][i]}: ${key}`);
    if (/\p{L}{3}/u.test(key.replace(/\{\w+\}/g, '')) && !/^(UPI|ZIP|SEO)$/.test(key)) assert.match(line, SCRIPT[i], key);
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
    for (const line of [...r.reasons, r.reply].filter(Boolean)) for (const lang of ['hi', 'ta', 'ar']) {
      const out = sayText(bookOf(lang), lang, line), theirs = [...line.matchAll(/“([^”]*)”/g)].map(m => m[1]);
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
  for (const line of lines) for (const lang of ['hi', 'ta', 'ar']) { const out = sayText(bookOf(lang), lang, line); assert.notEqual(out, line, `${lang} does not know: ${line}`); assert.deepEqual(english(out), [], out); }
});

/** What is missing in either language, all of it at once. What a person wrote, a clause that goes into the agreement and a sum are left out of it. */
const missing = (lines, own = []) => [...new Set(lines)].flatMap(line => ['hi', 'ta', 'ar'].flatMap(lang => { const out = sayText(bookOf(lang), lang, line), left = english(out.replace(/“[^”]*”/g, ''), own); return out === line ? [`${lang} does not know: ${line}`] : left.length ? [`${lang} still says ${left.join(' ')}: ${out}`] : []; }));

test('the editor names every field and gives every example in the reader’s language', () => {
  const titles = [...UNIVERSAL_VERTICALS.flatMap(v => [v.title, v.shortName, ...(v.keywords ?? [])]), ...templates.map(t => t.name), 'Flat rent deposit', 'Wedding decor', 'Wedding catering', 'Wedding photography', 'Kitchen renovation', 'Dental treatment', 'Coaching course', 'Dog boarding', 'Bulk supply order', 'Home nurse', 'Villa stay', 'Loan to a friend', 'Used car sale', 'Packers and movers', ''];
  const seen = new Set();
  for (const title of titles) for (const payer of ['client', 'sender']) for (const [k, v] of Object.entries(scopeFieldCopy({...scope, title, payer, items: [], deliverables: '', notes: '', exclusions: ''}))) if (!/^(kind|verticalLabel|emailPlaceholder|default)/.test(k)) seen.add(v);
  assert.ok(seen.size > 100, String(seen.size));
  assert.deepEqual(missing(seen), []);
});

test('the clarity check says what it found, how to fix it and what it did', () => {
  const vague = ['Logo etc.', 'Posts and more', 'Posts as needed', 'Minor changes', 'Unlimited revisions', 'Unlimited support', 'Ongoing maintenance', 'Standard features', 'TBD', 'About 5 pages', 'As discussed', 'High quality video', 'Including but not limited to banners', 'Any support required', 'At owner discretion', 'Extra charges as actuals', 'Rate will be decided later', 'As soon as possible', 'Mandatory painting charges'];
  const scopes = [
    ...templates.map(t => ({...scope, items: undefined, ...t.content})), ...UNIVERSAL_VERTICALS.map(v => ({...scope, title: v.title, notes: '', exclusions: '', items: undefined, deliverables: v.title || 'Work'})),
    ...vague.map(v => ({...scope, notes: v, exclusions: v})), ...vague.map((v, i) => ({...scope, title: ['Website', 'Mobile app', 'Brand identity', 'Social media content', 'Flat rent', 'Wedding catering', 'Kitchen renovation', 'Wedding photography'][i % 8], items: [{id: 'a1b2c3d4', title: v, qty: 1, unit: '', acceptance: v}], exclusions: ''})),
    {...scope, tax_pct: 18}, {...scope, fee: 0}, {...scope, fee: 20000}, {...scope, fee: 90000}, {...scope, deposit_pct: 30}, {...scope, revisions: 0}, {...scope, revisions: 9}, {...scope, due: '2020-01-01'}, {...scope, fee: 900000, client_inputs: [{id: 'c1b2c3d4', title: 'Photos', due: '2028-01-01'}, {id: 'c2b2c3d4', title: 'Copy', due: ''}]},
    {...scope, items: [scope.items[0], {...scope.items[0], id: 'zzb2c3d4'}, {id: 'yyb2c3d4', title: 'Banners', qty: 1, unit: '', acceptance: ''}]},
  ];
  scopes.push(...scopes.map(s => ({...s, payer: 'sender'})));
  const rules = new Set(), lines = new Set(), known = x => lines.add(x);
  for (const s of scopes) {
    const r = lintScope(s, '2026-12-01');
    known(r.grade);
    for (const issue of r.issues) {
      rules.add(issue.rule); known(issue.message); if (issue.fix) known(issue.fix);
      const fix = applySmartFix(s, issue);
      if (fix) { known(fix.label); known(fix.summary); assert.doesNotMatch(fix.label, /^Add (Add|Lock|Require|Exclude)/); }
    }
  }
  assert.deepEqual(missing(lines), []);
  assert.ok(rules.size >= 18, [...rules].join(' '));
});

test('a trap and the clause it suggests are in the reader’s language, and a clause written in it is not asked for again', () => {
  const lines = UNIVERSAL_VERTICALS.flatMap(v => [v.shortName, v.counterpartyRole, v.userRole, v.workName, v.name, ...v.traps.flatMap(t => [t.title, t.whyItHurts, t.safeguardLabel, t.safeguardClause])]);
  assert.deepEqual(missing(lines, ['MSMED Act s.16']), []);
  for (const line of lines) assert.doesNotMatch(line, /#1 |\d+–\d+% (?:to|onto)|scam/i, 'no figure we cannot back up');
  for (const lang of ['hi', 'ta', 'ar']) {
    const say = x => sayText(bookOf(lang), lang, x), flat = {...scope, title: 'Flat rent deposit', payer: 'sender', items: [{id: 'a1b2c3d4', title: 'Flat rent', qty: 1, unit: '', acceptance: ''}], deliverables: '', notes: ''};
    const trap = lintScope(flat, '2026-12-01', say).issues.find(x => x.rule === 'vertical-trap'), fixed = applySmartFix(flat, trap, say).next, clause = say(trap.meta.safeguardClause);
    assert.ok(say(trap.fix).includes(clause) && fixed.notes.includes(clause), lang);
    const after = lintScope(fixed, '2026-12-01', say).issues.filter(x => x.rule === 'vertical-trap').map(x => x.meta.safeguardId);
    assert.ok(!after.includes(trap.meta.safeguardId), 'the clause is known again');
  }
});

test('every notice, problem and question of the workspace has the reader’s words', () => {
  const code = ['state.tsx', 'template-actions.ts', 'project-actions.ts'].map(f => readFileSync(new URL('../../app/workspace/' + f, import.meta.url), 'utf8')).join('\n');
  const lines = [...code.matchAll(/(?:setNotice|setError|setImportError|title:|body:|consequence:|confirmLabel:|cancelLabel:)\(?(?:[^;'{}]{0,60}\?)?'([^']{3,})'(?::'([^']{3,})')?/g)].flatMap(m => [m[1], m[2]]).filter(Boolean);
  assert.ok(lines.length > 20, String(lines.length));
  const problems = [{code: 'too_small', type: 'string', minimum: 3}, {code: 'too_small', type: 'string', minimum: 1}, {code: 'too_big', type: 'string', maximum: 160}, {code: 'too_small', type: 'number', minimum: 0}, {code: 'too_big', type: 'number', maximum: 100}, {code: 'too_small', type: 'array', minimum: 1}, {code: 'too_big', type: 'array', maximum: 50}, {code: 'invalid_type', message: 'expected number'}, {code: 'invalid_type', message: 'x'}];
  lines.push(
    ...problems.flatMap(p => [humanIssue({message: '', path: ['title'], ...p}), ...['title', 'qty', 'unit_price', 'unit', undefined].map(k => humanIssue({message: '', path: ['items', 1, ...(k ? [k] : [])], ...p}))]),
    ...Object.values(FIELD_LABELS), validationBanner({client: 'x', milestones: 'x'}, DEPOSIT_SCHEDULE_CONFLICT), validationBanner({title: 'x'}), DEPOSIT_SCHEDULE_CONFLICT,
    saveBlockReason({busy: false, signedIn: false}), saveBlockReason({busy: false, signedIn: false, loading: true}), saveBlockReason({busy: false, signedIn: true, editingSaved: true, changed: false}),
    ...Object.values(numberProblems({fee: -1, revisions: 1.5})), ...Object.values(numberProblems({fee: 1e12, revisions: -1})),
    ...templates.flatMap(t => [t.name, t.check, ...[true, false].flatMap(client => [true, false].map(defaults => templateNotice(t, {client, defaults})))]).filter(Boolean),
    ...['replace', 'revoke'].flatMap(a => [true, false].flatMap(d => Object.values(linkDialogCopy(a, d)))),
    ...[20000, 60000, 90000].flatMap(fee => [feeCheck({...scope, fee}).message, feeCheck({...scope, fee, items: [scope.items[0], {...scope.items[1], price: undefined}]}).message]).filter(Boolean),
    ...[0, 1, 5].map(d => daysAgo(new Date(Date.now() - d * 864e5 - 1000).toISOString()).text),
    'Version 3 saved. Its contents are now fixed.', 'Review link copied to clipboard.', 'Checked just now: the client’s decision is in (approved).', 'you pay', '30% deposit', '1 milestone', '3 milestones', 'in USD too',
  );
  assert.deepEqual(missing(lines), []);
});

test('a refusal while invoicing, recording or refunding says what to do, with its own figures', () => {
  const at = lang => m => sayOwnerError(m, lang);
  for (const lang of ['hi', 'ta', 'ar']) {
    for (const [message, keeps] of [['Only ₹1,200.00 is left to invoice on this agreement.', '₹1,200.00'], ['Reference UTR99 is already on the record: ₹500.00 received 2 Jan 2027 (entry 4). Record it again only if this is another payment.', 'UTR99'], ['A refund cannot be more than the ₹900.00 paid so far.', '₹900.00'], ['At most 55.00 of this payment can still be refunded.', '55.00']]) {
      const out = at(lang)(message); assert.notEqual(out, message); assert.ok(out.includes(keeps), out); assert.doesNotMatch(out, /\$\d|undefined/);
    }
    assert.notEqual(at(lang)('Add your business name in Settings (Business details) first: it is printed on the invoice.'), 'Add your business name in Settings (Business details) first: it is printed on the invoice.');
  }
  assert.equal(sayOwnerError('A detail only the server knows', 'hi'), 'A detail only the server knows');
});

test('an unknown sentence stays as it is, English readers see the key, and names are never eaten', () => {
  assert.equal(sayText(bookOf('hi'), 'hi', 'Something new'), 'Something new');
  assert.equal(sayText(null, 'hi', 'Approved'), 'Approved');
  assert.equal(sayWork(null, 'ta', 'Copied'), 'Copied');
  fc.assert(fc.property(fc.string({maxLength: 30}), fc.constantFrom('hi', 'ta', 'en'), (name, lang) => {
    assert.ok(sayWork(bookOf(lang), lang, 'Waiting for {who}', {who: name}).includes(name));
    if (name) assert.ok(sayText(bookOf(lang), lang, `Relates to the agreed deliverable “${name}”.`).includes(name));
  }));
});

test('an answer to a message is in the language the message is written in', () => {
  for (const [text, lang] of [['Can you also…', 'en'], ['', 'en'], ['12345 !!', 'en'], ['क्या आप logo भी बना देंगे?', 'hi'], ['லோகோ நிறத்தை மாற்ற முடியுமா?', 'ta'], ['Please add a क', 'en']]) assert.equal(scriptOf(text), lang, text);
});

test('the stages of a project and what the insights notice have them too', () => {
  const lines = [...Object.values(STAGE_LABEL), 'Project stages', 'Next step', 'Workspace', 'not started', 'needs attention', 'current', 'done'], base = {saved: true, status: 'pending', revoked: false, archived: null, pendingChanges: 0, inForce: null};
  for (const over of [{saved: false}, {}, {revoked: true}, {status: 'changes_requested'}, {status: 'changes_requested', inForce: 1}, {status: 'approved'}, {status: 'approved', paidInFull: true}, {status: 'approved', noPayDetails: true}, {status: 'approved', pendingChanges: 2}, {status: 'approved', openRequests: 1}, {status: 'approved', openRequests: 3}])
    for (const s of trackerSteps({...base, ...over})) lines.push(s.label, s.note);
  const src = readFileSync(new URL('../../lib/insights.ts', import.meta.url), 'utf8');
  const notices = ['Clients use 3 revision rounds on average but you include 2. Consider pricing in another round.', '2 of 5 projects went over their revision allowance.', 'Scope creep caught: ₹8,000.00 of extra work was put to clients as change orders; ₹5,000.00 was approved and billed.', 'Scope creep caught: ₹8,000.00 of extra work was put to clients as change orders; ₹5,000.00 was approved and billed, ₹3,000.00 declined (so not done for free).', 'You absorbed ₹900.00 of goodwill work.', 'You absorbed ₹900.00 of goodwill work (4.5h).', 'Late client inputs moved delivery dates by 6 days in total.', 'Kaveri Foods has needed change orders or extra rounds on most of their projects. Scope their next project more tightly.', 'Recovered from change orders in the last 12 months: ₹5,000.00.', 'Recovered from change orders in the last 12 months: ₹5,000.00, ₹2,000.00 of it this month.'];
  // The wording above is lib/insights.ts's own: every fixed part of each notice is still there.
  for (const n of notices) assert.ok(n.replace('Kaveri Foods', '').split(/[₹\d.,]+/).map(x => x.trim()).filter(x => x.length > 12).every(x => src.includes(x.replace(/^[;:] ?/, '')) || x.split(/[;:(]/).every(y => src.includes(y.trim()))), n);
  assert.equal((src.match(/(?:\bo|out\.observations)\.push\(/g) ?? []).length, 7, 'a new notice needs its words here');
  assert.deepEqual(missing([...lines.filter(Boolean), ...notices], ['Kaveri Foods']), []);
});

test('the built-in starts don’t set off the clarity check’s own “more than one” warning', () => {
  for (const v of UNIVERSAL_VERTICALS) {
    const s = buildUniversalScope({verticalId: v.id, subject: '', partyName: '', yourName: '', amount: 1000, advancePct: 0, currency: 'INR', enabledSafeguardIds: []});
    assert.ok(!/&/.test(s.items[0].title), v.workName);
    assert.ok(!lintScope(s).issues.some(f => f.rule === 'missing-quantity'), v.workName);
  }
});
