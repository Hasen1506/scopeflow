/**
 * Pure, zero-auth MCP tools for ContractLock's 14 universal everyday deal verticals.
 * Decoupled from Next.js server routes so both the live /mcp JSON-RPC endpoint
 * and Node unit/scenario tests can execute them deterministically in milliseconds.
 */
import {z} from 'zod';
import {lintScope} from './lint';
import {
  UNIVERSAL_VERTICALS,
  buildUniversalScope,
  classifyVertical,
  evaluateDeal,
  formatCurrencyAmount,
  verticalById,
  type VerticalId,
} from './universal-verticals';
import type {Lang} from './i18n/app-strings';
import {buildLocalizedRecap} from './i18n/recap';

const verticalIds = UNIVERSAL_VERTICALS.map((v) => v.id) as [VerticalId, ...VerticalId[]];
const verticalEnum = z.enum(verticalIds);
const isoDateOpt = z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).optional();

const empty = {type: 'object', properties: {}, additionalProperties: false};
const readonly = {readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false};
const outputSchema = {type: 'object', additionalProperties: true};

export const dealMcpTools = [
  {
    name: 'list_deal_verticals',
    title: 'List all 14 everyday deal verticals',
    description:
      'Get all 14 ContractLock deal categories (rent & deposits, packers & movers, weddings & events, home repairs, used cars, personal loans, freelance, healthcare, education, travel, B2B, cofounders, domestic care, pet boarding) with their trap counts and safeguard IDs. Saves nothing and needs no authentication.',
    inputSchema: empty,
    outputSchema,
    annotations: readonly,
    securitySchemes: [{type: 'noauth'}],
  },
  {
    name: 'scan_deal_quote',
    title: 'Scan a quote or WhatsApp message for hidden traps',
    description:
      'Analyze any vendor quote, rental text, mover estimate, or informal promise across ContractLock’s 14 verticals. Auto-detects the deal type when vertical_id is omitted, calculates risk score and money at risk, lists every triggered trap with legal context and safeguard clause, and drafts a ready-to-send confirmation message in English (en), Tamil (ta), or Hindi (hi). Saves nothing and needs no authentication.',
    inputSchema: {
      type: 'object',
      properties: {
        quote: {type: 'string', minLength: 4, maxLength: 6000, description: 'Raw WhatsApp message, quote, email, or verbal summary to check for traps.'},
        vertical_id: {type: 'string', enum: verticalIds, description: 'Optional vertical ID; auto-detected from quote if omitted.'},
        currency: {type: 'string', enum: ['INR', 'USD'], description: 'Currency for risk exposure and recap formatting (default INR).'},
        amount: {type: 'number', minimum: 0, maximum: 10000000000, description: 'Total deal amount (leave out if the user did not give one; amounts at risk are then 0).'},
        advance_pct: {type: 'number', minimum: 0, maximum: 100, description: 'Advance percentage paid upfront (0-100).'},
        party_name: {type: 'string', maxLength: 120, description: 'Vendor, landlord, or counterparty name.'},
        your_name: {type: 'string', maxLength: 120, description: 'Your name for the confirmation sign-off.'},
        subject: {type: 'string', maxLength: 160, description: 'Short deal subject or item description.'},
        date: {type: 'string', description: 'YYYY-MM-DD target or handover date (optional).'},
        lang: {type: 'string', enum: ['en', 'ta', 'hi', 'ar'], description: 'Language for the ready-to-send confirmation recap: en (English), ta (Tamil), hi (Hindi), or ar (Arabic).'},
        enabled_safeguard_ids: {type: 'array', items: {type: 'string', maxLength: 60}, maxItems: 12, description: 'Optional safeguard IDs already agreed to.'},
      },
      required: ['quote'],
      additionalProperties: false,
    },
    outputSchema,
    annotations: readonly,
    securitySchemes: [{type: 'noauth'}],
  },
  {
    name: 'build_protected_deal_draft',
    title: 'Build a protected ContractLock draft from a deal',
    description:
      'Generate a complete, schema-valid ContractLock scope draft with protective clauses and milestone splits for any of the 14 deal verticals, plus an immediate clarity lint check. Show the draft to the user before calling create_scope. Saves nothing and needs no authentication.',
    inputSchema: {
      type: 'object',
      properties: {
        vertical_id: {type: 'string', enum: verticalIds},
        subject: {type: 'string', minLength: 3, maxLength: 160},
        party_name: {type: 'string', minLength: 2, maxLength: 120},
        your_name: {type: 'string', maxLength: 120},
        amount: {type: 'number', minimum: 0, maximum: 10000000000},
        currency: {type: 'string', enum: ['INR', 'USD']},
        advance_pct: {type: 'number', minimum: 0, maximum: 100},
        date: {type: 'string', description: 'YYYY-MM-DD or empty string'},
        quote: {type: 'string', maxLength: 6000},
        enable_all_safeguards: {type: 'boolean', description: 'Include all recommended protective clauses for this vertical (default true).'},
      },
      required: ['vertical_id', 'subject', 'party_name', 'amount'],
      additionalProperties: false,
    },
    outputSchema,
    annotations: readonly,
    securitySchemes: [{type: 'noauth'}],
  },
] as const;

export const dealMcpValidators = {
  list_deal_verticals: z.object({}).strict(),
  scan_deal_quote: z
    .object({
      quote: z.string().min(4).max(6000),
      vertical_id: verticalEnum.optional(),
      currency: z.enum(['INR', 'USD']).optional(),
      amount: z.number().min(0).max(10000000000).optional(),
      advance_pct: z.number().min(0).max(100).optional(),
      party_name: z.string().max(120).optional(),
      your_name: z.string().max(120).optional(),
      subject: z.string().max(160).optional(),
      date: isoDateOpt,
      lang: z.enum(['en', 'ta', 'hi', 'ar']).optional(),
      enabled_safeguard_ids: z.array(z.string().max(60)).max(12).optional(),
    })
    .strict(),
  build_protected_deal_draft: z
    .object({
      vertical_id: verticalEnum,
      subject: z.string().min(3).max(160),
      party_name: z.string().min(2).max(120),
      your_name: z.string().max(120).optional(),
      amount: z.number().min(0).max(10000000000),
      currency: z.enum(['INR', 'USD']).optional(),
      advance_pct: z.number().min(0).max(100).optional(),
      date: isoDateOpt,
      quote: z.string().max(6000).optional(),
      enable_all_safeguards: z.boolean().optional(),
    })
    .strict(),
};

export const dealPublicToolNames = ['list_deal_verticals', 'scan_deal_quote', 'build_protected_deal_draft'] as const;

export type DealMcpArgs = {
  quote?: string;
  vertical_id?: VerticalId;
  currency?: 'INR' | 'USD';
  amount?: number;
  advance_pct?: number;
  party_name?: string;
  your_name?: string;
  subject?: string;
  date?: string;
  lang?: Lang;
  enabled_safeguard_ids?: string[];
  enable_all_safeguards?: boolean;
};

export function runDealMcpTool(name: string, args: DealMcpArgs) {
  if (name === 'list_deal_verticals') {
    const verticals = UNIVERSAL_VERTICALS.map((v) => ({
      id: v.id,
      name: v.name,
      short_name: v.shortName,
      category: v.category,
      tagline: v.tagline,
      user_role: v.userRole,
      counterparty_role: v.counterpartyRole,
      trap_count: v.traps.length,
      safeguard_ids: v.traps.map((t) => t.safeguardId),
    }));
    const payload = {count: verticals.length, verticals};
    return {content: [{type: 'text', text: JSON.stringify(payload)}], structuredContent: payload};
  }

  if (name === 'scan_deal_quote') {
    const rawText = args.quote ?? '';
    const verticalId = args.vertical_id ?? classifyVertical(rawText);
    const vertical = verticalById(verticalId);
    const currency = args.currency ?? 'INR';
    // Example figures and names are never returned as if the user gave them (PRD-01).
    const amount = args.amount ?? 0;
    const advancePct = args.advance_pct ?? 0;
    const partyName = args.party_name?.trim() || vertical.counterpartyRole;
    const yourName = args.your_name?.trim() || vertical.userRole;
    const subject = args.subject?.trim() || vertical.shortName;
    const date = args.date || new Date().toISOString().slice(0, 10);
    const lang: Lang = args.lang ?? 'en';
    const enabledSafeguardIds = args.enabled_safeguard_ids ?? [];
    const result = evaluateDeal({
      verticalId,
      rawText,
      currency,
      amount,
      advancePct,
      partyName,
      yourName,
      subject,
      date,
      enabledSafeguardIds,
    });
    const recommendedSafeguards = result.triggered.length
      ? result.triggered.map((t) => t.trap.safeguardClause)
      : vertical.traps.map((t) => t.safeguardClause);
    const recommendedRecap = buildLocalizedRecap({
      lang,
      counterparty: partyName,
      dealTitle: subject,
      totalFormatted: formatCurrencyAmount(amount, currency),
      advanceFormatted: formatCurrencyAmount(result.advanceAmount, currency),
      advancePct,
      balanceFormatted: formatCurrencyAmount(result.balanceAmount, currency),
      balancePct: Math.max(0, 100 - advancePct),
      date,
      safeguards: recommendedSafeguards,
    });
    const payload = {
      vertical: {id: vertical.id, name: vertical.name, category: vertical.category, auto_detected: !args.vertical_id},
      currency,
      amount,
      advance_pct: advancePct,
      risk_score: result.riskScore,
      risk_band: result.riskBand,
      active_risk_count: result.activeRiskCount,
      money_at_risk: result.moneyAtRisk,
      money_at_risk_formatted: formatCurrencyAmount(result.moneyAtRisk, currency),
      money_protected: result.moneyProtected,
      triggered_traps: result.triggered.map((t) => ({
        id: t.trap.id,
        title: t.trap.title,
        severity: t.trap.severity,
        reason: t.reason,
        mitigated: t.mitigated,
        exposure_amount: t.exposureAmount,
        why_it_hurts: t.trap.whyItHurts,
        law_or_norm: t.trap.lawOrNorm,
        safeguard_id: t.trap.safeguardId,
        safeguard_label: t.trap.safeguardLabel,
        safeguard_clause: t.trap.safeguardClause,
      })),
      recommended_recap_lang: lang,
      recommended_recap: recommendedRecap,
    };
    return {content: [{type: 'text', text: JSON.stringify(payload)}], structuredContent: payload};
  }

  const vertical = verticalById(args.vertical_id!);
  const currency = args.currency ?? 'INR';
  const advancePct = args.advance_pct ?? 0;
  const enableAll = args.enable_all_safeguards !== false;
  const draft = buildUniversalScope({
    verticalId: vertical.id,
    rawText: args.quote ?? '',
    currency,
    amount: args.amount ?? 0,
    advancePct,
    partyName: args.party_name!,
    yourName: args.your_name ?? '',
    subject: args.subject!,
    date: args.date ?? '',
    enabledSafeguardIds: enableAll ? vertical.traps.map((t) => t.safeguardId) : [],
  });
  const clarity = lintScope(draft);
  const payload = {
    vertical: {id: vertical.id, name: vertical.name},
    draft,
    clarity,
    next_step:
      'Show this draft to the user for confirmation, then call create_scope with user_confirmed: true (or let the user import it in ContractLock).',
  };
  return {content: [{type: 'text', text: JSON.stringify(payload)}], structuredContent: payload};
}
