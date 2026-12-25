import {Suspense} from 'react';
import type {Metadata} from 'next';
import {Header, Skeleton} from '@/app/ui';
import VaultClient from './vault-client';

export const metadata: Metadata = {
  title: 'Private Vault: your own notes on a deal — ContractLock',
  description:
    'Keep photos, recordings, payment references and replies for a deal in this browser, and write a follow-up message when a promise is not kept.',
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
