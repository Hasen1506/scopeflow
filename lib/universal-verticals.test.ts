import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UNIVERSAL_VERTICALS,
  buildUniversalScope,
  classifyVertical,
  evaluateDeal,
  verticalById,
} from './universal-verticals';
import {extractDealLocally, parseMoneyFromText} from './deal-extractor';

test('universal verticals catalog covers 14 distinct real-world verticals', () => {
  assert.equal(UNIVERSAL_VERTICALS.length, 14);
  const ids = new Set(UNIVERSAL_VERTICALS.map((v) => v.id));
  assert.equal(ids.size, 14);
  for (const v of UNIVERSAL_VERTICALS) {
    assert.ok(v.traps.length >= 2, `${v.id} has at least 2 domain traps`);
    assert.ok(v.defaultDeal.sampleMessyQuote.length > 30, `${v.id} has realistic messy sample quote`);
  }
});

test('classifyVertical accurately routes messy quotes across diverse verticals', () => {
  assert.equal(
    classifyVertical('Quote is Rs 34,000 for 2BHK shifting packers and movers, final weight after loading'),
    'packers-movers',
  );
  assert.equal(
    classifyVertical('Bro send Rs 1,20,000 on UPI today, I will repay the loan as soon as bonus comes'),
    'personal-loans-iou',
  );
  assert.equal(
    classifyVertical('Used 2021 Hyundai Creta car sold as-is, pending challan and RC transfer buyer responsibility'),
    'used-vehicles-resale',
  );
  assert.equal(
    classifyVertical('Let us split equity 50-50 from day one as co-founders with no vesting cliff'),
    'cofounders-collabs',
  );
  assert.equal(
    classifyVertical('Dental implant package Rs 92,000 strictly non-refundable, scans and consumables extra'),
    'healthcare-wellness',
  );
});

test('evaluateDeal flags traps and lowers financial exposure when safeguards are enabled', () => {
  const movers = verticalById('packers-movers');
  const baseInput = {
    verticalId: 'packers-movers' as const,
    rawText: movers.defaultDeal.sampleMessyQuote,
    currency: 'INR' as const,
    amount: 40000,
    advancePct: 25,
    partyName: 'SwiftLine Movers',
    yourName: 'Aarav',
    subject: '2BHK Relocation',
    date: '2026-12-10',
    enabledSafeguardIds: [] as string[],
  };

  const unprotected = evaluateDeal(baseInput);
  assert.ok(unprotected.activeRiskCount >= 2, 'detects multiple packers & movers traps');
  assert.ok(unprotected.moneyAtRisk > 0, 'calculates positive money at risk');
  assert.equal(unprotected.moneyProtected, 0);

  const allSafeguardIds = movers.traps.map((t) => t.safeguardId);
  const protectedDeal = evaluateDeal({...baseInput, enabledSafeguardIds: allSafeguardIds});
  assert.equal(protectedDeal.activeRiskCount, 0, 'all triggered traps mitigated');
  assert.equal(protectedDeal.moneyAtRisk, 0);
  assert.ok(protectedDeal.moneyProtected > 0);
  assert.equal(protectedDeal.riskBand, 'Low');
  assert.match(protectedDeal.whatsappSoftConfirm, /SwiftLine Movers/);
  assert.match(protectedDeal.whatsappSoftConfirm, /₹40,000/);

  const scope = buildUniversalScope({...baseInput, enabledSafeguardIds: allSafeguardIds});
  assert.equal(scope.fee, 40000);
  assert.equal(scope.client, 'SwiftLine Movers');
  assert.ok((scope.items ?? []).length >= 3);
});

test('extractDealLocally parses lakh, INR, USD, advance percentage, phone, and UTR', () => {
  assert.deepEqual(parseMoneyFromText('Total estimate Rs 6.8L for modular kitchen'), {
    currency: 'INR',
    amount: 680000,
  });
  assert.deepEqual(parseMoneyFromText('Deposit $2,800 due before move-in'), {
    currency: 'USD',
    amount: 2800,
  });

  const parsed = extractDealLocally(
    'Vendor: Royal Saffron Catering. Confirmed 300 plates at Rs 3,60,000 with 50% advance. Paid via UTR9876543210AB. Contact +91 9876543210 on 2026-12-15.',
  );
  assert.equal(parsed.verticalId, 'weddings-events');
  assert.equal(parsed.amount, 360000);
  assert.equal(parsed.advancePct, 50);
  assert.equal(parsed.utr, 'UTR9876543210AB'.replace(/^UTR/, ''));
  assert.equal(parsed.date, '2026-12-15');
  assert.match(parsed.phone, /9876543210/);
});
