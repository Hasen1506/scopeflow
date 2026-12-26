// Three filled-in vault deals for tests. The app never creates them: a new vault is empty.
import {sealVaultEntry, sha256Hex, type EvidenceEntry, type VaultDeal} from '../../lib/evidence-vault';

export async function exampleVaultDeals(): Promise<VaultDeal[]> {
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
