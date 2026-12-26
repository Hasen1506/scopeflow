import { Suspense } from 'react';
import type { Metadata } from 'next';
import { Header, Skeleton } from '@/app/ui';
import EventsSwitch from './events-switch';

export const metadata: Metadata = {
  title: 'Event & Wedding Collections Hub — ContractLock',
  description:
    'Organize Marriage sub-events (Engagement, Mehendi, Haldi, Sangeet, Ceremony, Reception), home renovations, and multi-vendor agreements with contact numbers, advances, and 1-tap WhatsApp locks.',
};

export default function EventsPage() {
  return (
    <>
      <Header />
      <Suspense fallback={<main id="content" tabIndex={-1} className="shell events-shell"><Skeleton cards={2} lines={3} label="Loading your events…" /></main>}>
        <EventsSwitch />
      </Suspense>
    </>
  );
}
