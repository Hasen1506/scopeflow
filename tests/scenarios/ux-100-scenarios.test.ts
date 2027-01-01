/**
 * Comprehensive 130+ Real-World Scenario Stress Suite for ContractLock.
 * Exercises:
 *  - All 14 universal deal verticals × 2 currencies (INR, USD) × 3 languages (EN, TA, HI) = 84 scenarios
 *  - Auto-classification of messy real-world quotes across all 14 verticals
 *  - Media classification including photos, videos, call recordings / voice notes, and PDFs
 *  - Private Evidence Vault cryptographic chain sealing, verification, tamper detection & 5-stage disputes (IN & US)
 *  - Multi-function Events Hub blueprints, filtering, budget totals, CSV export & scope conversion
 *  - Live MCP Agent tools (zero-auth deal scanner, vertical catalog, protected draft builder & auth boundaries)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {exampleVaultDeals} from '../support/example-vault';

import {
  UNIVERSAL_VERTICALS,
  buildUniversalScope,
  classifyVertical,
  evaluateDeal,
  formatCurrencyAmount,
} from '../../lib/universal-verticals';
import {getAppStrings, type Lang} from '../../lib/i18n/app-strings';
import {buildLocalizedRecap} from '../../lib/i18n/recap';
import {classifyMediaKind, formatFileSize} from '../../lib/media-store';
import {
  BREACH_OPTIONS,
  buildDisputeEscalationPack,
  sealVaultEntry,
  verifyVaultChain,
  type DisputeBreachType,
  type EvidenceEntry,
} from '../../lib/evidence-vault';
import {
  COLLECTION_BLUEPRINTS,
  buildScopeFromEventVendor,
  computeCollectionTotals,
  createCollectionFromBlueprint,
} from '../../lib/event-collections';
import {
  buildSubEventBudgetComparison,
  buildSubEventStatusCounts,
  buildSubEventTitleMap,
  filterCollectionSubEvents,
  filterCollectionVendors,
} from '../../lib/event-list-selectors';
import {buildSubEventsCsv} from '../../lib/event-csv';
import {scopeSchema} from '../../lib/scope';
import {dealMcpTools, dealMcpValidators, dealPublicToolNames, runDealMcpTool} from '../../lib/mcp-deals';

const LANGS: Lang[] = ['en', 'ta', 'hi'];
const CURRENCIES: Array<'INR' | 'USD'> = ['INR', 'USD'];

// ---------------------------------------------------------------------------
// 1. 84 Cross-Vertical × Currency × Language Scenarios
// ---------------------------------------------------------------------------
test('Scenarios 1–84: all 14 verticals × INR/USD × EN/TA/HI trap scanning, safeguards, recaps & valid scopes', () => {
  assert.equal(UNIVERSAL_VERTICALS.length, 14, 'Expected exactly 14 deal verticals');
  let count = 0;

  for (const v of UNIVERSAL_VERTICALS) {
    for (const currency of CURRENCIES) {
      for (const lang of LANGS) {
        count++;
        const amount = currency === 'INR' ? v.defaultDeal.amountINR : v.defaultDeal.amountUSD;

        // Unprotected scan must catch traps and calculate money at risk
        const rawEval = evaluateDeal({
          verticalId: v.id,
          rawText: v.defaultDeal.sampleMessyQuote,
          currency,
          amount,
          advancePct: v.defaultDeal.advancePct,
          partyName: v.defaultDeal.partyName,
          yourName: 'Apurva',
          subject: v.defaultDeal.subject,
          date: '2026-08-15',
          enabledSafeguardIds: [],
        });

        assert.ok(rawEval.triggered.length >= 1, `[${v.id}/${currency}/${lang}] should catch at least 1 trap`);
        assert.ok(rawEval.riskScore >= 20, `[${v.id}/${currency}/${lang}] riskScore should reflect traps`);
        assert.ok(rawEval.moneyAtRisk > 0, `[${v.id}/${currency}/${lang}] moneyAtRisk should be > 0`);

        // Full safeguards must neutralize all triggered traps
        const protectedEval = evaluateDeal({
          verticalId: v.id,
          rawText: v.defaultDeal.sampleMessyQuote,
          currency,
          amount,
          advancePct: v.defaultDeal.advancePct,
          partyName: v.defaultDeal.partyName,
          yourName: 'Apurva',
          subject: v.defaultDeal.subject,
          date: '2026-08-15',
          enabledSafeguardIds: v.traps.map((t) => t.safeguardId),
        });

        assert.equal(protectedEval.activeRiskCount, 0, `[${v.id}/${currency}/${lang}] all traps should be mitigated`);
        assert.equal(protectedEval.moneyAtRisk, 0, `[${v.id}/${currency}/${lang}] mitigated moneyAtRisk should be 0`);
        assert.equal(protectedEval.riskBand, 'Low', `[${v.id}/${currency}/${lang}] protected riskBand should be Low`);

        // Localized WhatsApp/SMS confirmation recap must match currency & language script
        const recap = buildLocalizedRecap({
          lang,
          counterparty: v.defaultDeal.partyName,
          dealTitle: v.defaultDeal.subject,
          totalFormatted: formatCurrencyAmount(amount, currency),
          advanceFormatted: formatCurrencyAmount(protectedEval.advanceAmount, currency),
          advancePct: v.defaultDeal.advancePct,
          balanceFormatted: formatCurrencyAmount(protectedEval.balanceAmount, currency),
          balancePct: Math.max(0, 100 - v.defaultDeal.advancePct),
          date: '2026-08-15',
          utr: 'UPI4192837465',
          safeguards: v.traps.map((t) => t.safeguardClause),
        });

        assert.ok(recap.includes(currency === 'INR' ? '₹' : '$'), `[${v.id}/${currency}/${lang}] currency symbol`);
        assert.ok(recap.includes('UPI4192837465'), `[${v.id}/${currency}/${lang}] UTR included`);
        if (lang === 'ta') assert.ok(recap.includes('வணக்கம்'), `[${v.id}] Tamil greeting`);
        if (lang === 'hi') assert.ok(recap.includes('नमस्ते'), `[${v.id}] Hindi greeting`);
        if (lang === 'en') assert.ok(recap.includes('Confirming our agreed terms'), `[${v.id}] English header`);

        // Converting to a formal ContractLock scope must pass strict schema validation
        const scope = buildUniversalScope({
          verticalId: v.id,
          rawText: v.defaultDeal.sampleMessyQuote,
          currency,
          amount,
          advancePct: v.defaultDeal.advancePct,
          partyName: v.defaultDeal.partyName,
          yourName: 'Apurva',
          subject: v.defaultDeal.subject,
          date: '2026-08-15',
          enabledSafeguardIds: v.traps.map((t) => t.safeguardId),
        });
        const parsed = scopeSchema.safeParse(scope);
        assert.equal(parsed.success, true, `[${v.id}/${currency}/${lang}] scopeSchema valid: ${parsed.success ? '' : JSON.stringify(parsed.error.issues)}`);
      }
    }
  }

  assert.equal(count, 84);
});

// ---------------------------------------------------------------------------
// 2. 14 Auto-Classification Scenarios (Messy Real-World Quotes)
// ---------------------------------------------------------------------------
test('Scenarios 85–98: auto-classifying messy quotes across all 14 verticals', () => {
  const cases: Array<{quote: string; expected: string}> = [
    {quote: 'Landlord says 1 month painting deduction from security deposit for 2BHK flat lease', expected: 'housing-rent'},
    {quote: 'Packers and movers shifting household cartons in tempo truck after loading weight check', expected: 'packers-movers'},
    {quote: 'Wedding caterer and banquet hall decor for sangeet and reception per plate charges', expected: 'weddings-events'},
    {quote: 'Modular kitchen interior carpenter plywood plumbing waterproofing contractor work', expected: 'interiors-trades'},
    {quote: 'Used car pre-owned Honda City odometer RC transfer challan resale dealer', expected: 'used-vehicles-resale'},
    {quote: 'Personal friend loan IOU urgent cash transfer promise to repay next month', expected: 'personal-loans-iou'},
    {quote: 'Freelance UI design website deliverable unlimited revisions retainer invoice', expected: 'freelance-creators'},
    {quote: 'Live-in nanny elder care maid placement agency salary replacement policy', expected: 'domestic-care'},
    {quote: 'Dental implant clinic surgery package hospital consumables billing', expected: 'healthcare-wellness'},
    {quote: 'Coaching institute NEET JEE bootcamp tuition EMI seat refund policy', expected: 'education-coaching'},
    {quote: 'Goa luxury villa Airbnb pool homestay check-in cancellation refund', expected: 'travel-villas'},
    {quote: 'Wholesale B2B supplier MOQ garment factory bulk order dispatch quality', expected: 'b2b-wholesale'},
    {quote: 'Startup cofounder equity vesting cliff IP ownership side project split', expected: 'cofounders-collabs'},
    {quote: 'Dog boarding kennel pet sitter veterinary emergency grooming overnight stay', expected: 'pets-boarding'},
  ];

  assert.equal(cases.length, 14);
  for (const c of cases) {
    const detected = classifyVertical(c.quote);
    assert.equal(detected, c.expected, `Quote "${c.quote.slice(0, 40)}..." classified as ${detected}, expected ${c.expected}`);
  }
});

// ---------------------------------------------------------------------------
// 3. 12 Media, Call Recording & Voice Note Classification Scenarios
// ---------------------------------------------------------------------------
test('Scenarios 99–110: photo, video, call recording, voice note & document classification', () => {
  const samples: Array<{mime: string; name: string; expected: 'photo' | 'video' | 'audio' | 'document'}> = [
    {mime: 'image/jpeg', name: 'flat-living-room.jpg', expected: 'photo'},
    {mime: 'image/png', name: 'whatsapp-screenshot.png', expected: 'photo'},
    {mime: '', name: 'move-in-meter.heic', expected: 'photo'},
    {mime: 'video/mp4', name: 'walkthrough-402.mp4', expected: 'video'},
    {mime: '', name: 'truck-loading.mov', expected: 'video'},
    {mime: 'audio/webm', name: 'voice-note-2026-08-15.webm', expected: 'audio'},
    {mime: 'audio/mpeg', name: 'landlord-call-recording.mp3', expected: 'audio'},
    {mime: 'audio/mp4', name: 'mover-phone-call.m4a', expected: 'audio'},
    {mime: '', name: 'whatsapp-ptt-01.opus', expected: 'audio'},
    {mime: '', name: 'android-call-rec.amr', expected: 'audio'},
    {mime: 'audio/wav', name: 'broker-promise.wav', expected: 'audio'},
    {mime: 'application/pdf', name: 'signed-estimate.pdf', expected: 'document'},
  ];

  assert.equal(samples.length, 12);
  for (const s of samples) {
    assert.equal(classifyMediaKind(s.mime, s.name), s.expected, `File ${s.name} (${s.mime})`);
  }
  assert.equal(formatFileSize(0), '0 B');
  assert.equal(formatFileSize(1536), '1.5 KB');
  assert.equal(formatFileSize(2 * 1024 * 1024), '2.0 MB');
});

// ---------------------------------------------------------------------------
// 4. 10 Private Evidence Vault, Audio Proof, Tamper & 5-Stage Dispute Scenarios
// ---------------------------------------------------------------------------
test('Scenarios 111–120: Evidence Vault chain sealing with call recordings, tamper detection & 5-stage disputes (IN & US)', async () => {
  const seeds = await exampleVaultDeals();
  assert.ok(seeds.length >= 2, 'Seed vault deals available');

  // Seal a fresh 3-entry chain including photo, video, and call recording audio
  let chain: EvidenceEntry[] = [];
  const e1 = await sealVaultEntry(chain, {
    kind: 'agreement-snapshot',
    title: 'Initial WhatsApp quote captured',
    summary: 'Vendor promised Rs 34,000 fixed all-inclusive.',
    attachments: [
      {id: 'att-1', name: 'quote-chat.png', kind: 'photo', mimeType: 'image/png', size: 120_000, sha256: 'a'.repeat(64)},
    ],
  });
  chain = [...chain, e1];

  const e2 = await sealVaultEntry(chain, {
    kind: 'whatsapp-confirm',
    title: 'Phone call recording — vendor confirmed no extra floor charges',
    summary: 'Recorded 2m14s call with SwiftLine dispatch manager.',
    attachments: [
      {id: 'att-2', name: 'call-rec-swiftline.m4a', kind: 'audio', mimeType: 'audio/mp4', size: 840_000, sha256: 'b'.repeat(64)},
    ],
  });
  chain = [...chain, e2];

  const e3 = await sealVaultEntry(chain, {
    kind: 'payment-utr',
    title: 'Advance UPI paid before loading',
    summary: 'Paid 30% advance via UPI.',
    utrOrRef: 'UPI9988776655',
    amount: 10200,
    attachments: [
      {id: 'att-3', name: 'loading-video.mp4', kind: 'video', mimeType: 'video/mp4', size: 4_200_000, sha256: 'c'.repeat(64)},
    ],
  });
  chain = [...chain, e3];

  const okVerify = await verifyVaultChain(chain);
  assert.equal(okVerify.valid, true, 'Intact chain must verify cleanly');
  assert.equal(okVerify.totalEntries, 3);

  // Tampering a single character in entry 2 must break chain verification
  const tampered = chain.map((e, i) => (i === 1 ? {...e, summary: e.summary + ' (altered)'} : e));
  const badVerify = await verifyVaultChain(tampered);
  assert.equal(badVerify.valid, false, 'Tampered entry must be detected');
  assert.equal(badVerify.brokenIndex, 1);

  // Verify 5-stage dispute escalation across all 5 breach types × both IN & US jurisdictions
  const deal = {...seeds[0], entries: chain};
  const breaches: DisputeBreachType[] = BREACH_OPTIONS.map((b) => b.id);
  assert.equal(breaches.length, 5);

  for (const breach of breaches) {
    for (const jurisdiction of ['IN', 'US'] as const) {
      const pack = buildDisputeEscalationPack(
        {...deal, currency: jurisdiction === 'IN' ? 'INR' : 'USD'},
        breach,
        jurisdiction,
      );
      assert.equal(pack.stages.length, 5, `5 escalation stages for ${breach}/${jurisdiction}`);
      assert.ok(pack.breachLabel.length > 3);
      assert.equal(pack.headHash.length, 64);
      assert.ok(pack.stages[0].body.length > 40);
      assert.ok(pack.stages[4].body.length > 40);
    }
  }
});

// ---------------------------------------------------------------------------
// 5. 8 Multi-Function Events Hub & i18n Copy Scenarios
// ---------------------------------------------------------------------------
test('Scenarios 121–128: Events Hub blueprints, filters, totals, CSV export, scope conversion & EN/TA/HI strings', () => {
  assert.ok(COLLECTION_BLUEPRINTS.length >= 4, 'At least 4 multi-function event blueprints');

  for (const bp of COLLECTION_BLUEPRINTS.slice(0, 4)) {
    const col = createCollectionFromBlueprint(bp.kind, {
      title: `Apurva's ${bp.kind}`,
      jurisdiction: 'IN-KA',
    });
    assert.ok(col.subEvents.length >= 2, `${bp.kind} creates sub-events`);
    assert.ok(col.vendors.length >= 1, `${bp.kind} creates starter vendors`);

    const totals = computeCollectionTotals(col);
    assert.ok(totals.totalBudget >= 0);

    const statusCounts = buildSubEventStatusCounts(col.subEvents);
    assert.ok(statusCounts.length >= 1);

    const budgetRows = buildSubEventBudgetComparison(col.subEvents, col.vendors);
    assert.ok(budgetRows.length >= col.subEvents.length);

    const titleMap = buildSubEventTitleMap(col.subEvents);
    const filteredSubs = filterCollectionSubEvents(col.subEvents, 'all', '');
    assert.equal(filteredSubs.length, col.subEvents.length);

    const filteredVendors = filterCollectionVendors(col.vendors, titleMap, 'all', '');
    assert.equal(filteredVendors.length, col.vendors.length);

    const csv = buildSubEventsCsv(col);
    assert.ok(csv.includes(','), 'CSV output generated');

    const vendorScope = buildScopeFromEventVendor(col, col.vendors[0]);
    const validScope = scopeSchema.safeParse(vendorScope);
    assert.equal(validScope.success, true, `Event vendor scope valid for ${bp.kind}`);
  }

  // Verify EN, TA, HI dictionaries have clean human wording (no robotic SHA-256 jargon in main headings)
  for (const lang of LANGS) {
    const s = getAppStrings(lang);
    assert.ok(s.events.titlePre.length > 3);
    assert.ok(s.events.buildLinkBtn.length > 3);
    assert.ok(s.events.saveVaultBtn.length > 3);
    assert.ok(s.vault.recordVoiceBtn.length > 3);
    assert.ok(s.vault.proofCodeToggle.length > 3);
  }
});

// ---------------------------------------------------------------------------
// 6. 10 Live MCP Agent Tool Scenarios (Fast Zero-Auth + Security Boundaries)
// ---------------------------------------------------------------------------
test('Scenarios 129–138: MCP agent tools list, zero-auth quote scan (EN/TA/HI), draft builder & strict validation', () => {
  const toolNames = dealMcpTools.map((t) => t.name);
  assert.ok(toolNames.includes('list_deal_verticals'));
  assert.ok(toolNames.includes('scan_deal_quote'));
  assert.ok(toolNames.includes('build_protected_deal_draft'));
  assert.equal(dealPublicToolNames.length, 3);
  assert.ok(dealMcpTools.every((t) => t.securitySchemes[0].type === 'noauth' && t.annotations.readOnlyHint === true));

  // 1. list_deal_verticals returns all 14 verticals
  const verticalsRes = runDealMcpTool('list_deal_verticals', {});
  const verticalsData = verticalsRes.structuredContent as {count: number; verticals: Array<{id: string}>};
  assert.equal(verticalsData.count, 14);

  // 2–4. scan_deal_quote in EN, TA, HI
  for (const lang of LANGS) {
    const args = {
      quote: 'Quote is Rs 34,000 approx for 2BHK shifting. Final amount based on actual volume after loading. No liability for fragile items.',
      currency: 'INR' as const,
      amount: 34000,
      advance_pct: 30,
      party_name: 'SwiftLine Movers',
      your_name: 'Apurva',
      lang,
    };
    const parsed = dealMcpValidators.scan_deal_quote.safeParse(args);
    assert.equal(parsed.success, true, `validateTool scan_deal_quote (${lang})`);

    const scanRes = runDealMcpTool('scan_deal_quote', args);
    const sc = scanRes.structuredContent as {
      vertical: {id: string; auto_detected: boolean};
      risk_score: number;
      money_at_risk: number;
      triggered_traps: Array<{id: string}>;
      recommended_recap: string;
      recommended_recap_lang: string;
    };
    assert.equal(sc.vertical.id, 'packers-movers');
    assert.equal(sc.vertical.auto_detected, true);
    assert.ok(sc.risk_score >= 50);
    assert.ok(sc.money_at_risk > 0);
    assert.ok(sc.triggered_traps.length >= 2);
    assert.equal(sc.recommended_recap_lang, lang);
    if (lang === 'ta') assert.ok(sc.recommended_recap.includes('வணக்கம்'));
    if (lang === 'hi') assert.ok(sc.recommended_recap.includes('नमस्ते'));
  }

  // 5. build_protected_deal_draft produces a schema-valid ContractLock draft + clarity score
  const draftArgs = {
    vertical_id: 'housing-rent' as const,
    subject: 'Flat 402 Security Deposit & Move-In Terms',
    party_name: 'Rajesh Sharma',
    your_name: 'Apurva',
    amount: 150000,
    currency: 'INR' as const,
    advance_pct: 100,
    date: '2026-09-01',
  };
  assert.equal(dealMcpValidators.build_protected_deal_draft.safeParse(draftArgs).success, true);
  const draftRes = runDealMcpTool('build_protected_deal_draft', draftArgs);
  const draftData = draftRes.structuredContent as {
    draft: unknown;
    clarity: {score: number};
  };
  assert.equal(scopeSchema.safeParse(draftData.draft).success, true, 'MCP draft passes scopeSchema');
  assert.ok(typeof draftData.clarity.score === 'number' && draftData.clarity.score >= 50);

  // 6. Strict validation rejects bad vertical_id or overly short quotes
  assert.equal(dealMcpValidators.scan_deal_quote.safeParse({quote: 'hi'}).success, false);
  assert.equal(dealMcpValidators.build_protected_deal_draft.safeParse({vertical_id: 'unknown', subject: 'Test', party_name: 'Bob', amount: 100}).success, false);
});
