import type {Metadata} from 'next';
import {Header} from '@/app/ui';
import HubClient from './hub-client';

export const metadata: Metadata = {
  title: 'All 14 Deal Verticals & Quote Scanner — ContractLock',
  description:
    'Scan messy WhatsApp quotes, paper estimates, or screenshots across 14 everyday verticals — renting, packers & movers, weddings, interiors, used vehicles, personal IOUs, healthcare, education, travel, B2B wholesale & more. Spot traps, quantify exposure, and seal SHA-256 proof in 30 seconds.',
};

export default function HubPage() {
  return (
    <>
      <Header />
      <main id="content" tabIndex={-1} className="shell">
        <HubClient />
      </main>
    </>
  );
}
