'use client';
import dynamic from 'next/dynamic';
import {useSearchParams} from 'next/navigation';
import {useAuth} from '@/lib/auth/client';
import {useNewLook} from '../components/slots/theme-switcher';
import {Skeleton} from '../ui-core';

const waiting = <main className="shell" id="content" tabIndex={-1}><Skeleton cards={2} lines={3} /></main>;
const EventPage = dynamic(() => import('../look/event-page'), {ssr: false, loading: () => waiting});
const PlanPage = dynamic(() => import('../look/plan-page'), {ssr: false, loading: () => waiting});
const EventsHub = dynamic(() => import('./events-hub'), {loading: () => waiting});
/** The old look plans on one page. The new one opens on who said yes to what; the days, places and people are one step away. */
export default function EventsSwitch() {
  const newLook = useNewLook(), {user, loading} = useAuth(), plan = useSearchParams().get('plan') === '1';
  if (newLook && loading) return waiting;
  if (!newLook) return <main id="content" tabIndex={-1} className="shell events-shell"><EventsHub /></main>;
  const page = <PlanPage key={user?.uid ?? ''} account={user?.uid ?? null} />;
  return user && !plan ? <EventPage empty={page} /> : page;
}
