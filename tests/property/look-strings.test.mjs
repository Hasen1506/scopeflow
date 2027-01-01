// The new look and the next step say the same things in every language the owner's side has.
import '../../lib/i18n/ar-app.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
const {LOOK_STRINGS} = await import('../../lib/i18n/look-strings.ts');
const {NEXT_STRINGS, sayNext, sayButton} = await import('../../lib/i18n/next-strings.ts');
const {nextStep} = await import('../../lib/stage.ts');

const holes = s => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
const src = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const all = dir => readdirSync(new URL('../../' + dir, import.meta.url), {recursive: true}).filter(f => /\.tsx?$/.test(f)).map(f => src(dir + '/' + f)).join('\n');

test('every word of the new look exists in every language, with the same blanks to fill', () => {
  const en = LOOK_STRINGS.en;
  for (const lang of ['hi', 'ta', 'ar']) {
    assert.deepEqual(Object.keys(LOOK_STRINGS[lang]).sort(), Object.keys(en).sort(), lang);
    for (const [k, line] of Object.entries(en)) if (typeof line === 'string') {
      assert.deepEqual([...new Set(holes(LOOK_STRINGS[lang][k]))], [...new Set(holes(line))], `${lang}.${k}`);
      assert.notEqual(LOOK_STRINGS[lang][k].trim(), '', `${lang}.${k}`);
    }
  }
});
test('no word of the new look is left over', () => {
  const used = all('app');
  assert.deepEqual(Object.keys(LOOK_STRINGS.en).filter(k => !new RegExp('\\.' + k + '\\b').test(used)), []);
});

const SITUATIONS = [
  {saved: false}, {saved: true, archived: true}, {saved: true, status: 'pending'}, {saved: true, status: 'pending', revoked: true}, {saved: true, status: 'changes_requested', said: 'Add the logo'},
  {saved: true, status: 'approved'}, {saved: true, status: 'approved', youPay: true}, {saved: true, status: 'approved', paidInFull: true}, {saved: true, status: 'approved', pendingChanges: 1},
  {saved: true, status: 'approved', claimed: '₹5,000.00'}, {saved: true, status: 'approved', deliveryObjected: true}, {saved: true, status: 'approved', paymentMissing: true}, {saved: true, status: 'approved', openRequests: 2},
  {saved: true, status: 'approved', noPayDetails: true}, {saved: true, status: 'approved', toSign: ['Director', 'Accounts']}, {saved: true, status: 'pending', inForce: 2},
];
test('the next step is said in the owner’s language in every situation, with nothing left out', () => {
  const seen = new Set();
  for (const i of SITUATIONS) {
    const next = nextStep({...i, client: 'Meena'}); seen.add(next.id);
    assert.deepEqual([sayNext(next, 'en').title, sayNext(next, 'en').detail], [next.title, next.detail], 'English is lib/stage.ts itself');
    for (const lang of ['hi', 'ta', 'ar']) {
      const {title, detail} = sayNext(next, lang), text = title + ' ' + detail;
      assert.doesNotMatch(text, /\{\w+\}|undefined/, `${lang} ${next.id}`);
      assert.match(text, {hi: /[\u0900-\u097f]/, ta: /[\u0b80-\u0bff]/, ar: /[\u0600-\u06ff]/}[lang]);
      if (next.title.includes('Meena')) assert.ok(text.includes('Meena'), `${lang} ${next.id} names the client`);
      if (i.claimed) assert.ok(text.includes(i.claimed));
      if (i.said) assert.ok(text.includes(i.said));
      if (i.inForce) assert.ok(text.includes('2'), 'which version still stands');
      if (i.toSign) assert.ok(text.includes('Director, Accounts'));
    }
  }
  assert.deepEqual([...seen].sort(), Object.keys(NEXT_STRINGS.hi.steps).sort(), 'the situations above cover every text');
});
test('every button of the next step has its words', () => {
  const buttons = [...src('app/workspace/next-actions.tsx').matchAll(/<Say en="([^"]+)"/g)].map(m => m[1]);
  assert.ok(buttons.length > 12);
  for (const lang of ['hi', 'ta', 'ar']) for (const b of buttons) assert.notEqual(sayButton(b, lang, {role: 'Director'}), sayButton(b, 'en', {role: 'Director'}), `${lang}: ${b}`);
});
