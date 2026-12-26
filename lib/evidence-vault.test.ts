import test from 'node:test';
import assert from 'node:assert/strict';
import {exampleVaultDeals} from '../tests/support/example-vault';
import {
  GENESIS_HASH,
  buildDisputeEscalationPack,
  sealVaultEntry,
  verifyVaultChain,
  type EvidenceEntry,
} from './evidence-vault';

test('hash-chained evidence vault seals links and detects any tampering', async () => {
  const entries: EvidenceEntry[] = [];
  const e1 = await sealVaultEntry(entries, {
    id: 'ev_1',
    createdAt: '2026-11-01T10:00:00.000Z',
    kind: 'agreement-snapshot',
    title: 'Initial deal locked',
    summary: 'Agreed total ₹50,000 with 20% advance.',
    amount: 50000,
  });
  entries.push(e1);
  assert.equal(e1.prevHash, GENESIS_HASH);
  assert.equal(e1.entryHash.length, 64);

  const e2 = await sealVaultEntry(entries, {
    id: 'ev_2',
    createdAt: '2026-11-01T10:15:00.000Z',
    kind: 'payment-utr',
    title: 'Advance UPI transfer',
    summary: 'Paid ₹10,000 advance.',
    utrOrRef: 'UTR1122334455',
    amount: 10000,
  });
  entries.push(e2);
  assert.equal(e2.prevHash, e1.entryHash);

  const ok = await verifyVaultChain(entries);
  assert.equal(ok.valid, true);
  assert.equal(ok.totalEntries, 2);
  assert.equal(ok.brokenIndex, null);
  assert.equal(ok.headHash, e2.entryHash);

  // Tamper with the first entry's summary -> chain verification MUST fail at index 0
  const tampered = [{...entries[0], summary: 'Agreed total ₹90,000'}, entries[1]];
  const bad = await verifyVaultChain(tampered);
  assert.equal(bad.valid, false);
  assert.equal(bad.brokenIndex, 0);
});

test('seed vaults verify cleanly and produce 5-stage dispute escalation packs with real hashes', async () => {
  const seeds = await exampleVaultDeals();
  assert.equal(seeds.length, 3);
  for (const deal of seeds) {
    const check = await verifyVaultChain(deal.entries);
    assert.equal(check.valid, true, `seed deal ${deal.id} chain must verify intact`);
  }

  const pack = buildDisputeEscalationPack(seeds[0], 'deposit-withheld', 'IN');
  assert.equal(pack.stages.length, 5);
  assert.equal(pack.claimAmount, 150000);
  assert.match(pack.stages[0].body, /Rajesh Sharma/);
  assert.match(pack.stages[1].body, /UTR421488901234/);
  assert.match(pack.stages[2].body, /e-Daakhil/);
  assert.match(pack.stages[3].body, new RegExp(pack.headHash.slice(0, 14)));
});
