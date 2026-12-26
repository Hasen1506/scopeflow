// "Is this covered?" worked by hand. The costly mistake is telling a freelancer that new work is already included.
import test from 'node:test';
import assert from 'node:assert/strict';
import {checkRequest} from '../../lib/check.ts';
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

test('when it is not clear, it says so and does not call it included', () => {
  assert.equal(ask('I need a file for the shop sign with the logo', LOGO).verdict, 'ambiguous');
});
