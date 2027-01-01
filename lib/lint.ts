import {formatMoney, itemLine, itemsOf, newId, type Scope} from './scope';
import {toMinor} from './minor';
import {itemsTotal} from './money';
import {scopeFieldCopy} from './editor';
import {taxNameFor} from './places';
import {UNIVERSAL_VERTICALS, type VerticalId} from './universal-verticals';

export type Severity = 'error' | 'warn' | 'info';
export type LintIssue = {
  rule: string;
  severity: Severity;
  field: string;
  item_id?: string;
  subfield?: 'title' | 'acceptance';
  message: string;
  fix?: string;
  rewrite?: Rewrite;
  meta?: {
    category?: string;
    missing?: string[];
    verticalId?: VerticalId;
    verticalTitle?: string;
    safeguardId?: string;
    safeguardLabel?: string;
    safeguardClause?: string;
  };
};
export type LintResult = {score: number; grade: 'clear' | 'mostly clear' | 'risky' | 'vague'; issues: LintIssue[]};

// Phrases that let either side read the agreement their own way. `fix` says what to write instead;
// `rewrite`, where a safe wording exists, is the replacement offered as a one-click suggestion.
type Vague = {re: RegExp; why: string; fix: string; rewrite?: (hit: string, s: Scope) => string; openExclusion?: boolean};
const vague: Vague[] = [
  {re: /,?\s*\betc\.?(?=\s|$|[,;)])/i, why: '“etc.” leaves the list open-ended', fix: 'List every item; anything not listed is outside the scope.', rewrite: () => '', openExclusion: true},
  {re: /,?\s*\band (so on|more)\b/i, why: 'open-ended list', fix: 'Finish the list; anything not listed is outside the scope.', rewrite: () => ''},
  {re: /\bas (needed|required|necessary|appropriate)\b/i, why: 'no limit on how much', fix: 'Give a number, e.g. “up to 4 per month”.'},
  {re: /\b(minor|small|quick|light) (tweaks?|changes?|edits?|adjustments?)\b/i, why: '“minor” means different things to each side', fix: 'Tie changes to the revision rounds.', rewrite: (_, s) => s.revisions > 0 ? `changes within the ${s.revisions} included revision round${s.revisions === 1 ? '' : 's'}` : 'changes agreed through a change order'},
  {re: /\bunlimited (revisions?|rounds?|changes?)\b/i, why: 'unlimited work at a fixed fee', fix: 'Set a number of revision rounds.', rewrite: (_, s) => `${Math.max(1, s.revisions)} revision round${Math.max(1, s.revisions) === 1 ? '' : 's'}`},
  {re: /\bunlimited\b/i, why: 'unlimited work at a fixed fee', fix: 'Replace it with a number or a limit.'},
  {re: /\b(ongoing|continuous)\b/i, why: 'no end point', fix: 'Give an end date or a period, e.g. “for 3 months from approval”.', openExclusion: true},
  {re: /\b(various|misc(ellaneous)?|assorted)\b/i, why: 'unspecified contents', fix: 'Name each item.'},
  {re: /\b(tbd|tbc|to be (decided|confirmed|agreed))\b/i, why: 'undecided term', fix: 'Decide it before sending, or list it as a client input with a due date.'},
  {re: /\b(approximately|around|roughly|about) (?=\d)/i, why: 'approximate quantity', fix: 'Commit to the number, or give a range with a maximum.', rewrite: () => 'up to '},
  {re: /\bagreed (pages|pieces|items|deliverables|content)\b/i, why: 'refers to a list that is not written down', fix: 'Write the list into the deliverables.'},
  {re: /\b(reasonable|sufficient|adequate)\b/i, why: 'subjective standard', fix: 'State the measurable standard (a number, format or test).'},
  {re: /\b(including but not limited to)\b/i, why: 'open-ended inclusion', fix: 'Make the list exhaustive.', rewrite: () => 'consisting of'},
  {re: /\b(all|any) (necessary|required|other)\b/i, why: 'open-ended obligation', fix: 'Name what is needed.'},
  {re: /\bat (?:the )?(?:landlord'?s|owner'?s|vendor'?s|contractor'?s|sole|our|their) discretion\b/i, why: 'one-sided discretion lets the other party decide deductions or timing unilaterally', fix: 'Replace discretion with written itemized bills and a fixed deadline.', rewrite: () => 'based on written itemized bills within 15 days'},
  {re: /\bas per actuals\b/i, why: 'uncapped pass-through costs cause surprise final bills', fix: 'Cap extra charges or require written pre-approval before spending.', rewrite: () => 'only with prior written approval and itemized receipts'},
  {re: /\bmarket rates?\b/i, why: 'undefined pricing after work starts', fix: 'Fix the exact unit rate in writing now.', rewrite: () => 'the agreed fixed unit rate listed above'},
  {re: /\bbest efforts?\b/i, why: 'no concrete delivery commitment', fix: 'State the measurable delivery date or backup plan.', rewrite: () => 'delivery on the agreed schedule with written notice of any delay'},
  {re: /\bpromptly\b/i, why: 'no enforceable deadline', fix: 'State an exact number of days (e.g. within 7 business days).', rewrite: () => 'within 7 business days'},
  {re: /\bmandatory (?:1[- ]month |one[- ]month )?painting\b/i, why: 'blanket painting deduction ignores actual wall condition', fix: 'Limit deductions to actual damage beyond normal wear with itemized bills.', rewrite: () => 'itemized bills only for damage beyond normal wear and tear'},
];

/** Where an issue's suggested rewrite applies and what it becomes. */
export type Rewrite = {find: string; replace: string};

// Adjacent work or protections parties commonly assume are included, by agreement type.
const categories: {name: string; detect: RegExp; expect: {term: RegExp; label: string; clause: string; target: 'exclusions' | 'notes'}[]}[] = [
  {name: 'website', detect: /\b(website|web ?site|landing page|web ?app|wordpress|shopify|webflow|pages? implemented)\b/i, expect: [
    {term: /hosting|domain/i, label: 'hosting and domain costs', clause: 'Hosting and domain registration/renewal costs are outside this scope.', target: 'exclusions'},
    {term: /maintenance|support|updates/i, label: 'ongoing maintenance', clause: 'Ongoing maintenance and post-launch updates are excluded.', target: 'exclusions'},
    {term: /copy(writing)?|content (writing|creation)/i, label: 'copywriting', clause: 'Copywriting and content creation are not included.', target: 'exclusions'},
    {term: /seo|search/i, label: 'SEO', clause: 'Ongoing SEO and search marketing are outside this scope.', target: 'exclusions'}]},
  {name: 'brand', detect: /\b(logo|brand|identity|visual identity)\b/i, expect: [
    {term: /print/i, label: 'print production', clause: 'Print production costs are excluded.', target: 'exclusions'},
    {term: /website|web/i, label: 'website design', clause: 'Website design and build are outside this scope.', target: 'exclusions'},
    {term: /trademark|legal/i, label: 'trademark searches', clause: 'Trademark searches and legal filings are not included.', target: 'exclusions'}]},
  {name: 'content', detect: /\b(posts?|videos?|reels?|social|content|blog|articles?|newsletter)\b/i, expect: [
    {term: /paid|ads?|boost|distribution/i, label: 'paid promotion', clause: 'Paid ad spend and boosted promotion are outside this scope.', target: 'exclusions'},
    {term: /community|replies|engagement/i, label: 'community management', clause: 'Daily community management and replies are excluded.', target: 'exclusions'}]},
  {name: 'app', detect: /\b(mobile app|ios|android|app store|react native|flutter)\b/i, expect: [
    {term: /store|developer account/i, label: 'app store fees', clause: 'App Store and Play Store developer fees are excluded.', target: 'exclusions'},
    {term: /backend|server|api/i, label: 'backend or server work', clause: 'Backend infrastructure and third-party server hosting are outside this scope.', target: 'exclusions'},
    {term: /maintenance|support/i, label: 'post-launch support', clause: 'Post-launch maintenance and OS updates are excluded.', target: 'exclusions'}]},
  {name: 'rental & deposit', detect: /\b(apartment|flat\b|move[\s-]?in|security deposit|landlord|tenant|lease|rental)\b/i, expect: [
    {term: /refund|return.*\d+\s*days?|\d+\s*days?.*return/i, label: 'a fixed deposit refund deadline (e.g. 15 days)', clause: 'Security deposit will be refunded via bank transfer within 15 days of key handover.', target: 'notes'},
    {term: /itemi[sz]ed|bill|receipt|normal wear/i, label: 'itemized bills only (no blanket deductions)', clause: 'Deductions apply only to actual damage beyond normal wear and tear, backed by written itemized bills.', target: 'notes'},
    {term: /photo|meter|handover|video/i, label: 'Day-1 condition photos & meter readings', clause: 'Both sides confirm Day-1 move-in photos and electricity/water meter readings at handover.', target: 'notes'}]},
  {name: 'event & wedding catering', detect: /\b(catering|per[\s-]?plate|buffet|banquet|wedding.*food|reception dinner)\b/i, expect: [
    {term: /buffer|extra plate|overage|additional plate/i, label: 'an extra-plate overage rate cap', clause: 'Extra plates beyond the confirmed count (up to +10% buffer) are billed strictly at the agreed per-plate rate.', target: 'notes'},
    {term: /cancel|reschedul|postpone/i, label: 'tiered cancellation or reschedule terms', clause: 'Cancellation 15+ days ahead receives a full refund or free reschedule; within 15 days, only documented actual costs apply.', target: 'notes'},
    {term: /staff|crockery|clean/i, label: 'who provides the staff and crockery and cleans up', clause: 'Uniformed service staff, chafing dishes, crockery, and post-event kitchen cleanup are included in the agreed fee.', target: 'notes'}]},
  {name: 'home renovation & interiors', detect: /\b(renovation|interiors?|modular kitchen|wardrobes?|contractor|boq\b)\b/i, expect: [
    {term: /brand|plywood|bwp|hettich|asian paints|finolex|grade|material/i, label: 'exact material brands & grades', clause: 'Exact material brands and grades (e.g. BWP plywood, hardware, paint) are locked and cannot be substituted without written approval.', target: 'notes'},
    {term: /variation|written|change order/i, label: 'written-only variation approval before extra billing', clause: 'No variation or extra work will be billed unless approved in writing with cost before execution.', target: 'notes'},
    {term: /retention|snag|handover/i, label: 'a final retention holdback until snag handover', clause: '10% final retention is payable only after walkthrough snag list clearance and site handover.', target: 'notes'}]},
  {name: 'event vendor (photo/decor/venue)', detect: /\b(photography|videography|candid|mandap|decor|florals|dj\b|sound system)\b/i, expect: [
    {term: /overtime|extra hour|curfew/i, label: 'an overtime hourly cap', clause: 'Overtime beyond agreed event hours requires written approval and is capped at a fixed hourly rate.', target: 'notes'},
    {term: /backup|spare|generator|power/i, label: 'backup equipment or power responsibility', clause: 'Vendor brings backup equipment; venue power/generator responsibility is confirmed before setup.', target: 'notes'},
    {term: /cancel|reschedul/i, label: 'cancellation or date-change terms', clause: 'Date reschedule with 14+ days notice carries no penalty; cancellation deductions are limited to documented actuals.', target: 'notes'}]},
];

/** INR fee from which the clarity check suggests checking stamp duty. */
export const STAMP_DUTY_THRESHOLD_INR = 100000;

const VERTICAL_MATCHERS: {id: VerticalId; re: RegExp}[] = [
  {id: 'packers-movers', re: /\b(packers|movers|relocation|household shift|shifting|tempo|lorry|cartons|transit insurance)\b/i},
  {id: 'used-vehicles-resale', re: /\b(used car|used bike|pre-owned|odometer|rc transfer|form 29|form 30|scooter|motorcycle|vehicle sale)\b/i},
  {id: 'personal-loans-iou', re: /\b(personal loan|iou\b|friendly loan|borrowed|repayment|lender|borrower|hand loan)\b/i},
  {id: 'housing-rent', re: /\b(security deposit|landlord|tenant|move[\s-]?in|lease|rental|pg\b|flat rent|apartment rent)\b/i},
  {id: 'weddings-events', re: /\b(wedding|sangeet|mehendi|haldi|reception|catering|per[\s-]?plate|mandap|candid photo|banquet)\b/i},
  {id: 'interiors-trades', re: /\b(renovation|interiors?|modular kitchen|wardrobes?|false ceiling|carpentry|boq\b|civil work)\b/i},
  {id: 'domestic-care', re: /\b(nanny|babysitter|elderly care|caregiver|full-time maid|live-in help|domestic help|housekeeper)\b/i},
  {id: 'healthcare-wellness', re: /\b(dental|clinic|orthodont|braces|implant|cosmetic|surgery|treatment package|hospital)\b/i},
  {id: 'education-coaching', re: /\b(coaching|tuition|bootcamp|upskilling|jee|neet|upsc|course fee|cohort|academy)\b/i},
  {id: 'travel-villas', re: /\b(villa stay|homestay|tour package|itinerary|resort booking|airbnb|holiday package)\b/i},
  {id: 'b2b-wholesale', re: /\b(wholesale|distributor|bulk supply|purchase order|moq\b|stock lot|gst supply|batch)\b/i},
  {id: 'cofounders-collabs', re: /\b(co-?founder|equity split|vesting|cliff|founder agreement|revenue share)\b/i},
  {id: 'pets-boarding', re: /\b(pet boarding|dog boarding|kennel|pet sitter|grooming|vet care)\b/i},
];

export function detectUniversalVerticalForScope(s: Scope) {
  const haystack = [s.title, s.client, ...itemsOf(s).map(i => i.title)].join(' ');
  const hit = VERTICAL_MATCHERS.find(m => m.re.test(haystack));
  if (!hit) return null;
  return UNIVERSAL_VERTICALS.find(v => v.id === hit.id) ?? null;
}

const weights: Record<Severity, number> = {error: 25, warn: 8, info: 3};

/** Says one of the app's own sentences in the writer's language, so a clause that went in in Hindi is known again. */
type Say = (text: string) => string;
const asIs: Say = text => text;

export function lintScope(s: Scope, today = new Date().toISOString().slice(0, 10), say: Say = asIs): LintResult {
  const issues: LintIssue[] = [];
  const add = (i: LintIssue) => issues.push(i);
  const items = itemsOf(s);
  const copy = scopeFieldCopy(s);
  const scanVague = (text: string, field: string, item_id?: string, subfield?: 'title' | 'acceptance') => {
    let seenUnlimited = false;
    for (const v of vague) {
      // “Hosting etc.” or “ongoing maintenance” among the things not included is clear enough.
      if (field === 'exclusions' && v.openExclusion) continue;
      const hit = text.match(v.re);
      if (!hit) continue;
      if (/unlimited/i.test(hit[0])) { if (seenUnlimited) continue; seenUnlimited = true; }
      const isError = /unlimited|discretion|mandatory (?:1[- ]month |one[- ]month )?painting/i.test(hit[0]);
      add({rule: 'vague-language', severity: isError ? 'error' : 'warn', field, item_id, ...(subfield ? {subfield} : {}), message: `“${hit[0].replace(/^,?\s*/, '')}”: ${v.why}.`, fix: v.fix, ...(v.rewrite ? {rewrite: {find: hit[0], replace: v.rewrite(hit[0], s)}} : {})});
    }
  };

  items.forEach(i => {
    scanVague(i.title, 'items', i.id, 'title');
    scanVague(i.acceptance, 'items', i.id, 'acceptance');
    if (i.qty === 1 && !i.unit && /[a-z]{3,}s$/i.test(i.title.trim()) && !/\d/.test(i.title) && !/(guidelines|graphics|assets|analytics|basics|materials|sessions?)$/i.test(i.title.trim()))
      add({rule: 'missing-quantity', severity: 'info', field: 'items', item_id: i.id, message: `“${i.title}” sounds plural but has quantity 1.`, fix: 'Set the exact number and a unit.'});
  });
  scanVague(s.notes, 'notes');
  scanVague(s.exclusions, 'exclusions');

  const titles = items.map(i => i.title.trim().toLowerCase());
  if (new Set(titles).size !== titles.length) add({rule: 'duplicate-item', severity: 'warn', field: 'items', message: 'Two deliverables have the same name.', fix: 'Merge them or make the difference explicit.'});
  const noAcceptance = items.filter(i => !i.acceptance);
  if (items.length && noAcceptance.length === items.length) add({rule: 'no-acceptance', severity: 'warn', field: 'items', message: 'No deliverable says when it counts as done.', fix: `Add “Done when” criteria (${copy.acceptancePlaceholder}).`});
  else if (noAcceptance.length) add({rule: 'some-acceptance', severity: 'info', field: 'items', item_id: noAcceptance[0]?.id, message: `${noAcceptance.length} of ${items.length} deliverables have no “Done when” criteria.`});

  // R4-02: line totals as the client sees them (qty × unit_price when a unit price is set).
  const {total, priced} = itemsTotal(items, s.currency);
  if (priced && priced === items.length && toMinor(total, s.currency) !== toMinor(s.fee, s.currency))
    add({rule: 'fee-mismatch', severity: 'warn', field: 'fee', message: `Item prices add up to ${formatMoney(total, s.currency)} but the fee is ${formatMoney(s.fee, s.currency)}.`, fix: s.fee < total ? 'If this is a discount, say so in the working terms.' : 'Price every deliverable or explain the difference.'});
  else if (priced && toMinor(total, s.currency) > toMinor(s.fee, s.currency))
    add({rule: 'fee-mismatch', severity: 'warn', field: 'fee', message: `Priced items already exceed the fee (${formatMoney(total, s.currency)} > ${formatMoney(s.fee, s.currency)}).`});
  // PR C: payment terms that need each other.
  if ((s.deposit_pct ?? 0) > 0 && !s.payment_terms) add({rule: 'deposit-no-terms', severity: 'info', field: 'payment_terms', message: `A ${s.deposit_pct}% deposit is set but no payment terms say when the balance is due.`, fix: 'Add payment terms, e.g. “Balance due within 15 days of delivery”.'});
  if (s.tax_pct !== undefined && s.tax_pct > 0 && !s.tax_label) add({rule: 'tax-no-label', severity: 'info', field: 'tax_label', message: 'A tax rate is set without a name.', fix: 'Name the tax (GST, VAT, sales tax) so the client knows what it is.'});
  // Stamp duty: Indian agreements may need it (rates differ by state). Advisory only, for high-value scopes.
  if (s.currency === 'INR' && s.fee >= STAMP_DUTY_THRESHOLD_INR && !/stamp/i.test(s.notes))
    add({rule: 'stamp-duty', severity: 'info', field: 'notes', message: `A ${formatMoney(s.fee, 'INR')} agreement in India may need stamp duty paid; the amount depends on the state.`, fix: 'If it applies, buy an e-stamp through SHCIL (shcilestamp.com) or your state portal and note its certificate number in the working terms. This is not legal advice.'});
  if (s.fee === 0) add({rule: 'no-fee', severity: 'warn', field: 'fee', message: 'The fee is zero.', fix: 'Record the agreed fee, even if it is paid elsewhere.'});

  if (!s.exclusions.trim()) add({rule: 'no-exclusions', severity: 'warn', field: 'exclusions', message: 'Nothing is listed as outside this scope.', fix: 'Name the adjacent work the other party might assume is included.'});
  const corpus = [s.title, ...items.map(i => i.title)].join(' ');
  for (const c of categories) {
    if (!c.detect.test(corpus)) continue;
    const missing = c.expect.filter(e => !e.term.test(s.exclusions) && !e.term.test(s.notes) && !e.term.test(corpus));
    if (missing.length) add({
      rule: 'category-exclusions',
      severity: 'info',
      field: missing[0].target,
      message: `For ${c.name} agreements, parties often dispute ${missing.map(m => m.label).join(', ')}.`,
      fix: 'State it explicitly in the terms or exclusions.',
      meta: {category: c.name, missing: missing.map(m => m.label)},
    });
  }

  // Universal vertical trap & safeguard check (keeps the quote check traps actionable inside the full editor)
  const matchedVertical = detectUniversalVerticalForScope(s);
  if (matchedVertical) {
    const fullText = [
      s.title,
      s.notes,
      s.exclusions,
      s.payment_terms ?? '',
      ...items.map(i => `${i.title} ${i.acceptance}`),
    ].join('\n');
    for (const trap of matchedVertical.traps) {
      const labelPresent = fullText.toLowerCase().includes(trap.safeguardLabel.toLowerCase());
      const clausePrefix = trap.safeguardClause.slice(0, 36).toLowerCase();
      const clausePresent = (clausePrefix.length >= 16 && fullText.toLowerCase().includes(clausePrefix)) || fullText.includes(say(trap.safeguardClause));
      const safeguardCovered =
        labelPresent ||
        clausePresent ||
        (Boolean(trap.missingUnless?.length) && trap.missingUnless!.some(rx => rx.test(fullText)));
      const trapPatternHit = trap.patterns.some(rx => rx.test(fullText));
      if (!safeguardCovered) {
        add({
          rule: 'vertical-trap',
          severity: trapPatternHit ? 'error' : trap.severity === 'high' ? 'warn' : 'info',
          field: 'notes',
          message: trapPatternHit
            ? `Trap detected (${matchedVertical.shortName}) — ${trap.title}: ${trap.whyItHurts}`
            : `Safeguard missing (${matchedVertical.shortName}) — ${trap.title}: ${trap.whyItHurts}`,
          fix: `Recommended clause: “${trap.safeguardClause}”`,
          meta: {
            verticalId: matchedVertical.id,
            verticalTitle: matchedVertical.shortName,
            safeguardId: trap.safeguardId,
            safeguardLabel: trap.safeguardLabel,
            safeguardClause: trap.safeguardClause,
          },
        });
      }
    }
  }

  if (s.revisions === 0) add({rule: 'no-revisions', severity: 'info', field: 'revisions', message: 'No revision rounds are included; any feedback will need a change order.'});
  if (s.revisions > 5) add({rule: 'many-revisions', severity: 'info', field: 'revisions', message: `${s.revisions} revision rounds is high for a fixed fee.`});
  if (!/round|consolidat|feedback/i.test(s.notes) && s.revisions > 0) add({rule: 'round-definition', severity: 'info', field: 'notes', message: 'The terms do not say what counts as one revision round.', fix: 'For example: “One round is one consolidated list of feedback.”'});
  const hasPaymentMention =
    /pay|deposit|invoice|upfront|up-front|%|net ?\d+|refund|advance|balance|utr|milestone/i.test(
      `${s.notes}\n${s.payment_terms ?? ''}`,
    ) ||
    (s.deposit_pct ?? 0) > 0 ||
    (s.milestones?.length ?? 0) > 0;
  if (!hasPaymentMention) add({rule: 'payment-terms', severity: 'info', field: 'payment_terms', message: 'No payment terms are mentioned.', fix: 'State the advance, balance timing, or payment schedule.'});

  if (s.due && s.due < today) add({rule: 'past-due', severity: 'warn', field: 'due', message: 'The delivery date is in the past.'});
  const inputs = s.client_inputs ?? [];
  if (!inputs.length) add({rule: 'no-client-inputs', severity: 'info', field: 'client_inputs', message: 'Nothing is listed as coming from the other side.', fix: 'List approvals, assets, access or counts you depend on, so delays are on the record.'});
  else if (s.due && inputs.some(i => !i.due)) add({rule: 'client-input-dates', severity: 'info', field: 'client_inputs', message: 'Some client inputs have no due date, so a late input cannot move the delivery date.'});
  for (const i of inputs) if (s.due && i.due && i.due > s.due) add({rule: 'client-input-after-due', severity: 'warn', field: 'client_inputs', message: `“${i.title}” is due after the delivery date.`});

  const order: Severity[] = ['error', 'warn', 'info'];
  issues.sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
  const score = Math.max(0, 100 - issues.reduce((sum, i) => sum + weights[i.severity], 0));
  const grade = score >= 85 ? 'clear' : score >= 65 ? 'mostly clear' : score >= 40 ? 'risky' : 'vague';
  return {score, grade, issues};
}

/** The scope with one issue's suggested rewrite applied (first occurrence, in the field it was found in). Pure. */
export function applyRewrite(s: Scope, issue: LintIssue): Scope {
  const r = issue.rewrite;
  if (!r) return s;
  const fix = (text: string) => text.replace(r.find, r.replace).replace(/\s{2,}/g, ' ').replace(/\s+([,.;)])/g, '$1').trim();
  if (issue.field === 'items' && issue.item_id && issue.subfield) {
    const items = itemsOf(s).map(i => i.id === issue.item_id ? {...i, [issue.subfield!]: fix(i[issue.subfield!])} : i);
    return {...s, items, deliverables: items.map(itemLine).join('\n')};
  }
  if (issue.field === 'notes') return {...s, notes: fix(s.notes)};
  if (issue.field === 'exclusions') return {...s, exclusions: fix(s.exclusions)};
  return s;
}

/** The text with one more clause, or null when it no longer fits: half a clause can say the opposite. */
function appendLine(existing: string, addition: string): string | null {
  const base = existing.trim();
  const add = addition.trim();
  if (!add) return existing;
  if (!base) return add;
  if (base.toLowerCase().includes(add.toLowerCase())) return existing;
  const sep = /[.!?।]$/.test(base) ? '\n' : '.\n';
  const joined = `${base}${sep}${add}`;
  return joined.length > 3000 ? null : joined;
}

/** Maps a lint issue to the editor's focusable field target key (`data-scope-field`). Pure. */
export function issueTargetField(issue: LintIssue): string {
  switch (issue.rule) {
    case 'payment-terms':
    case 'deposit-no-terms':
      return 'payment_terms';
    case 'tax-no-label':
      return 'tax_label';
    case 'fee-mismatch':
    case 'no-fee':
      return 'fee';
    case 'no-revisions':
    case 'many-revisions':
      return 'revisions';
    case 'past-due':
      return 'due';
    case 'no-client-inputs':
    case 'client-input-dates':
    case 'client-input-after-due':
      return 'client_inputs';
    case 'no-exclusions':
      return 'exclusions';
    case 'round-definition':
    case 'stamp-duty':
      return 'notes';
    case 'no-acceptance':
    case 'some-acceptance':
    case 'missing-quantity':
    case 'duplicate-item':
      return 'items';
    default:
      return issue.field || 'notes';
  }
}

export type SmartFixResult = {
  next: Scope;
  label: string;
  summary: string;
};

/**
 * Pure 1-click "Address" fix for any clarity suggestion.
 * Returns null only when the issue genuinely requires user judgment (e.g. a past delivery date or zero fee).
 */
export function applySmartFix(s: Scope, issue: LintIssue, say: Say = asIs): SmartFixResult | null {
  const copy = scopeFieldCopy(s);

  if (issue.rewrite) {
    return {
      next: applyRewrite(s, issue),
      label: issue.rewrite.replace ? `Use “${issue.rewrite.replace}”` : 'Remove vague phrase',
      summary: 'Replaced vague wording with concrete language.',
    };
  }

  if (issue.rule === 'vertical-trap' && issue.meta?.safeguardClause) {
    const label = issue.meta.safeguardLabel || 'Add safeguard';
    const notes = appendLine(s.notes, `${say(label)}: ${say(issue.meta.safeguardClause)}`);
    if (notes === null) return null;
    return {
      next: {...s, notes},
      // The names of the safeguards already say what to do (“Lock …”, “Add …”).
      label,
      summary: `Added the safeguard to “${copy.notes}”.`,
    };
  }

  if (issue.rule === 'category-exclusions') {
    const corpus = [s.title, ...itemsOf(s).map(i => i.title)].join(' ');
    const cat = categories.find(c => (issue.meta?.category ? c.name === issue.meta.category : c.detect.test(corpus)));
    if (!cat) return null;
    const missing = cat.expect.filter(e => !e.term.test(s.exclusions) && !e.term.test(s.notes) && !e.term.test(corpus));
    if (!missing.length) return null;
    let nextExclusions = s.exclusions;
    let nextNotes = s.notes;
    const added = missing.filter(m => {
      const text = appendLine(m.target === 'exclusions' ? nextExclusions : nextNotes, m.clause);
      if (text === null) return false;
      if (m.target === 'exclusions') nextExclusions = text; else nextNotes = text;
      return true;
    });
    if (!added.length) return null;
    const targetName = added.every(m => m.target === 'exclusions')
      ? copy.exclusions
      : added.every(m => m.target === 'notes')
        ? copy.notes
        : `${copy.exclusions} & ${copy.notes}`;
    return {
      next: {...s, exclusions: nextExclusions, notes: nextNotes},
      label: 'Add protections',
      summary: `Added ${added.length} protection clause${added.length === 1 ? '' : 's'} to ${targetName}.`,
    };
  }

  if (issue.rule === 'no-exclusions') {
    return {
      next: {...s, exclusions: copy.defaultExclusions},
      label: 'Add starter exclusions',
      summary: `Added starter exclusions to “${copy.exclusions}”.`,
    };
  }

  if (issue.rule === 'no-acceptance' || issue.rule === 'some-acceptance') {
    const items = itemsOf(s).map(item =>
      item.acceptance.trim() ? item : {...item, acceptance: copy.defaultAcceptance},
    );
    return {
      next: {...s, items, deliverables: items.map(itemLine).join('\n')},
      label: 'Fill “Done when”',
      summary: 'Added “Done when” to the deliverables without it.',
    };
  }

  if (issue.rule === 'payment-terms' || issue.rule === 'deposit-no-terms') {
    const terms = issue.rule === 'deposit-no-terms'
      ? 'Balance due within 15 days of completion and handover'
      : copy.defaultPaymentTerms;
    return {
      next: {
        ...s,
        payment_terms: terms,
        notes: /pay|deposit|advance|balance|refund|invoice|milestone/i.test(s.notes)
          ? s.notes
          : appendLine(s.notes, `Payment schedule: ${terms}.`) ?? s.notes,
      },
      label: 'Add payment terms',
      summary: 'Added clear payment terms.',
    };
  }

  if (issue.rule === 'round-definition') {
    const notes = appendLine(
      s.notes,
      'One revision round equals one consolidated list of written feedback; additional changes require a written change order.',
    );
    if (notes === null) return null;
    return {
      next: {...s, notes},
      label: 'Define 1 round',
      summary: `Added what one round is to “${copy.notes}”.`,
    };
  }

  if (issue.rule === 'tax-no-label') {
    const label = taxNameFor(s.currency);
    return {
      next: {...s, tax_label: label},
      label: `Set to ${label}`,
      summary: `The tax is now called ${label}.`,
    };
  }

  if (issue.rule === 'fee-mismatch') {
    const {total, priced} = itemsTotal(itemsOf(s), s.currency);
    if (!priced || total <= 0) return null;
    return {
      next: {...s, fee: total},
      label: `Match fee (${formatMoney(total, s.currency)})`,
      summary: `The fee now matches the items (${formatMoney(total, s.currency)}).`,
    };
  }

  if (issue.rule === 'no-client-inputs') {
    const existing = s.client_inputs ?? [];
    const due = s.due || '';
    return {
      next: {
        ...s,
        client_inputs: [...existing, {id: newId('c'), title: copy.defaultClientInput, due}],
      },
      label: 'Add starter input',
      summary: 'Added an item the other side gives you.',
    };
  }

  if (issue.rule === 'stamp-duty') {
    const notes = appendLine(
      s.notes,
      'Stamp duty: If applicable in this state, parties will attach the SHCIL e-stamp certificate number before execution.',
    );
    if (notes === null) return null;
    return {
      next: {...s, notes},
      label: 'Add e-stamp note',
      summary: `Added a stamp-duty note to “${copy.notes}”.`,
    };
  }

  return null;
}

