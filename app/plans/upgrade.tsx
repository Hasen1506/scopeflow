'use client';
import {usePages} from '@/app/use-work';
import Link from 'next/link';
import {useEffect, useState} from 'react';
import {api} from '../ui';
import {localDay} from '@/lib/time';
import {Dialog, DialogContent, DialogDescription, DialogTitle} from '@/components/ui/dialog';
import {useAuth} from '@/lib/auth/client';
import {PLANS, planCreditSeconds, type PlanCard, type PlanId} from '@/lib/plans';
type Billing = {plan: {id: string; name: string; status: string | null; until: string | null; cap: string; source: string}; subscription: {plan: string; status: string; provider: string | null; period_end: string | null; interval: string | null} | null; checkout_pending: boolean; invoices: {id: string; number: string; amount_minor: number; currency: string; issued: string}[]};
const RECOMMENDED: PlanId = 'pro';
const rank = (id: string) => (id in PLANS ? PLANS[id as PlanId].price.INR : 0);
// M13: the signed-in account's plan badge, one action on every plan card, and ContractLock's invoices to the account.
// Signed out, each card leads to sign-up with the plan carried along; signed in, paid cards start checkout
// (or say "coming soon" while paid plans are not on sale yet).
export default function Upgrade({currency, enabled, localDouble, cards, chosen, betaName}: {currency: 'INR' | 'USD'; enabled: boolean; localDouble: boolean; cards: PlanCard[]; chosen?: string;
  /** #7: name of the free beta allowance shown above the cards, when accounts without a subscription get it. */ betaName?: string}) { const {w, rich, say, day} = usePages();
  const {user: fbUser, loading: authLoading} = useAuth();
  const [b, setB] = useState<Billing | null>(null), [signedIn, setSignedIn] = useState<boolean | null>(null), [interval, setBillEvery] = useState<'month' | 'year'>('month'), [busy, setBusy] = useState(false), [error, setError] = useState(''), [loadError, setLoadError] = useState('');
  const fbUid = fbUser?.uid ?? '';
  useEffect(() => {
    if (authLoading) return;
    let live = true;
    api('/api/me').then(async m => {
      if (!live) return;
      setSignedIn(!!m.signedIn);
      if (m.signedIn) {
        try { const billing = await api('/api/billing'); if (live) setB(billing); } catch (e) { /* UX-14: without the plan the cards have no buttons, so say why */ if (live) setLoadError((e as Error).message); }
      } else {
        setB(null);
      }
    }, () => { if (live) setSignedIn(false); });
    return () => { live = false; };
  }, [authLoading, fbUid]);
  async function buy(plan: PlanId) {
    setBusy(true); setError('');
    try { const r = await api('/api/billing/checkout', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({plan, interval, currency})}); location.assign(r.url); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  }
  // MON-01: the provider ends the renewal; the plan stays until the paid period is over.
  const [cancelling, setCancelling] = useState(false), [note, setNote] = useState('');
  async function cancelPlan() {
    setBusy(true); setError('');
    try {
      const r = await api('/api/billing/cancel', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'});
      setNote(r.until ? w('Cancelled. You keep the plan until {date}, and you will not be charged again.', {date: day(localDay(r.until))}) : w('Cancelled. You will not be charged again.'));
      setB(await api('/api/billing'));
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); setCancelling(false); }
  }
  const paying = !!b?.subscription && (b.subscription.status === 'active' || b.subscription.status === 'halted') && b.plan.source === 'subscription';
  // Razorpay sells in rupees and Stripe in dollars; unused time stays with the one that was paid.
  const [now] = useState(() => Date.now());
  const credited = b?.subscription?.provider === (currency === 'INR' ? 'razorpay' : 'stripe');
  const creditFor = (id: PlanId) => (paying && credited && currency === 'INR' ? planCreditSeconds(b!.subscription, id, interval, currency, now) : 0);
  const signUpHref = (id: PlanId) => `/auth/sign-up?plan=${id}&return_to=${encodeURIComponent(`/plans?plan=${id}&currency=${currency}`)}`;
  function action(c: PlanCard) {
    const primary = c.id === RECOMMENDED ? 'primary' : 'secondary';
    if (signedIn === null || (signedIn && !b)) return <span className="plan-action-placeholder" aria-hidden="true"/>;
    // R3-16: during early access a new account starts on the early-access allowance, not on Free.
    if (!signedIn) return <Link className={primary} href={signUpHref(c.id)}>{c.purchasable ? w('Choose {name}', {name: say(c.name)}) : betaName ? w('Start free (early access)') : w('Start free')}</Link>;
    const otherInterval = b!.plan.id === c.id && paying && b!.subscription!.status === 'active' && b!.subscription!.interval !== interval;
    if (b!.plan.id === c.id && !otherInterval) return <button type="button" className="secondary" disabled>{w('Current plan')}</button>;
    if (!c.purchasable) return <Link className="secondary" href="/">{w('Open projects')}</Link>;
    if (!enabled) return <><button type="button" className={primary} disabled aria-describedby={'soon-' + c.id}>{w('Upgrade to {name}', {name: say(c.name)})}</button><span id={'soon-' + c.id} className="fine block">{w('Free during early access')}</span></>;
    return <button type="button" className={primary} disabled={busy} onClick={() => void buy(c.id)}>{otherInterval ? w(interval === 'year' ? 'Switch to yearly' : 'Switch to monthly') : w(rank(c.id) < rank(b!.plan.id) ? 'Change to {name}' : 'Upgrade to {name}', {name: PLANS[c.id].name})}</button>;
  }
  const until = b?.plan.until ? day(localDay(b.plan.until)) : '';
  return <>
    {signedIn === false && !authLoading && !fbUser && <p className="fine section-gap">{rich('Already have an account? {link} to see your plan or upgrade.', {link: <Link className="help-link" href="/auth/sign-in?return_to=%2Fplans">{w('Sign in')}</Link>})}</p>}
    {b && <section className="section-gap" aria-labelledby="h-your-plan">
      <h2 id="h-your-plan">{w('Your plan:')}{' '}<span className="stage-chip" data-testid="plan-badge">{say(b.plan.name)}</span></h2>
      <p className="fine">{say(b.plan.cap)}. {b.plan.status === 'halted' ? w(until ? 'Your last payment failed; you keep {name} until {date} while the payment is retried.' : 'Your last payment failed; you keep {name} while the payment is retried.', {name: say(b.plan.name), date: until}) : b.plan.status === 'cancelled' ? w(until ? 'Cancelled: you keep {name} until {date}.' : 'Cancelled: you keep {name}.', {name: say(b.plan.name), date: until}) : b.plan.source === 'lapsed' ? w('Your subscription ended, so the account is on Free.') : betaName && b.plan.source === 'server_default' && b.plan.name === betaName ? w('Free during early access, as described above.') : ''}</p>
      {note && <p className="muted-box" role="status">{note}</p>}
      {paying && <p className="fine">{w('Another plan replaces this one as soon as it is paid.')} {credited ? w('The time left on this one counts towards it, so you never pay twice for it.') : w('The time left on this one is not carried over to a plan in another currency.')}</p>}
      {paying && <p><button type="button" className="secondary" onClick={() => setCancelling(true)}>{w('Cancel {name}', {name: say(b.plan.name)})}</button></p>}
      <Dialog open={cancelling} onOpenChange={o => { if (!busy) setCancelling(o); }}><DialogContent>
        <DialogTitle>{w('Cancel {name}?', {name: say(b.plan.name)})}</DialogTitle>
        <DialogDescription>{b.plan.status === 'halted' ? w('Your last payment failed, so the plan ends now.') : w(until ? 'You keep {name} until {date} and are not charged again.' : 'You keep {name} and are not charged again.', {name: say(b.plan.name), date: until})} {w('Your projects, records and client links stay. On the Free plan you can’t start a new project while you have more than {n} active.', {n: PLANS.free.limits.projects})}</DialogDescription>
        <div className="actions"><button type="button" className="secondary" disabled={busy} onClick={() => setCancelling(false)}>{w('Keep {name}', {name: say(b.plan.name)})}</button><button type="button" className="primary danger" disabled={busy} onClick={() => void cancelPlan()}>{busy ? w('Cancelling…') : w('Cancel the plan')}</button></div>
      </DialogContent></Dialog>
      {localDouble && <p className="fine">{w('Test checkout: no real payment is taken here.')}</p>}
    </section>}
    <div className="actions section-gap" role="group" aria-label={w('Billing interval')}>
      <button type="button" className={interval === 'month' ? 'primary' : 'secondary'} aria-pressed={interval === 'month'} onClick={() => setBillEvery('month')}>{w('Monthly')}</button>
      <button type="button" className={interval === 'year' ? 'primary' : 'secondary'} aria-pressed={interval === 'year'} onClick={() => setBillEvery('year')}>{w('Yearly · save 17%')}</button>
    </div>
    {loadError && <p className="error" role="alert">{w('Your plan could not be loaded: {message} Reload the page to try again.', {message: say(loadError)})}</p>}
    {error && <p className="error" role="alert">{say(error)}</p>}
    <div className="plan-grid section-gap">
      {cards.map(c => {
        const showYearly = interval === 'year' && !!c.yearlyPrice;
        return <section key={c.id} className={'editor plan-card' + (c.id === RECOMMENDED ? ' is-recommended' : '') + (c.id === chosen ? ' is-chosen' : '')} aria-labelledby={'plan-' + c.id} data-plan={c.id}>
          {c.id === RECOMMENDED && <span className="plan-flag">{w('Recommended')}</span>}
          <p className="eyebrow" id={'plan-' + c.id}>{say(c.name).toUpperCase()}</p>
          <p className="price">{showYearly ? c.yearlyPrice : c.price}{c.per && <small> / {say(showYearly ? 'year' : c.per)}</small>}</p>
          {c.yearly && <p className="quiet">{showYearly && c.yearlyMonthlyEq ? w('Works out to {v} / month (2 months free)', {v: c.yearlyMonthlyEq}) : say(c.yearly)}</p>}
          <p className="quiet section-gap">{say(c.blurb)}</p>
          <ul className="bullets">{c.lines.map(l => <li key={l}>{say(l)}</li>)}</ul>
          {c.soon.length > 0 && <div className="plan-soon" data-testid={'plan-soon-' + c.id}><p className="eyebrow section-gap" id={'soon-list-' + c.id}>{w('Coming soon · not included yet')}</p><ul className="bullets quiet" aria-labelledby={'soon-list-' + c.id}>{c.soon.map(l => <li key={l}>{say(l)}</li>)}</ul></div>}
          <div className="plan-action">{action(c)}</div>
          {signedIn && enabled && c.purchasable && creditFor(c.id) > 0 && !(b!.plan.id === c.id && b!.subscription!.interval === interval) && <p className="fine">{w('Starts today. First payment on {date}, for the time you already paid.', {date: day(localDay(new Date(now + creditFor(c.id) * 1000).toISOString()))})}</p>}
        </section>;
      })}
    </div>
    {b && b.invoices.length > 0 && <section className="section-gap"><h3>{w('Your ContractLock invoices')}</h3><ul className="bullets">{b.invoices.map(i => <li key={i.id}><Link className="help-link" href={`/plans/invoices/${i.id}`}>{i.number}</Link> · {i.issued.slice(0, 10)} · {(i.amount_minor / 100).toFixed(2)} {i.currency}</li>)}</ul></section>}
  </>;
}
