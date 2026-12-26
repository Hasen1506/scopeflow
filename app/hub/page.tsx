import type {Metadata} from 'next';
import {Header} from '@/app/ui';
import {UNIVERSAL_VERTICALS} from '@/lib/universal-verticals';
import HubClient from './hub-client';

export const metadata: Metadata = {
  title: 'Check a quote before you pay — ContractLock',
  description:
    'Paste a quote for rent, movers, a used car, a wedding vendor or client work. See what is missing or risky, and write down the terms you want before you pay.',
};

export default async function HubPage({searchParams}: {searchParams: Promise<{deal?: string | string[]}>}) {
  const {deal} = await searchParams;
  const initialId = UNIVERSAL_VERTICALS.find((v) => v.id === deal)?.id;
  return (
    <>
      <Header />
      <main id="content" tabIndex={-1} className="shell">
        <HubClient key={initialId} initialId={initialId} />
      </main>
    </>
  );
}
