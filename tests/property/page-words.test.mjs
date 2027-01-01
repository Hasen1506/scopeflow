// The pages around the workspace (settings, plans, templates, verify, help, sign-in): every sentence has its translations
// with the same blanks, none is left over, and what the shared lists and the record checker answer in English is known.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
const {PAGES, PAGE_SAID} = await import('../../lib/i18n/page-strings.ts');
const {WORK, SAID} = await import('../../lib/i18n/work-strings.ts');
const {sayText} = await import('../../lib/i18n/work.ts');
const AR = await import('../../lib/i18n/ar-pages.ts'), ARW = await import('../../lib/i18n/ar-work.ts');
const bookOf = lang => lang === 'ar' ? {WORK: {...ARW.WORK, ...AR.PAGES}, SAID: {...ARW.SAID, ...AR.PAGE_SAID}} : {WORK: {...WORK, ...PAGES}, SAID: {...SAID, ...PAGE_SAID}};
const SCRIPT = [/\p{Script=Devanagari}/u, /\p{Script=Tamil}/u, /\p{Script=Arabic}/u], holes = s => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort();
const read = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const files = readdirSync(new URL('../../app', import.meta.url), {recursive: true}).filter(f => /\.tsx?$/.test(f)).map(f => ({f, src: read('app/' + f)}));
const unknown = lines => [...new Set(lines)].filter(Boolean).flatMap(x => ['hi', 'ta', 'ar'].filter(lang => sayText(bookOf(lang), lang, x) === x).map(lang => `${lang} does not know: ${x}`));
/** Names that are the same in every language. */
const NAMES = /^(Pro|TDS|PDF|API|GSTIN|UPI|UPI ID|MSMED|SHA-256: \{\w+\})$/;

test('every sentence of the pages is there in Hindi, Tamil and Arabic, with the same blanks', () => {
  for (const [key, words] of [...Object.entries(PAGES).map(([k, p]) => [k, [...p, AR.PAGES[k]]]), ...Object.entries(PAGE_SAID).map(([k, p]) => [k, [...p, AR.PAGE_SAID[k]]])]) words.forEach((line, i) => {
    assert.ok(line.trim(), key); assert.deepEqual(holes(line), holes(key), `${['hi', 'ta', 'ar'][i]}: ${key}`);
    if (/\p{L}{3}/u.test(key.replace(/\{\w+\}/g, '')) && !NAMES.test(key)) assert.match(line, SCRIPT[i], key);
  });
});

test('no sentence is left over once the pages stop using it, and none is kept twice', () => {
  const code = files.filter(x => /usePages|PageWords|page-words/.test(x.src)).map(x => x.src).join('\n');
  assert.deepEqual(Object.keys(PAGES).filter(k => !code.includes(`'${k.replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`)), []);
  assert.deepEqual(Object.keys(PAGES).filter(k => k in WORK), [], 'the workspace already has these');
  assert.deepEqual(Object.keys(PAGE_SAID).filter(k => k in SAID), [], 'the shared rules already have these');
});

test('no plain English is left in the pages around the workspace', () => {
  // The legal pages and ContractLock's own tax invoices stay in English on purpose; /setup is the operator's.
  const PAGE = /^(not-found|(about|account|auth|connect|contact|msme-interest|onboarding|payment-return|plans(?!\/invoices)|reviewer-guide|share|support|templates|verify)\/)/;
  const left = files.filter(x => PAGE.test(x.f)).flatMap(x => [...x.src.matchAll(/>([^<>{}]*[A-Za-z]{3,} [a-z]{2,}[^<>{}=;()]*)</g)].map(m => `${x.f}: ${m[1].trim()}`));
  assert.deepEqual(left, []);
});

test('what the plans, the modes, the guided packs and the rules say is known in every language', async () => {
  const lib = f => import('../../lib/' + f + '.ts');
  const [modes, packs, shield, plans, templates, gstin, vpa, theme] = await Promise.all(['mode-core', 'protection-packs', 'legal-shield', 'plans', 'templates', 'gstin', 'vpa', 'theme'].map(lib));
  const money = n => `₹${n}`;
  const cards = [...plans.planCards('INR', money), ...plans.planCards('USD', money)];
  assert.deepEqual(unknown([
    ...Object.values(modes.MODE_LABEL), ...Object.values(modes.MODE_BLURB), ...modes.FEATURES.flatMap(f => [f.title, f.description, f.group]).filter(x => !NAMES.test(x)), modes.DATA_RESIDENCY_NOTE,
    ...packs.GUIDED_PACKS.flatMap(p => [p.title, p.subtitle, p.subjectLabel, p.subjectPlaceholder, p.partyLabel, p.partyPlaceholder, p.amountLabel, p.extraLabel, p.extraPlaceholder, p.lowFrictionTip]), ...shield.JURISDICTIONS.map(j => j.label),
    ...cards.flatMap(c => [c.blurb, ...c.lines, ...c.soon, c.yearly, c.per]), ...plans.ALL_PLANS_INCLUDE, ...templates.templates.flatMap(t => [t.pack]),
    ...['33', 'x', '99AAPFU0939F1ZV'].map(g => gstin.checkGstin(g, '27')).filter(g => !g.ok).map(g => g.message), vpa.VPA_MESSAGE,
    ...['#101010', '#fafafa', '#808080', '#1f6feb', '#ffcc00'].map(theme.shadeNote ?? (() => '')),
  ]), []);
});

test('everything the record checker can answer is known in every language', () => {
  const src = read('public/contractlock-verify.mjs');
  // Each answer of the checker with sample figures in its blanks; a new one that is not in the book fails here.
  const fill = s => s.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, x => /answer/.test(x) ? 'approved' : /ring\.size/.test(x) ? 'the 2 keys' : / \? '[^']*' : '([^']*)'/.test(x) ? / \? '[^']*' : '([^']*)'/.exec(x)[1] : '7');
  const plain = [...src.matchAll(/'(?:pass|fail|warn)', '([A-Z][^']+)'/g)].map(m => m[1]), names = [...src.matchAll(/(?:add|seal)\('([A-Z][^']+)'/g)].map(m => m[1]);
  const broken = [...src.matchAll(/broken = `\$\{at\}([^`]+)`/g)].map(m => 'Entry 7' + fill(m[1])), made = [...src.matchAll(/(?:'(?:pass|fail|warn)'|worst|c\.signature\)|v2|own|'valid'), `([^`]+)`/g)].map(m => fill(m[1]));
  assert.ok(plain.length > 25 && names.length > 25 && broken.length > 4 && made.length > 10, [plain.length, names.length, broken.length, made.length].join());
  assert.deepEqual(unknown([...plain, ...names, ...broken, ...made]).filter(x => !/“|already existed/.test(x)), []);
  assert.deepEqual(unknown(['2027-01-02T10:00:00Z: entry 3 already existed, signed by the holder of the certificate “DigiCert”. Not checked here: that this certificate belongs to a real authority. For that: openssl ts -verify -digest 00 -in token.tst -token_in -CAfile <authority CA>.', '1 entry in an unbroken chain, each one sealed.', '1 private entry is in the chain by fingerprint only.', '1 private note by the creator is in the chain by fingerprint only.', 'Sealed at 1 entry on 7.', 'Sealed at 1 entry on 7, so none can be dropped from this copy.', 'Sealed on 7 with 1 entry, 1 countersignature and 1 timestamp, so none can be dropped from this copy.', 'Checked with the key you supplied.', 'Timestamp by digicert.com', 'Countersignature (Finance)']), []);
});
