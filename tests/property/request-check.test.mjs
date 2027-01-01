// "Is this covered?" worked by hand. The costly mistake is telling a freelancer that new work is already included.
import test from 'node:test';
import assert from 'node:assert/strict';
import {checkRequest, shortTitle} from '../../lib/check.ts';
import {blank} from '../../lib/scope.ts';

const item = (id, title, qty = 1, unit = '') => ({id, title, qty, unit, price: null, acceptance: ''});
const ask = (message, items, exclusions = '') => checkRequest(message, {...blank, exclusions}, {items, revisions_allowed: 2, revisions_used: 0, currency: 'INR'});
const LOGO = [item('a', 'Logo and brand colours, 2 concepts')], SITE = [item('a', 'Website', 5, 'pages'), item('b', 'Contact form')];

test('something new that only mentions an agreed deliverable is not covered', () => {
  for (const [message, items, title] of [
    ['Can you also make a visiting card with the logo?', LOGO, /visiting card/i],
    ['Please design a letterhead using the logo', LOGO, /letterhead/i],
    ['could you create some stickers for the website launch', SITE, /stickers/i],
    ['Add an online booking system to the website', SITE, /booking/i],
  ]) {
    const r = ask(message, items);
    assert.equal(r.verdict, 'out_of_scope', message + ' → ' + r.verdict);
    assert.match(r.reasons[0], title); assert.match(r.change_order.add_items[0].title, title);
    assert.doesNotMatch(r.change_order.add_items[0].title, /^Additional/); assert.doesNotMatch(r.reply, /part of what we agreed/);
  }
});

test('asking for the agreed thing itself, or giving feedback on it, reads as before', () => {
  assert.equal(ask('Please send the logo in PNG', LOGO).verdict, 'in_scope');
  assert.equal(ask('When can we see the contact form?', SITE).verdict, 'in_scope');
  assert.equal(ask('Can you make the logo bigger?', LOGO).verdict, 'revision');
  assert.equal(ask('Make the header blue on the website', SITE).verdict, 'in_scope');
  assert.equal(ask('We need another logo for the second shop', LOGO).verdict, 'out_of_scope');
  assert.equal(ask('Can you also print the logo on shirts?', LOGO, 'Printing').verdict, 'out_of_scope');
});

// NL-45: found by clicking through the Hindi panels. "Design" in "the label design" is a name, not an order.
test('a question about the agreed work is not a request for something new', () => {
  const LABEL = [item('a', 'Label design'), item('b', 'Shop build')];
  for (const m of ['When is the label design ready?', 'How is the label design coming along?', 'Is the design finished? The label is urgent', 'Has the shop build started yet?']) {
    const r = ask(m, LABEL);
    assert.equal(r.verdict, 'in_scope', m + ' → ' + r.reasons[0]); assert.equal(r.change_order, null);
  }
  // Still an order, wherever it stands in the message.
  for (const m of ['Hi Asha design a poster with the label', 'Please design a poster with the label', 'While the label is printing build a small website']) assert.equal(ask(m, LABEL).verdict, 'out_of_scope', m);
});

test('when it is not clear, it says so and does not call it included', () => {
  assert.equal(ask('I need a file for the shop sign with the logo', LOGO).verdict, 'ambiguous');
});

// NL-34, NL-35: found by clicking through the app as different people.
test('one more of something counted is new work, without the word "another"', () => {
  const POSTERS = [item('a', 'Three posters')];
  for (const m of ['Can you add a fourth poster?', 'We also need a 4th poster please']) {
    const r = ask(m, POSTERS);
    assert.equal(r.verdict, 'out_of_scope', m);
    assert.match(r.change_order.add_items[0].title, /(fourth|4th) poster/i);
    assert.doesNotMatch(r.change_order.add_items[0].title, /three posters/i, 'it must not promise three more');
  }
  assert.equal(ask('Please send the third poster', [item('a', 'Three posters')]).verdict, 'in_scope');
});
test('a request in another script keeps its own words as the title', () => {
  for (const m of ['दो और पोस्टर बना दीजिए। धन्यवाद।', 'இன்னும் இரண்டு போஸ்டர் வேண்டும்.', '请再做两张海报'])
assert.ok(m.startsWith(shortTitle(m).replace(/…$/, '')), m + ' → ' + shortTitle(m));
});
test('a drafted reply never claims that something was sent', () => {
  for (const message of ['Please add a website too', 'Could you also do the packaging?', 'One more round of changes please']) assert.doesNotMatch(ask(message, []).reply, /I.ve sent/, message);
});
