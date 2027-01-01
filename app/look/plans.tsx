'use client';
import Link from 'next/link';
import {useEffect, useState} from 'react';
import {api} from '../ui-core';
import type {EventCollection} from '@/lib/event-collections';
import {notBooked} from '@/lib/event-plan';
import {usePayerWords} from './payer-words';
import s from './look.module.css';

/** The events someone is planning, on Today, so a wedding with nine vendors is one line there and one step away. */
export function Plans() {
  const {p, fill, day} = usePayerWords(), [plans, setPlans] = useState<EventCollection[]>([]);
  // Nothing is said when this fails: Today is complete without it, and the page itself says what went wrong.
  useEffect(() => { let live = true; api('/api/events').then(d => { if (live) setPlans((d as {collections: EventCollection[]}).collections); }, () => {}); return () => { live = false; }; }, []);
  if (!plans.length) return null;
  return <section className={s.block} aria-labelledby="plans-h"><h2 id="plans-h">{p.planning}</h2>
    <ul className={s.rows}>{plans.map(c => <li key={c.id} className={s.plan}>
      <div><h3><Link className={s.name} href={'/events?id=' + encodeURIComponent(c.id)}>{c.title}</Link></h3><p>{[/^\d{4}-\d\d-\d\d$/.test(c.startDate) && day(c.startDate), c.city].filter(Boolean).join(', ')}</p></div>
      <p>{(n => n === 1 ? p.people1 : n > 1 ? fill(p.peopleN, {n}) : p.noVendors)(c.vendors.filter(v => !notBooked(v)).length)}</p>
    </li>)}</ul></section>;
}
