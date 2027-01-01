'use client';
// "Jump to" links for a long settings page: one link per section heading (h2 with an id) inside the
// nearest <main>, collected after render so it always matches the sections actually shown.
import {usePages} from '@/app/use-work';
import {useEffect, useRef, useState} from 'react';

export function SectionNav({refreshKey}: {refreshKey?: unknown}) { const {w} = usePages();
  const ref = useRef<HTMLElement>(null);
  const jumped = useRef(false);
  const [items, setItems] = useState<{id: string; label: string}[]>([]);
  useEffect(() => {
    const root = ref.current?.closest('main');
    if (!root) return;
    const next = [...root.querySelectorAll<HTMLHeadingElement>('h2[id]')].map(h => ({id: h.id, label: (h.textContent || '').trim()})).filter(x => x.label);
    // Collected from the DOM after render: the sections depend on the account's mode and data.
    setItems(next);
    // A link to one section (/account#h-business): the section is drawn after the browser looked for it.
    if (!jumped.current && next.length) { const to = next.find(x => '#' + x.id === location.hash); if (to) { jumped.current = true; document.getElementById(to.id)?.scrollIntoView({block: 'start'}); } }
  }, [refreshKey]);
  return <nav ref={ref} className="section-nav" aria-label={w('On this page')} hidden={items.length < 4}>
    <ul>{items.map(x => <li key={x.id}><a href={'#' + x.id}>{x.label}</a></li>)}</ul>
  </nav>;
}
