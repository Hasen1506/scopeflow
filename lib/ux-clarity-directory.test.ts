import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scopeFieldCopy } from './editor';
import { applySmartFix, issueTargetField, lintScope } from './lint';
import { extractAdvisorPatch, mergeDraftPatch, summarizeScopeForAdvisor } from './advisor-patch';
import {
  harvestContactsFromCollections,
  removeDirectoryContact,
  searchDirectoryContacts,
  upsertDirectoryContact,
  type SavedContact,
} from './contacts-directory';
import { blank, scopeSchema, type Scope } from './scope';
import { exampleCollection } from '../tests/support/example-events';
import { fxLine, inFx } from './money';
import { buildUniversalScope } from './universal-verticals';
import { getAppStrings } from './i18n/app-strings';

const baseScope = (over: Partial<Scope> = {}): Scope => ({
  ...blank,
  title: 'Test agreement',
  client: 'Test Counterparty',
  deliverables: 'Main deliverable',
  items: [{ id: 'i1', title: 'Main deliverable', qty: 1, unit: '', price: 50000, acceptance: '' }],
  fee: 50000,
  currency: 'INR',
  revisions: 2,
  due: '2026-12-20',
  exclusions: '',
  notes: '',
  ...over,
});

test('scopeFieldCopy returns distinct vertical-specific Done-when placeholders across domains', () => {
  const catering = scopeFieldCopy(baseScope({ title: 'Eashwaren–Apurva Wedding — Saffron Kitchen Catering' }));
  const photo = scopeFieldCopy(baseScope({ title: 'Wedding Candid Photography & Highlight Film' }));
  const rental = scopeFieldCopy(baseScope({ title: '2BHK Flat Security Deposit & Move-In' }));
  const reno = scopeFieldCopy(baseScope({ title: 'Modular Kitchen & Wardrobes Renovation' }));
  const movers = scopeFieldCopy(baseScope({ title: 'Intercity Packers & Movers Relocation' }));
  const vehicle = scopeFieldCopy(baseScope({ title: 'Used Car Sale & RC Transfer' }));
  const loan = scopeFieldCopy(baseScope({ title: 'Personal Loan & Repayment Schedule' }));
  const project = scopeFieldCopy(baseScope({ title: 'Marketing Website Redesign' }));

  assert.match(catering.acceptancePlaceholder, /buffet|plate/i);
  assert.match(photo.acceptancePlaceholder, /gallery|30 days/i);
  assert.match(rental.acceptancePlaceholder, /meter|photo/i);
  assert.match(reno.acceptancePlaceholder, /brand|snag/i);
  assert.match(movers.acceptancePlaceholder, /cartons|post-load/i);
  assert.match(vehicle.acceptancePlaceholder, /rc|challans/i);
  assert.match(loan.acceptancePlaceholder, /utr|repayment/i);
  assert.match(project.acceptancePlaceholder, /figma|staging/i);

  const uniquePlaceholders = new Set([
    catering.acceptancePlaceholder,
    photo.acceptancePlaceholder,
    rental.acceptancePlaceholder,
    reno.acceptancePlaceholder,
    movers.acceptancePlaceholder,
    vehicle.acceptancePlaceholder,
    loan.acceptancePlaceholder,
    project.acceptancePlaceholder,
  ]);
  assert.equal(uniquePlaceholders.size, 8);
});

test('lintScope payment-terms does not falsely warn when payment_terms or milestones are set', () => {
  const withPaymentTerms = baseScope({ payment_terms: '50% upfront, 50% on delivery', notes: 'Setup complete 2 hrs prior.' });
  const r1 = lintScope(withPaymentTerms, '2026-12-01');
  assert.ok(!r1.issues.some((i) => i.rule === 'payment-terms'));

  const withMilestones = baseScope({
    milestones: [
      { id: 'm1', title: 'Advance', pct: 40, due: '' },
      { id: 'm2', title: 'Final', pct: 60, due: '' },
    ],
    notes: 'Setup complete 2 hrs prior.',
  });
  const r2 = lintScope(withMilestones, '2026-12-01');
  assert.ok(!r2.issues.some((i) => i.rule === 'payment-terms'));
});

test('applySmartFix resolves catering category-exclusions, no-acceptance, payment-terms, round-definition, and improves score', () => {
  let draft = baseScope({
    title: 'Eashwaren–Apurva Wedding — Reception Catering',
    items: [{ id: 'i1', title: 'Reception dinner buffet for 250 guests', qty: 250, unit: 'plates', price: 212500, acceptance: '' }],
    fee: 200000,
  });

  const before = lintScope(draft, '2026-12-01');
  assert.ok(before.issues.some((i) => i.rule === 'category-exclusions'));
  assert.ok(before.issues.some((i) => i.rule === 'no-acceptance'));
  assert.ok(before.issues.some((i) => i.rule === 'payment-terms'));
  assert.ok(before.issues.some((i) => i.rule === 'fee-mismatch'));

  for (const issue of before.issues) {
    const fixed = applySmartFix(draft, issue);
    if (fixed) draft = fixed.next;
  }

  const after = lintScope(draft, '2026-12-01');
  assert.ok(after.score > before.score, `Expected score to improve (${before.score} -> ${after.score})`);
  assert.equal(draft.fee, 212500);
  assert.ok(draft.items![0].acceptance.length > 10);
  assert.ok(!after.issues.some((i) => i.rule === 'no-acceptance'));
  assert.ok(!after.issues.some((i) => i.rule === 'payment-terms'));
  assert.ok(!after.issues.some((i) => i.rule === 'category-exclusions'));
  assert.equal(issueTargetField({ rule: 'payment-terms', severity: 'info', field: 'payment_terms', message: '' }), 'payment_terms');
});

test('extractAdvisorPatch and mergeDraftPatch handle full agreements and avoid deposit_pct + milestones conflict', () => {
  const reply = [
    'Here is a tightened catering agreement ready to apply:',
    '- Added +10% plate buffer and setup deadline.',
    '',
    '```contractlock-patch',
    JSON.stringify({
      title: 'Wedding Reception Catering',
      client: 'Saffron Kitchen Catering',
      fee: 212500,
      currency: 'INR',
      revisions: 2,
      payment_terms: '25% advance, 75% on service completion',
      append_notes: 'Extra plates up to +10% billed at ₹850/plate.',
      exclusions: 'Venue electricity and valet parking.',
      items: [
        { title: 'Reception buffet', qty: 250, unit: 'plates', price: 212500, acceptance: 'Ready 45 mins prior' },
      ],
      milestones: [
        { title: 'Booking advance', pct: 25, due: 'On sign-off' },
        { title: 'Event completion', pct: 75, due: 'Event night' },
      ],
    }),
    '```',
  ].join('\n');

  const { cleanMarkdown, patch, summary } = extractAdvisorPatch(reply);
  assert.ok(!cleanMarkdown.includes('contractlock-patch'));
  assert.ok(patch !== null);
  assert.ok(summary.includes('Title'));
  assert.ok(summary.includes('1 deliverable'));

  const starting = baseScope({ deposit_pct: 30, notes: 'Menu tasting complete.' });
  const merged = mergeDraftPatch(starting, patch!);
  assert.equal(merged.deposit_pct, undefined, 'milestones must clear deposit_pct to satisfy scopeSchema');
  assert.equal(merged.milestones?.length, 2);
  assert.match(merged.notes, /Menu tasting complete/);
  assert.match(merged.notes, /Extra plates up to \+10%/);

  const parsed = scopeSchema.safeParse(merged);
  assert.ok(parsed.success, `Merged draft must pass scopeSchema: ${parsed.success ? '' : JSON.stringify(parsed.error.issues)}`);

  const ctx = summarizeScopeForAdvisor(merged);
  assert.match(ctx, /ACTIVE EDITOR DRAFT:/);
  assert.match(ctx, /Saffron Kitchen Catering/);
});

test('contacts-directory supports upsert deduplication, search, removal, and collection harvesting', () => {
  let list: SavedContact[] = [];
  list = upsertDirectoryContact(list, {
    name: 'Saffron Kitchen Catering',
    contactPerson: 'Rajesh Nair',
    category: 'catering',
    phone: '+91 98401 22110',
    email: 'rajesh@saffron.in',
    city: 'Chennai',
  });
  assert.equal(list.length, 1);
  assert.equal(list[0].usageCount, 1);

  // Upserting same vendor with same phone updates instead of duplicating
  list = upsertDirectoryContact(list, {
    name: 'saffron kitchen catering',
    phone: '9840122110',
    defaultTerms: '+10% buffer at same rate',
  });
  assert.equal(list.length, 1);
  assert.equal(list[0].usageCount, 2);
  assert.equal(list[0].defaultTerms, '+10% buffer at same rate');

  // Harvest from wedding blueprint adds remaining vendors without duplicating Saffron Kitchen
  const wedding = exampleCollection('marriage');
  const harvested = harvestContactsFromCollections(list, [wedding]);
  assert.ok(harvested.length >= wedding.vendors.length);

  const matches = searchDirectoryContacts(harvested, 'chennai');
  assert.ok(matches.length >= 1);

  const removed = removeDirectoryContact(harvested, list[0].id);
  assert.equal(removed.length, harvested.length - 1);
});

test('inFx and fxLine handle NaN, zero, and negative manual rates without throwing', () => {
  assert.equal(inFx({ currency: 'INR', fx: { currency: 'USD', rate: NaN, as_of: '2026-12-04', source: 'Agreed rate' } }, 28000), null);
  assert.equal(fxLine({ currency: 'INR', fx: { currency: 'USD', rate: NaN, as_of: '2026-12-04', source: 'Agreed rate' } }, 28000), '');
  assert.equal(inFx({ currency: 'INR', fx: { currency: 'USD', rate: 0, as_of: '2026-12-04', source: 'Agreed rate' } }, 28000), null);
  assert.equal(inFx({ currency: 'INR', fx: { currency: 'USD', rate: -1, as_of: '2026-12-04', source: 'Agreed rate' } }, 28000), null);
  const valid = inFx({ currency: 'INR', fx: { currency: 'USD', rate: 0.0117, as_of: '2026-12-04', source: 'Agreed rate' } }, 28000);
  assert.ok(valid && valid.currency === 'USD' && valid.amount > 300);
});

test('lintScope surfaces Packers & Movers traps in the editor and applySmartFix resolves each safeguard', () => {
  let movers = buildUniversalScope({
    verticalId: 'packers-movers',
    rawText: '2BHK shifting Bengaluru to Hyderabad ₹28,000',
    currency: 'INR',
    amount: 28000,
    advancePct: 30,
    partyName: 'SafeWay Movers',
    yourName: 'Customer',
    subject: '2BHK Household Shifting (Bengaluru to Hyderabad)',
    date: '2026-12-20',
    enabledSafeguardIds: [],
  });
  const before = lintScope(movers, '2026-12-04');
  const trapsBefore = before.issues.filter((i) => i.rule === 'vertical-trap');
  assert.ok(trapsBefore.length >= 2, `Expected Packers & Movers traps to appear in editor lint, got ${trapsBefore.length}`);

  for (const trapIssue of trapsBefore) {
    const fixed = applySmartFix(movers, trapIssue);
    assert.ok(fixed, `Expected 1-click Address fix for ${trapIssue.message}`);
    movers = fixed!.next;
  }
  const after = lintScope(movers, '2026-12-04');
  const trapsAfter = after.issues.filter((i) => i.rule === 'vertical-trap');
  assert.equal(trapsAfter.length, 0, 'All addressed vertical traps should clear immediately');
  assert.ok(after.score > before.score, `Score should improve (${before.score} -> ${after.score})`);
});

test('Tamil and Hindi strings include concise nav labels and editor chrome translations', () => {
  for (const lang of ['en', 'ta', 'hi'] as const) {
    const s = getAppStrings(lang);
    for (const word of [s.nav.projects, s.nav.templates, s.nav.tools, s.nav.account]) assert.ok(word.length <= 16, `${lang} nav label should stay concise: ${word}`);
    assert.equal(s.nav.toolLinks.length, 6); assert.equal(s.nav.accountLinks.length, 3);
    assert.ok(s.nav.vault.length <= 14, `${lang} vault nav label should stay concise: ${s.nav.vault}`);
    assert.ok(s.editor.fullWidthEdit.length > 0 && s.editor.testReviewLink.length > 0 && s.editor.liveSheet.length > 0);
  }
});
