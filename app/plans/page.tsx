import {rich, said, w} from '@/app/page-words';
import type {Metadata} from 'next';
import {headers} from 'next/headers';
import Link from 'next/link';
import {Header} from '../ui';
import {ALL_PLANS_INCLUDE, activePlan, defaultPlanNote, planCards} from '@/lib/plans';
import {billingStatus, buysFromIndia} from '@/lib/billing';
import {formatMoney} from '@/lib/currency';
import {getUser} from '@/lib/auth/server';
import {db} from '@/lib/server';
import Upgrade from './upgrade';

export const metadata: Metadata = {title: 'Plans — ContractLock', description: 'What ContractLock costs: a free plan for your first agreements, and paid plans with more projects and history. Your clients never pay or need an account.'};

// L13/M13: the Plans page renders from the PLANS table (lib/plans.ts), the same table the caps are
// enforced from. Paid plans are bought here (Razorpay Subscriptions for INR, Stripe Billing
// otherwise); <Upgrade/> shows the signed-in account's plan badge and each card's action.
type Props = {searchParams: Promise<{currency?: string; checkout?: string; plan?: string}>};
export const dynamic = 'force-dynamic';

/**
 * Server-setup detail (which keys are missing) is for the operator only: a signed-in email in SCOPEFLOW_ADMIN_EMAILS,
 * or a local server that opts in with SCOPEFLOW_DEV_OPERATOR=1. N9: never inferred from NODE_ENV, so a preview or
 * staging deploy run with `next dev` does not show env names to visitors.
 */
async function operatorView() {
 if (process.env.SCOPEFLOW_DEV_OPERATOR === '1') return true;
 const admins = (process.env.SCOPEFLOW_ADMIN_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
 if (!admins.length) return false;
 try { const user = await getUser(); return !!user?.emailVerified && admins.includes(user.email.toLowerCase()); } catch { return false; }
}

/** `fixed`: the account is known to be in India, so it pays in rupees (MON-PAY-17b) and there is nothing to choose. */
async function inIndia(): Promise<{india: boolean; fixed?: boolean}> {
 try {
  const user = await getUser();
  if (user && await buysFromIndia(user.userId)) return {india: true, fixed: true};
  const row = user && await db().prepare('SELECT country FROM account_settings WHERE owner=?').bind(user.userId).first<{country: string | null}>();
  if (row?.country) return {india: row.country === 'IN'};
 } catch { /* signed out, or no database: the browser says it */ }
 const accept = (await headers()).get('accept-language') ?? '', first = accept.split(',')[0];
 return {india: /-IN\b/i.test(accept) || !/-[A-Z]{2}\b/i.test(first)};
}

export default async function Plans({searchParams}: Props){
 const q = await searchParams, asked = q.currency?.toUpperCase();
 // Without a choice, prices follow the account's country, else the browser's region: rupees in India, dollars elsewhere.
 const place = await inIndia(), currency = place.fixed ? 'INR' : asked === 'USD' || asked === 'INR' ? asked : place.india ? 'INR' : 'USD';
 // #26: whole prices without paise/cents (₹299, not ₹299.00).
 const money = (n: number) => { const s = formatMoney(n, currency); return Number.isInteger(n) ? s.replace(/[.,]00(?=\D*$)/, '') : s; };
 const cards = planCards(currency, money), billing = billingStatus();
 const beta = defaultPlanNote(activePlan(), cards.map(c => c.id));
 const operator = !billing.enabled && await operatorView();
 const chosen = cards.some(c => c.id === q.plan) ? q.plan : undefined;
 return <><Header/><main id="content" tabIndex={-1} className="shell">
  <header className="page-top"><h1>{w('Plans')}</h1><p className="lead">{billing.enabled ? w('Upgrade any time; your projects and records stay as they are. Cancel and you keep the plan until the end of the paid period.') : <>{rich('Every feature is free during early access, so there is nothing to pay yet. Want a paid plan when checkout opens? {link}.', {link: <Link className="help-link" href="/support">{w('Contact us')}</Link>})}</>}{' '}{w('Your clients never pay to review.')} {currency === 'INR' ? w('Prices include GST.') : w('Prices in US dollars.')}</p></header>
  {operator && billing.reason && <p className="muted-box" data-testid="operator-billing-note"><strong>{w('Operator note (only you see this):')}</strong> {billing.reason}</p>}
  {q.checkout === 'done' && <p className="muted-box" role="status">{w('Payment received. Your plan updates as soon as the payment provider confirms it, usually within a minute.')}</p>}
  {q.checkout === 'cancelled' && <p className="muted-box" role="status">{w('Checkout cancelled. Nothing was charged.')}</p>}
  {!place.fixed && <nav className="actions section-gap" aria-label="Show prices in">
   <Link className={currency === 'INR' ? 'primary' : 'secondary'} href="/plans?currency=INR" aria-current={currency === 'INR' ? 'page' : undefined}>{w('Indian rupees')}</Link>
   <Link className={currency === 'USD' ? 'primary' : 'secondary'} href="/plans?currency=USD" aria-current={currency === 'USD' ? 'page' : undefined}>{w('US dollars')}</Link>
  </nav>}
  {beta && <section className="muted-box section-gap" aria-labelledby="h-beta" data-testid="beta-note"><h2 id="h-beta" className="h-sub">{said(beta.title)}</h2><p>{said(beta.body)}</p></section>}
  <Upgrade currency={currency} enabled={billing.enabled} localDouble={billing.local_double} cards={cards} chosen={chosen} betaName={beta ? activePlan().name : undefined}/>
  {/* R3-03: no feature is gated by plan, so the shared features are said once; the cards list only the limits that differ. */}
  <section className="section-gap" aria-labelledby="h-all-plans" data-testid="all-plans-include"><h2 id="h-all-plans" className="h-sub">{w('All plans include')}</h2><ul className="bullets">{ALL_PLANS_INCLUDE.map(f => <li key={f}>{said(f)}</li>)}</ul><p className="fine">{w('Plans differ only in the limits on each card.')}</p></section>
  <p className="fine section-gap">{rich('Deposits you ask a client for are separate from your plan: they go straight to your own payment account. See the {link}.', {link: <Link className="help-link" href="/terms">{w('terms')}</Link>})}</p>
  <p className="fine section-gap"><Link className="help-link" href="/">{w('Back to projects')}</Link></p>
 </main></>;
}
