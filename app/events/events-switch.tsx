'use client';
import dynamic from 'next/dynamic';
import {useSearchParams} from 'next/navigation';
import {useAuth} from '@/lib/auth/client';
import {useNewLook} from '../components/slots/theme-switcher';
import {useAppLang} from '../components/app-lang-provider';
import {Skeleton} from '../ui-core';

const waiting = <main className="shell" id="content" tabIndex={-1}><Skeleton cards={2} lines={3} /></main>;
const EventPage = dynamic(() => import('../look/event-page'), {ssr: false, loading: () => waiting});
const PlanPage = dynamic(() => import('../look/plan-page'), {ssr: false, loading: () => waiting});
const EventsHub = dynamic(() => import('./events-hub'), {loading: () => waiting});
/** The old look plans on one page. The new one opens on who said yes to what; the days, places and people are one step away.
 * The old page is in English only, so in any other language its owner plans on the newer one, in the older colours. */
export default function EventsSwitch() {
  const newLook = useNewLook(), {lang} = useAppLang(), {user, loading} = useAuth(), plan = useSearchParams().get('plan') === '1';
  if ((newLook || lang !== 'en') && loading) return waiting;
  if (!newLook && lang === 'en') return <main id="content" tabIndex={-1} className="shell events-shell"><EventsHub /></main>;
  const page = <PlanPage key={user?.uid ?? ''} account={user?.uid ?? null} />;
  return newLook && user && !plan ? <EventPage empty={page} /> : page;
}
