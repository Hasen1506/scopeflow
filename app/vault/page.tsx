import {Suspense} from 'react';
import type {Metadata} from 'next';
import {Header, Skeleton} from '@/app/ui';
import VaultClient from './vault-client';

export const metadata: Metadata = {
  title: 'Private Evidence Vault & Dispute Escalator — ContractLock',
  description:
    'Save photos, videos, call recordings, voice notes, and payment UTRs privately on your device with silent tamper-checking and 5-stage dispute notices for Small Claims or e-Daakhil.',
};

export default function VaultPage() {
  return (
    <>
      <Header />
      <main id="content" tabIndex={-1} className="shell">
        <Suspense
          fallback={
            <div className="py-12">
              <Skeleton cards={2} lines={4} label="Loading Evidence Vault…" />
            </div>
          }
        >
          <VaultClient />
        </Suspense>
      </main>
    </>
  );
}
