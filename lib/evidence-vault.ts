import {formatCurrencyAmount, verticalById, type VerticalId} from './universal-verticals';
import {localDay, localToday} from './time';

export const GENESIS_HASH = '0'.repeat(64);
export const VAULT_STORAGE_KEY = 'contractlock:evidence-vault:v1';

export type EvidenceKind =
  | 'agreement-snapshot'
  | 'whatsapp-confirm'
  | 'payment-utr'
  | 'photo-baseline'
  | 'delivery-inspection'
  | 'dispute-notice';

export type EvidenceAttachment = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  sha256: string;
  kind: 'photo' | 'video' | 'audio' | 'document';
};

export type EvidenceEntry = {
  id: string;
  createdAt: string;
  kind: EvidenceKind;
  title: string;
  summary: string;
  utrOrRef?: string;
  amount?: number;
  attachmentName?: string;
  attachmentHash?: string;
  attachments?: EvidenceAttachment[];
  prevHash: string;
  entryHash: string;
};

export type ProofChannelState =
  | 'vault_only'
  | 'link_sent'
  | 'whatsapp_sent'
  | 'confirmed'
  | 'unresponsive';

export type VaultDeal = {
  id: string;
  title: string;
  verticalId: VerticalId;
  counterparty: string;
  yourName: string;
  currency: 'INR' | 'USD';
  totalAmount: number;
  paidAmount: number;
  status: 'active' | 'at-risk' | 'disputed' | 'settled';
  proofState?: ProofChannelState;
  createdAt: string;
  entries: EvidenceEntry[];
  /** The agreement these notes were copied to, and which ones (app/vault/to-record.tsx). */
  onRecord?: {project_id: string; entries: string[]};
};

export type ChainVerificationResult = {
  valid: boolean;
  totalEntries: number;
  brokenIndex: number | null;
  headHash: string;
};

export type DisputeBreachType =
  | 'deposit-withheld'
  | 'ransom-price-hike'
  | 'vendor-no-show'
  | 'unpaid-invoice-iou'
  | 'defective-delivery';

export type EscalationStage = {
  stage: number;
  title: string;
  channel: string;
  tone: string;
  timing: string;
  body: string;
};

export type EscalationPack = {
  dealTitle: string;
  breachLabel: string;
  claimAmount: number;
  currency: 'INR' | 'USD';
  headHash: string;
  stages: EscalationStage[];
};

/** K8: what a vault check code can and can't show. It has no key and no outside clock. */
export const VAULT_CHECK_LIMIT =
  'A check code shows an entry was not changed by accident. It can’t prove when it was written, or that it was never rewritten on this device. Agreements sent by link are signed and timestamped; these private notes are not.';

export const EVIDENCE_KIND_LABELS: Record<EvidenceKind, string> = {
  'agreement-snapshot': 'Terms as I saved them',
  'whatsapp-confirm': 'WhatsApp confirmation',
  'payment-utr': 'Payment UTR / receipt',
  'photo-baseline': 'Photo / file baseline',
  'delivery-inspection': 'Inspection / handover',
  'dispute-notice': 'Dispute notice',
};

export const BREACH_OPTIONS: {id: DisputeBreachType; label: string; hint: string}[] = [
  {id: 'deposit-withheld', label: 'Security deposit withheld / arbitrary deduction', hint: 'Landlord, villa host, or venue refusing to refund deposit'},
  {id: 'ransom-price-hike', label: 'Surprise post-booking / post-loading price hike', hint: 'Packers & movers, caterer, or contractor inflating the agreed bill'},
  {id: 'vendor-no-show', label: 'Vendor no-show or advance refund refusal', hint: 'Paid booking advance but vendor cancelled or vanished'},
  {id: 'unpaid-invoice-iou', label: 'Unpaid invoice, MSME bill, or overdue personal loan', hint: 'Client, brand, or borrower past agreed payment date'},
  {id: 'defective-delivery', label: 'Defective / incomplete delivery or swapped materials', hint: 'Interior work, used vehicle issues, or missed deliverables'},
];

function bytesToHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  // Use standard Web Crypto (available in browsers & Node 20+)
  const view = new Uint8Array(bytes.byteLength);
  view.set(bytes);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', view);
  return bytesToHex(digest);
}

export function canonicalEntryPayload(
  entry: Omit<EvidenceEntry, 'entryHash'>,
): string {
  return JSON.stringify({
    id: entry.id,
    createdAt: entry.createdAt,
    kind: entry.kind,
    title: entry.title,
    summary: entry.summary,
    utrOrRef: entry.utrOrRef ?? '',
    amount: entry.amount ?? null,
    attachmentName: entry.attachmentName ?? '',
    attachmentHash: entry.attachmentHash ?? '',
    ...(entry.attachments?.length
      ? {
          attachments: entry.attachments.map((a) => ({
            name: a.name,
            mimeType: a.mimeType,
            size: a.size,
            sha256: a.sha256,
            kind: a.kind,
          })),
        }
      : {}),
    prevHash: entry.prevHash,
  });
}

export async function sealVaultEntry(
  entries: EvidenceEntry[],
  draft: {
    id?: string;
    createdAt?: string;
    kind: EvidenceKind;
    title: string;
    summary: string;
    utrOrRef?: string;
    amount?: number;
    attachmentName?: string;
    attachmentHash?: string;
    attachments?: EvidenceAttachment[];
  },
): Promise<EvidenceEntry> {
  const prevHash = entries.length > 0 ? entries[entries.length - 1].entryHash : GENESIS_HASH;
  const firstAtt = draft.attachments?.[0];
  const base: Omit<EvidenceEntry, 'entryHash'> = {
    id: draft.id ?? `ev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: draft.createdAt ?? new Date().toISOString(),
    kind: draft.kind,
    title: draft.title.trim(),
    summary: draft.summary.trim(),
    utrOrRef: draft.utrOrRef?.trim() || undefined,
    amount: typeof draft.amount === 'number' && Number.isFinite(draft.amount) ? draft.amount : undefined,
    attachmentName: draft.attachmentName?.trim() || firstAtt?.name || undefined,
    attachmentHash: draft.attachmentHash?.trim() || firstAtt?.sha256 || undefined,
    attachments: draft.attachments?.length ? draft.attachments : undefined,
    prevHash,
  };
  const entryHash = await sha256Hex(canonicalEntryPayload(base));
  return {...base, entryHash};
}

export async function verifyVaultChain(entries: EvidenceEntry[]): Promise<ChainVerificationResult> {
  let expectedPrev = GENESIS_HASH;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (e.prevHash !== expectedPrev) {
      return {valid: false, totalEntries: entries.length, brokenIndex: i, headHash: entries[entries.length - 1]?.entryHash ?? GENESIS_HASH};
    }
    const {entryHash, ...rest} = e;
    const recomputed = await sha256Hex(canonicalEntryPayload(rest));
    if (recomputed !== entryHash) {
      return {valid: false, totalEntries: entries.length, brokenIndex: i, headHash: entries[entries.length - 1]?.entryHash ?? GENESIS_HASH};
    }
    expectedPrev = entryHash;
  }
  return {
    valid: true,
    totalEntries: entries.length,
    brokenIndex: null,
    headHash: expectedPrev,
  };
}

export function buildDisputeEscalationPack(
  deal: VaultDeal,
  breachType: DisputeBreachType,
  jurisdiction: 'IN' | 'US' | 'GLOBAL' = 'IN',
): EscalationPack {
  const vertical = verticalById(deal.verticalId);
  const breachMeta = BREACH_OPTIONS.find((b) => b.id === breachType) ?? BREACH_OPTIONS[0];
  const claimAmount =
    breachType === 'unpaid-invoice-iou'
      ? Math.max(0, deal.totalAmount - deal.paidAmount) || deal.totalAmount
      : deal.paidAmount || deal.totalAmount;
  const formattedClaim = formatCurrencyAmount(claimAmount, deal.currency);
  const formattedTotal = formatCurrencyAmount(deal.totalAmount, deal.currency);
  const headHash = deal.entries[deal.entries.length - 1]?.entryHash ?? GENESIS_HASH;
  const utrs = deal.entries.map((e) => e.utrOrRef).filter(Boolean).join(', ') || 'none recorded';

  const legalBasis =
    jurisdiction === 'IN'
      ? breachType === 'unpaid-invoice-iou'
        ? 'Indian Contract Act, 1872 (s.73–74), Bharatiya Sakshya Adhiniyam s.63 (electronic evidence), and MSMED Act s.15–16 (where applicable).'
        : 'Consumer Protection Act, 2019 (e-Daakhil portal), Indian Contract Act, 1872 s.74 (no arbitrary forfeiture), and Bharatiya Sakshya Adhiniyam s.63.'
      : jurisdiction === 'US'
        ? 'Applicable State Small Claims & Consumer Protection statutes, UCC/Contract remedies, and Federal/State Electronic Signatures (E-SIGN).'
        : 'Written contract law, unjust enrichment & consumer protection principles, supported by written records.';

  const exhibitLines = deal.entries
    .map(
      (e, idx) =>
        `Exhibit ${idx + 1} [${localDay(e.createdAt)}] (${EVIDENCE_KIND_LABELS[e.kind]}): ${e.title} — ${e.summary}${e.utrOrRef ? ` | Ref/UTR: ${e.utrOrRef}` : ''} | SHA-256: ${e.entryHash.slice(0, 14)}…`,
    )
    .join('\n');

  const stages: EscalationStage[] = [
    {
      stage: 1,
      title: 'Friendly reminder',
      channel: 'WhatsApp / SMS',
      tone: 'Polite and factual',
      timing: 'Day 1 of delay or dispute',
      body: [
        `Hi ${deal.counterparty}, hope you’re doing well.`,
        `Following up on ${deal.title} regarding ${breachMeta.label.toLowerCase()}.`,
        `By my record the total was ${formattedTotal} (payment ref: ${utrs}) and ${formattedClaim} is still open.`,
        `Could you confirm by tomorrow evening when this will be settled so we can close everything smoothly? Thank you — ${deal.yourName}.`,
      ].join('\n'),
    },
    {
      stage: 2,
      title: 'Firm reminder, 48 hours',
      channel: 'WhatsApp + Email',
      tone: 'Firm, with a deadline',
      timing: '48 hours after Stage 1 if unresolved',
      body: [
        `FINAL REMINDER — ${deal.title}`,
        `Dear ${deal.counterparty},`,
        `Despite my earlier message, this is still open: ${breachMeta.label.toLowerCase()}. The amount in question is ${formattedClaim} (total deal: ${formattedTotal}; payment ref: ${utrs}).`,
        `I have kept my records of our messages and payments.`,
        `Please resolve or transfer ${formattedClaim} within 48 hours so we avoid escalating to formal consumer/legal notice. — ${deal.yourName}`,
      ].join('\n'),
    },
    {
      stage: 3,
      title: 'Formal demand letter (draft)',
      channel: 'Email + Registered Post / Speed Post',
      tone: 'Formal; have a lawyer read it first',
      timing: 'Day 4–7 after breach',
      body: [
        `WITHOUT PREJUDICE — FORMAL DEMAND NOTICE`,
        `Date: ${localToday()}`,
        `To: ${deal.counterparty}`,
        `From: ${deal.yourName}`,
        `Subject: Demand for ${formattedClaim} — ${deal.title} (${vertical.name})`,
        ``,
        `1. Background: this concerns "${deal.title}", valued at ${formattedTotal}. My record of it dates from ${localDay(deal.createdAt)}. [Add how and when you both agreed.]`,
        `2. What went wrong: ${breachMeta.label}. Amount in question: ${formattedClaim}.`,
        `3. My records:`,
        exhibitLines || 'None added yet.',
        `4. Law that may apply (check with a lawyer): ${legalBasis}`,
        `5. Demand: You are hereby called upon to settle ${formattedClaim} (or perform the contracted obligation) within 7 calendar days of receipt of this notice, failing which I shall file a formal complaint via ${jurisdiction === 'IN' ? 'e-Daakhil / Consumer Commission / Civil Recovery' : jurisdiction === 'US' ? 'Small Claims Court & State Attorney General' : 'Small Claims / Consumer Ombudsman'} seeking principal, interest, and filing costs.`,
      ].join('\n'),
    },
    {
      stage: 4,
      title: jurisdiction === 'IN' ? 'Record summary for a consumer complaint' : 'Record summary for small claims',
      channel: 'Attach to your complaint',
      tone: 'Structured chronological index',
      timing: 'Ready to file if Stage 3 deadline lapses',
      body: [
        `RECORDS IN DATE ORDER`,
        `Matter: ${deal.title} (${vertical.name})`,
        `Claimant: ${deal.yourName} | Respondent: ${deal.counterparty}`,
        `Claim Value: ${formattedClaim} (Contract Value: ${formattedTotal})`,
        `${deal.entries.length} ${deal.entries.length === 1 ? 'entry' : 'entries'}, each with a SHA-256 check code. Last code: ${headHash}`,
        ``,
        `INDEX OF EXHIBITS:`,
        exhibitLines || 'Add entries to your Evidence Vault to populate exhibits.',
        ``,
        `WHAT THE CHECK CODES SHOW:`,
        VAULT_CHECK_LIMIT,
      ].join('\n'),
    },
    {
      stage: 5,
      title: 'Bank / UPI / Platform Dispute Summary',
      channel: 'NPCI UPI Dispute / Card Chargeback / Marketplace Support',
      tone: 'Concise 1-paragraph grievance',
      timing: 'Parallel escalation for paid transactions',
      body: `Dispute regarding "${deal.title}" with ${deal.counterparty}. Paid reference(s): ${utrs}. Disputed amount: ${formattedClaim}. Issue: ${breachMeta.label}. I can share my records of the deal and the payment (${deal.entries.length} ${deal.entries.length === 1 ? 'entry' : 'entries'}).`,
    },
  ];

  return {
    dealTitle: deal.title,
    breachLabel: breachMeta.label,
    claimAmount,
    currency: deal.currency,
    headHash,
    stages,
  };
}
