'use client';

import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  Calculator,
  FileCheck2,
  Fingerprint,
  Home,
  Lock,
  MessageCircle,
  Scale,
  ShieldCheck,
  UtensilsCrossed,
} from 'lucide-react';
import {UNIVERSAL_VERTICALS} from '@/lib/universal-verticals';
import {ReviewVignette} from './ui';
import {useAppLang} from './components/app-lang-provider';

const SCENARIO_META = [
  {icon: Home, href: '/check'},
  {icon: UtensilsCrossed, href: '/events'},
  {icon: Building2, href: '/hub'},
  {icon: Scale, href: '/vault'},
];

const LADDER_ICONS = [FileCheck2, MessageCircle, Fingerprint];

export default function Landing({
  onTry,
  signedIn = false,
  onOpenWorkspace,
}: {
  onTry: () => void;
  signedIn?: boolean;
  onOpenWorkspace?: () => void;
}) {
  const {strings} = useAppLang();
  const L = strings.landing;
  const openPrimaryWorkspace = onOpenWorkspace ?? onTry;

  return (
    <div className="landing">
      <section className="hero hero-split" aria-labelledby="hero-title">
        <div>
          <p className="eyebrow ruled">{L.eyebrow}</p>
          <h1 id="hero-title">
            {L.heroPre} <em>{L.heroEm}</em>
          </h1>
          <p className="tagline">{L.tagline}</p>
          <div className="actions">
            {signedIn ? (
              <button type="button" className="primary" onClick={openPrimaryWorkspace}>
                {L.ctaPrimarySignedIn}
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            ) : (
              <Link className="primary" href="/hub">
                {L.ctaPrimarySignedOut}
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
            )}
            {signedIn ? (
              <Link className="secondary" href="/hub">
                {L.ctaAllVerticals}
              </Link>
            ) : (
              <button type="button" className="secondary" onClick={onTry}>
                {L.ctaDraft}
              </button>
            )}
            <Link className="secondary" href="/vault">
              <Lock size={15} aria-hidden="true" />
              {L.ctaVault}
            </Link>
          </div>
          {!signedIn && (
            <p className="fine">
              {L.fineNoAccount}{' '}
              <Link className="help-link" href="/auth/sign-up?return_to=%2F">
                {L.fineCreateAccount}
              </Link>
              .
            </p>
          )}
        </div>
        <ReviewVignette />
      </section>

      <section className="lp-section" aria-labelledby="lp-scenarios">
        <p className="eyebrow ruled">{L.scenariosEyebrow}</p>
        <h2 id="lp-scenarios">
          {L.scenariosPre} <em>{L.scenariosEm}</em>
        </h2>
        <ul className="lp-scenarios">
          {L.scenarios.map((item, idx) => {
            const meta = SCENARIO_META[idx] ?? SCENARIO_META[0];
            const Icon = meta.icon;
            return (
              <li key={item.title} className="lp-card">
                <div className="lp-card-top">
                  <Icon size={20} aria-hidden="true" />
                  <span className="eyebrow flush">{item.eyebrow}</span>
                </div>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
                <div className="lp-card-link">
                  <Link className="help-link" href={meta.href}>
                    {item.cta} <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>

        {/* 14-Vertical Strip: horizontal swipeable chips on mobile, clean 4-col grid on desktop */}
        <div className="mt-5 rounded-[var(--r-lg)] border border-[var(--rule)] bg-[var(--surface)] p-4 md:mt-7 md:p-6">
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="eyebrow flush">{L.verticalsEyebrow}</p>
              <h3 className="mt-1 text-[17px] md:text-[20px]">{L.verticalsHeading}</h3>
            </div>
            <Link className="help-link whitespace-nowrap text-[13px]" href="/hub">
              {L.openAllDeals} <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
          <div className="mt-3 flex gap-2 overflow-x-auto border-t border-[var(--rule)] pt-3 pb-1 md:mt-4 md:grid md:grid-cols-4 md:gap-x-6 md:gap-y-2 md:overflow-visible md:pt-4">
            {UNIVERSAL_VERTICALS.map((v) => (
              <Link
                key={v.id}
                href="/hub"
                className="group flex shrink-0 flex-col rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] px-3 py-2 text-left no-underline transition hover:border-[var(--rule-strong)] md:border-0 md:bg-transparent md:px-0 md:py-1"
              >
                <span className="whitespace-nowrap text-[13px] font-medium text-[var(--ink)] group-hover:underline md:text-[14px]">
                  {v.shortName}
                </span>
                <span className="whitespace-nowrap text-[11px] text-[var(--ink-3)] md:text-[12px]">{v.category}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-section" aria-labelledby="lp-ladder">
        <p className="eyebrow ruled">{L.ladderEyebrow}</p>
        <h2 id="lp-ladder">
          {L.ladderPre} <em>{L.ladderEm}</em>
        </h2>
        <ol className="lp-ladder">
          {L.ladder.map((step, idx) => {
            const Icon = LADDER_ICONS[idx] ?? FileCheck2;
            return (
              <li key={step.rank} className="lp-ladder-item">
                <div className="lp-ladder-head">
                  <span className="eyebrow flush">{step.rank}</span>
                  <Icon size={18} aria-hidden="true" />
                </div>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </li>
            );
          })}
        </ol>
        <div className="actions section-gap">
          <Link className="secondary" href="/vault">
            <Scale size={15} aria-hidden="true" />
            {L.utilVault}
          </Link>
          <Link className="secondary" href="/msme-interest">
            <Calculator size={15} aria-hidden="true" />
            {L.utilMsme}
          </Link>
          <Link className="secondary" href="/verify">
            <ShieldCheck size={15} aria-hidden="true" />
            {L.utilVerify}
          </Link>
        </div>
      </section>

      <section className="lp-cta" aria-labelledby="lp-start">
        <div>
          <h2 id="lp-start">
            {L.ctaEndPre} <em>{L.ctaEndEm}</em>
          </h2>
          <p>{L.ctaEndSub}</p>
        </div>
        <div className="actions">
          <Link className="primary" href="/hub">
            {L.ctaEndBtn}
            <ArrowUpRight size={17} aria-hidden="true" />
          </Link>
          <button type="button" className="secondary" onClick={openPrimaryWorkspace}>
            {signedIn ? L.ctaPrimarySignedIn : L.ctaDraft}
          </button>
        </div>
      </section>
    </div>
  );
}
