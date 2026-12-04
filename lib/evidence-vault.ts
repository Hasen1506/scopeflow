import {formatCurrencyAmount, verticalById, type VerticalId} from './universal-verticals';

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

export const EVIDENCE_KIND_LABELS: Record<EvidenceKind, string> = {
  'agreement-snapshot': 'Locked terms snapshot',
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
  const shortHash = headHash.slice(0, 16);
  const utrs = deal.entries.map((e) => e.utrOrRef).filter(Boolean).join(', ') || 'Recorded in attached ledger';

  const legalBasis =
    jurisdiction === 'IN'
      ? breachType === 'unpaid-invoice-iou'
        ? 'Indian Contract Act, 1872 (s.73–74), Bharatiya Sakshya Adhiniyam s.63 (electronic evidence), and MSMED Act s.15–16 (where applicable).'
        : 'Consumer Protection Act, 2019 (e-Daakhil portal), Indian Contract Act, 1872 s.74 (no arbitrary forfeiture), and Bharatiya Sakshya Adhiniyam s.63.'
      : jurisdiction === 'US'
        ? 'Applicable State Small Claims & Consumer Protection statutes, UCC/Contract remedies, and Federal/State Electronic Signatures (E-SIGN).'
        : 'Written contract law, unjust enrichment & consumer protection principles, supported by cryptographic SHA-256 timestamped digital records.';

  const exhibitLines = deal.entries
    .map(
      (e, idx) =>
        `Exhibit ${idx + 1} [${e.createdAt.slice(0, 10)}] (${EVIDENCE_KIND_LABELS[e.kind]}): ${e.title} — ${e.summary}${e.utrOrRef ? ` | Ref/UTR: ${e.utrOrRef}` : ''} | SHA-256: ${e.entryHash.slice(0, 14)}…`,
    )
    .join('\n');

  const stages: EscalationStage[] = [
    {
      stage: 1,
      title: 'Calm WhatsApp Nudge (Relationship-Safe)',
      channel: 'WhatsApp / SMS',
      tone: 'Polite, factual, zero-ego',
      timing: 'Day 1 of delay or dispute',
      body: [
        `Hi ${deal.counterparty}, hope you’re doing well.`,
        `Following up on ${deal.title} regarding ${breachMeta.label.toLowerCase()}.`,
        `Per our written terms (${formattedTotal}; Ref/UTR: ${utrs}), ${formattedClaim} is pending resolution.`,
        `Could you confirm by tomorrow evening when this will be settled so we can close everything smoothly? Thank you — ${deal.yourName}.`,
      ].join('\n'),
    },
    {
      stage: 2,
      title: 'Firm 48-Hour Written Final Notice',
      channel: 'WhatsApp + Email',
      tone: 'Firm, deadline-bound, evidence-backed',
      timing: '48 hours after Stage 1 if unresolved',
      body: [
        `FINAL REMINDER — ${deal.title}`,
        `Dear ${deal.counterparty},`,
        `Despite our earlier follow-up, ${breachMeta.label.toLowerCase()} remains unresolved. The agreed amount in question is ${formattedClaim} (Total deal: ${formattedTotal}; Payment Ref/UTR: ${utrs}).`,
        `All written confirmations, payment receipts, and timestamped photo/delivery records are preserved in a tamper-evident ContractLock chain (Head SHA-256: ${shortHash}…).`,
        `Please resolve or transfer ${formattedClaim} within 48 hours so we avoid escalating to formal consumer/legal notice. — ${deal.yourName}`,
      ].join('\n'),
    },
    {
      stage: 3,
      title: 'Formal Pre-Litigation Demand Notice',
      channel: 'Email + Registered Post / Speed Post',
      tone: 'Formal legal notice',
      timing: 'Day 4–7 after breach',
      body: [
        `WITHOUT PREJUDICE — FORMAL DEMAND NOTICE`,
        `Date: ${new Date().toISOString().slice(0, 10)}`,
        `To: ${deal.counterparty}`,
        `From: ${deal.yourName}`,
        `Subject: Demand for ${formattedClaim} — ${deal.title} (${vertical.name})`,
        ``,
        `1. Background: On ${deal.createdAt.slice(0, 10)}, the parties entered into clear documented terms for "${deal.title}" valued at ${formattedTotal}.`,
        `2. Breach: ${breachMeta.label}. Amount wrongfully withheld / unpaid / demanded: ${formattedClaim}.`,
        `3. Preserved Electronic Evidence (Chain Head ${headHash}):`,
        exhibitLines || 'No exhibits attached yet.',
        `4. Legal Framework: ${legalBasis}`,
        `5. Demand: You are hereby called upon to settle ${formattedClaim} (or perform the contracted obligation) within 7 calendar days of receipt of this notice, failing which I shall file a formal complaint via ${jurisdiction === 'IN' ? 'e-Daakhil / Consumer Commission / Civil Recovery' : jurisdiction === 'US' ? 'Small Claims Court & State Attorney General' : 'Small Claims / Consumer Ombudsman'} seeking principal, interest, and filing costs.`,
      ].join('\n'),
    },
    {
      stage: 4,
      title: jurisdiction === 'IN' ? 'e-Daakhil / Consumer Court Exhibit Dossier' : 'Small Claims Court Exhibit Dossier',
      channel: 'Printable A4 PDF Filing Pack',
      tone: 'Structured chronological index',
      timing: 'Ready to file if Stage 3 deadline lapses',
      body: [
        `CHRONOLOGICAL EVIDENCE DOSSIER — CONTRACTLOCK VERIFIED VAULT`,
        `Matter: ${deal.title} (${vertical.name})`,
        `Claimant: ${deal.yourName} | Respondent: ${deal.counterparty}`,
        `Claim Value: ${formattedClaim} (Contract Value: ${formattedTotal})`,
        `Evidence Chain Integrity: ${deal.entries.length} SHA-256 linked records | Chain Head: ${headHash}`,
        ``,
        `INDEX OF EXHIBITS:`,
        exhibitLines || 'Add entries to your Evidence Vault to populate exhibits.',
        ``,
        `VERIFICATION CERTIFICATE NOTE:`,
        `Each entry hash commits to the previous entry hash plus exact UTC timestamp, payment reference, and attachment SHA-256 digest, demonstrating zero post-hoc tampering.`,
      ].join('\n'),
    },
    {
      stage: 5,
      title: 'Bank / UPI / Platform Dispute Summary',
      channel: 'NPCI UPI Dispute / Card Chargeback / Marketplace Support',
      tone: 'Concise 1-paragraph grievance',
      timing: 'Parallel escalation for paid transactions',
      body: `Dispute regarding "${deal.title}" with ${deal.counterparty}. Paid reference(s): ${utrs}. Disputed amount: ${formattedClaim}. Issue: ${breachMeta.label}. Contemporaneous written agreement, payment receipts, and SHA-256 timestamped proof chain (Head: ${shortHash}…, ${deal.entries.length} exhibits) are attached for immediate grievance review and reversal/intervention.`,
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

export async function createSeedVaultDeals(): Promise<VaultDeal[]> {
  // Seed 1: Apartment Move-In Deposit Vault
  const d1Entries: EvidenceEntry[] = [];
  d1Entries.push(
    await sealVaultEntry(d1Entries, {
      id: 'ev_seed_1a',
      createdAt: '2026-08-01T09:15:00.000Z',
      kind: 'agreement-snapshot',
      title: '11-Month Leave & License Terms Locked',
      summary: 'Rent ₹28,000/mo, Security Deposit ₹1,50,000. Normal wear excluded; itemized bills required; 14-day refund deadline on key return.',
      amount: 150000,
    }),
  );
  d1Entries.push(
    await sealVaultEntry(d1Entries, {
      id: 'ev_seed_1b',
      createdAt: '2026-08-01T09:42:00.000Z',
      kind: 'payment-utr',
      title: 'Security Deposit NEFT/UPI Transfer',
      summary: 'Transferred ₹1,50,000 security deposit directly to landlord Rajesh Sharma HDFC account.',
      utrOrRef: 'UTR421488901234',
      amount: 150000,
    }),
  );
  d1Entries.push(
    await sealVaultEntry(d1Entries, {
      id: 'ev_seed_1c',
      createdAt: '2026-08-01T11:05:00.000Z',
      kind: 'photo-baseline',
      title: 'Day-1 Move-In Walls, Kitchen & Electricity Meter Photos',
      summary: '14 timestamped photos sealed: hairline crack in master bedroom wall, kitchen chimney grease noted, BESCOM meter reading 4812 kWh.',
      attachmentName: 'flat-402-day1-baseline.zip',
      attachmentHash: await sha256Hex('flat-402-day1-baseline-photos-2026-08-01'),
    }),
  );

  // Seed 2: Packers & Movers Vault
  const d2Entries: EvidenceEntry[] = [];
  d2Entries.push(
    await sealVaultEntry(d2Entries, {
      id: 'ev_seed_2a',
      createdAt: '2026-10-14T08:10:00.000Z',
      kind: 'whatsapp-confirm',
      title: 'All-Inclusive ₹34,000 Door-to-Door Ceiling Confirmed',
      summary: 'SwiftLine supervisor replied "Confirmed" to fixed ₹34,000 ceiling including GST, tolls, unloading, and 28 listed cartons — no post-load hike.',
      amount: 34000,
    }),
  );
  d2Entries.push(
    await sealVaultEntry(d2Entries, {
      id: 'ev_seed_2b',
      createdAt: '2026-10-14T10:30:00.000Z',
      kind: 'payment-utr',
      title: '25% Loading Advance Paid via UPI',
      summary: 'Paid ₹8,500 loading advance; remaining ₹25,500 strictly payable after intact unloading in Pune.',
      utrOrRef: 'UPI628811009451',
      amount: 8500,
    }),
  );

  // Seed 3: Wedding Photography Vault
  const d3Entries: EvidenceEntry[] = [];
  d3Entries.push(
    await sealVaultEntry(d3Entries, {
      id: 'ev_seed_3a',
      createdAt: '2026-11-02T14:20:00.000Z',
      kind: 'agreement-snapshot',
      title: '3-Day Wedding Coverage & 6-Week Album SLA Locked',
      summary: 'Total ₹1,65,000 for Haldi, Sangeet & Muhurtham. 400 edited photos + 30-spread album within 45 days. 20% held back until album delivery.',
      amount: 165000,
    }),
  );
  d3Entries.push(
    await sealVaultEntry(d3Entries, {
      id: 'ev_seed_3b',
      createdAt: '2026-11-02T14:35:00.000Z',
      kind: 'payment-utr',
      title: '30% Date-Lock Booking Advance',
      summary: 'Paid ₹49,500 booking advance to Frame & Light Studio.',
      utrOrRef: 'UTR630677120089',
      amount: 49500,
    }),
  );

  return [
    {
      id: 'vault_seed_rent',
      title: 'Flat 402, Palm Grove — Security Deposit Shield',
      verticalId: 'housing-rent',
      counterparty: 'Rajesh Sharma (Landlord)',
      yourName: 'Aarav Nair',
      currency: 'INR',
      totalAmount: 150000,
      paidAmount: 150000,
      status: 'active',
      createdAt: '2026-08-01T09:15:00.000Z',
      entries: d1Entries,
    },
    {
      id: 'vault_seed_movers',
      title: '2BHK Relocation — Bengaluru to Pune',
      verticalId: 'packers-movers',
      counterparty: 'SwiftLine Packers & Movers',
      yourName: 'Aarav Nair',
      currency: 'INR',
      totalAmount: 34000,
      paidAmount: 8500,
      status: 'at-risk',
      createdAt: '2026-10-14T08:10:00.000Z',
      entries: d2Entries,
    },
    {
      id: 'vault_seed_wedding',
      title: 'Eashwaren Apurva — Wedding Photography',
      verticalId: 'weddings-events',
      counterparty: 'Frame & Light Studio',
      yourName: 'Eashwaren Apurva Family',
      currency: 'INR',
      totalAmount: 165000,
      paidAmount: 49500,
      status: 'active',
      createdAt: '2026-11-02T14:20:00.000Z',
      entries: d3Entries,
    },
  ];
}
