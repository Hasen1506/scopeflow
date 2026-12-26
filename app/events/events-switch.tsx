'use client';
import dynamic from 'next/dynamic';
import {useSearchParams} from 'next/navigation';
import Link from 'next/link';
import {useAuth} from '@/lib/auth/client';
import {useNewLook} from '../components/slots/theme-switcher';
import {usePayerWords} from '../look/words';
import {Skeleton} from '../ui-core';
import EventsHub from './events-hub';

const EventPage = dynamic(() => import('../look/event-page'), {ssr: false, loading: () => <main className="shell" id="content"><Skeleton cards={2} lines={3} /></main>});
/** The old look plans on one page. The new one opens on who said yes to what; the plan itself is one step away, and the same. */
export default function EventsSwitch() {
  const newLook = useNewLook(), {user, loading} = useAuth(), {p} = usePayerWords(), plan = useSearchParams().get('plan') === '1';
  const hub = <main id="content" tabIndex={-1} className="shell events-shell">{newLook && plan && user && <p><Link className="help-link" href="/events">{p.backEvent}</Link></p>}<EventsHub /></main>;
  if (newLook && loading) return <main className="shell" id="content" tabIndex={-1}><Skeleton cards={2} lines={3} /></main>;
  return newLook && user && !plan ? <EventPage empty={hub} /> : hub;
}
