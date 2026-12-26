'use client';

import Link from 'next/link';
import {useState} from 'react';
import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import {ArrowRight, Building2, Check, FileCheck2, Home, Lock, ShieldCheck, UtensilsCrossed} from 'lucide-react';

interface ShowcaseScenario {
  id: string;
  tab: string;
  icon: typeof Home;
  kicker: string;
  badge: string;
  title: string;
  subtitle: string;
  items: {label: string; value: string}[];
  totalLabel: string;
  totalValue: string;
  sealTop: string;
  sealMid: string;
  sealMeta: string;
  slipTone: 'shield' | 'change';
  slipTitle: string;
  slipStatus: string;
  slipDetail: string;
  ctaLabel: string;
  ctaHref: string;
}

const SCENARIOS: ShowcaseScenario[] = [
  {
    id: 'scope',
    tab: 'Client scope',
    icon: Building2,
    kicker: 'Project scope · Fixed fee',
    badge: 'Version 2 · approved',
    title: 'Website Redesign & Build',
    subtitle: '50% deposit, 2 rounds of changes',
    items: [
      {label: 'Design system & 6 responsive pages', value: '₹72,000'},
      {label: 'Next.js build, CMS & launch handover', value: '₹48,000'},
      {label: 'Included review rounds (2 rounds)', value: 'Included'},
    ],
    totalLabel: 'Project fee',
    totalValue: '₹1,20,000',
    sealTop: 'Approved',
    sealMid: 'by client',
    sealMeta: 'signed',
    slipTone: 'change',
    slipTitle: 'Change order #1',
    slipStatus: 'Waiting for client',
    slipDetail: '+2 extra landing pages · +₹18,000',
    ctaLabel: 'Start from a template',
    ctaHref: '/templates',
  },
  {
    id: 'rental',
    tab: 'Apartment deposit',
    icon: Home,
    kicker: 'Rent and deposit',
    badge: 'Confirmed in writing',
    title: 'Flat 402, Palm Grove',
    subtitle: 'What the tenant and landlord agreed',
    items: [
      {label: 'Security deposit, paid by UPI', value: '₹1,50,000'},
      {label: 'Photos of walls and meters on day one', value: 'Attached'},
      {label: 'Return window after key handover', value: '15 days'},
    ],
    totalLabel: 'Deposit to come back',
    totalValue: '₹1,50,000',
    sealTop: 'Confirmed',
    sealMid: 'by reply',
    sealMeta: 'WhatsApp',
    slipTone: 'shield',
    slipTitle: 'Clause to question',
    slipStatus: 'Changed',
    slipDetail: '“One month’s rent for painting” → actual bills only',
    ctaLabel: 'Check rental terms',
    ctaHref: '/check',
  },
  {
    id: 'catering',
    tab: 'Wedding',
    icon: UtensilsCrossed,
    kicker: 'Wedding · 6 events',
    badge: '3 vendors',
    title: 'Our wedding',
    subtitle: 'Haldi · Sangeet · Ceremony · Reception',
    items: [
      {label: 'Reception catering', value: '₹3,40,000'},
      {label: 'Mandap and Haldi decor', value: '₹2,10,000'},
      {label: 'Photo and film, 6 events', value: '₹1,85,000'},
    ],
    totalLabel: 'Agreed with vendors',
    totalValue: '₹7,35,000',
    sealTop: 'Confirmed',
    sealMid: 'by all',
    sealMeta: '3 vendors',
    slipTone: 'change',
    slipTitle: '25 more guests',
    slipStatus: 'Confirmed',
    slipDetail: '+₹21,250 at the same price per plate',
    ctaLabel: 'Plan an event',
    ctaHref: '/events',
  },
];

export function HeroShowcase() {
  const [index, setIndex] = useState(0);
  const reduced = useReducedMotion();
  const active = SCENARIOS[index];

  const ease: [number, number, number, number] = [0.16, 1, 0.3, 1];

  return (
    <div
      className="vignette-card hero-showcase"
    >
      <div className="hs-tabs" role="tablist" aria-label="Example agreements">
        {SCENARIOS.map((s, i) => {
          const Icon = s.icon;
          const selected = i === index;
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={selected}
              className={`hs-tab${selected ? ' is-active' : ''}`}
              onClick={() => setIndex(i)}
            >
              <Icon size={13} aria-hidden="true" />
              <span>{s.tab}</span>
            </button>
          );
        })}
      </div>

      <div className="vc-doc hs-doc" role="tabpanel" aria-label={active.tab}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={active.id}
            initial={reduced ? {opacity: 1} : {opacity: 0, y: 10}}
            animate={{opacity: 1, y: 0}}
            exit={reduced ? {opacity: 1} : {opacity: 0, y: -8}}
            transition={{duration: reduced ? 0 : 0.24, ease}}
          >
            <div className="vc-head hs-head">
              <span className="hs-kicker">{active.kicker}</span>
              <span className="hs-status">
                {active.slipTone === 'shield' ? (
                  <ShieldCheck size={12} aria-hidden="true" />
                ) : (
                  <Lock size={12} aria-hidden="true" />
                )}
                {active.badge}
              </span>
            </div>

            <div className="hs-title-block">
              <p className="vc-title hs-title">{active.title}</p>
              <p className="hs-subtitle">{active.subtitle}</p>
            </div>

            <ul className="vc-items hs-items">
              {active.items.map((item, idx) => (
                <motion.li
                  key={item.label}
                  initial={reduced ? {opacity: 1} : {opacity: 0, x: -6}}
                  animate={{opacity: 1, x: 0}}
                  transition={{duration: reduced ? 0 : 0.2, delay: reduced ? 0 : 0.04 * (idx + 1), ease}}
                >
                  <Check size={15} aria-hidden="true" />
                  <span>{item.label}</span>
                  <span className="vc-amt">{item.value}</span>
                </motion.li>
              ))}
            </ul>

            <div className="vc-total hs-total">
              <div className="hs-total-copy">
                <span>{active.totalLabel}</span>
                <strong>{active.totalValue}</strong>
              </div>
              <motion.div
                className="vc-seal hs-seal"
                initial={reduced ? {opacity: 1} : {opacity: 0, scale: 1.22, rotate: -18}}
                animate={{opacity: 1, scale: 1, rotate: -10}}
                transition={
                  reduced
                    ? {duration: 0}
                    : {type: 'spring', stiffness: 360, damping: 22, delay: 0.14}
                }
              >
                <span className="vc-seal-top">{active.sealTop}</span>
                <span className="vc-seal-mid">{active.sealMid}</span>
                <span className="vc-seal-date">{active.sealMeta}</span>
              </motion.div>
            </div>
          </motion.div>
        </AnimatePresence>

        <div className="hs-foot">
          <span className="hs-foot-note">
            <FileCheck2 size={13} aria-hidden="true" />
            Example
          </span>
          <Link className="hs-foot-link" href={active.ctaHref}>
            {active.ctaLabel}
            <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </div>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={`slip-${active.id}`}
          className={`vc-slip hs-slip${active.slipTone === 'shield' ? ' is-shield' : ''}`}
          initial={reduced ? {opacity: 1} : {opacity: 0, y: 12, rotate: -3.5}}
          animate={{opacity: 1, y: 0, rotate: -1.8}}
          exit={reduced ? {opacity: 1} : {opacity: 0, y: 6}}
          transition={{duration: reduced ? 0 : 0.24, delay: reduced ? 0 : 0.1, ease}}
        >
          <span className="vc-pin" aria-hidden="true" />
          <strong>{active.slipTitle}</strong>
          <span className="vc-slip-body">{active.slipDetail}</span>
          <span className={`vc-pending${active.slipTone === 'shield' ? ' is-ok' : ''}`}>{active.slipStatus}</span>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
