'use client';
import {usePages} from '@/app/use-work';
import Link from 'next/link';
import {useEffect, useRef, useState, type FormEvent} from 'react';
import {useAuth} from '@/lib/auth/client';
import {AuthProblem, authProblem} from '@/lib/auth/problem';
import {forgetOnSignOut} from '@/lib/private-storage';
import {zoneToAdopt} from '@/lib/time';

type Mode = 'sign-in' | 'sign-up' | 'forgot-password' | 'confirm-email';
const COPY: Record<Mode, {title: string; submit: string; busy: string}> = {
  'sign-in': {title: 'Welcome back', submit: 'Sign in', busy: 'Signing in…'},
  'sign-up': {title: 'Create your account', submit: 'Create account', busy: 'Creating your account…'},
  'forgot-password': {title: 'Reset your password', submit: 'Send reset link', busy: 'Sending the link…'},
  'confirm-email': {title: 'Confirm your email', submit: 'Send the link again', busy: 'Sending the link…'},
};
// The Firebase SDK is fetched when this page is idle or on the first press, never on other pages.
const firebase = () => import('@/lib/auth/firebase-client');

/** New projects start in the browser's time zone unless the account already has one. Best effort. */
async function adoptBrowserZone() {
  try {
    const me = await (await fetch('/api/me', {cache: 'no-store'})).json();
    const timezone = me.defaults && zoneToAdopt(me.defaults.timezone, Intl.DateTimeFormat().resolvedOptions().timeZone);
    if (timezone) await fetch('/api/workspace/account', {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({timezone})});
  } catch { /* the account can set it in Settings */ }
}

export default function AuthForm({mode, returnTo, confirmed}: {mode: Mode; returnTo: string | null; confirmed: boolean}) { const {w, rich, say} = usePages();
  const {user} = useAuth();
  const [busy, setBusy] = useState<'google' | 'email' | null>(null), [error, setError] = useState(''), [message, setMessage] = useState('');
  const [attempted, setAttempted] = useState(false), [showPassword, setShowPassword] = useState(false);
  const password = useRef<HTMLInputElement>(null);
  const copy = COPY[mode], reset = mode === 'forgot-password', confirming = mode === 'confirm-email';
  // A new account without a page to go back to starts with the short set-up.
  const destination = returnTo ?? (mode === 'sign-up' ? '/onboarding' : '/');
  const other = (path: Mode) => `/auth/${path}` + (returnTo ? '?return_to=' + encodeURIComponent(returnTo) : '');
  useEffect(() => { const t = setTimeout(() => { firebase().catch(() => {}); }, 400); return () => clearTimeout(t); }, []);

  async function run(kind: 'google' | 'email', work: (f: Awaited<ReturnType<typeof firebase>>) => Promise<boolean | void>) {
    if (busy) return;
    setBusy(kind); setError(''); setMessage('');
    try {
      const already = await work(await firebase());
      if (reset) { setMessage(w('If an account uses this email, a link to choose a new password is on its way.')); setBusy(null); return; }
      if (confirming && !already) { setMessage(w('Sent. Open the link in that email, then sign in once more. It can take a minute; check spam too.')); setBusy(null); return; }
      // Someone else was signed in here: what this browser kept for them goes first.
      if (user) forgetOnSignOut(user.uid);
      await adoptBrowserZone();
      // A full page load, so nothing rendered for the previous session is left behind.
      location.assign(destination);
    } catch (thrown) {
      const problem = authProblem(thrown, mode);
      if (problem.credentials && password.current) { password.current.value = ''; password.current.focus(); }
      setError(problem instanceof AuthProblem ? problem.message : w('Unable to sign in.'));
      setBusy(null);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    for (const field of Array.from(form.elements) as HTMLInputElement[]) if (field.name) { if (field.validity.valid) field.removeAttribute('aria-invalid'); else field.setAttribute('aria-invalid', 'true'); }
    if (!form.checkValidity()) { setAttempted(true); setError(''); form.querySelector<HTMLElement>(':invalid')?.focus(); return; }
    const data = new FormData(form), get = (k: string) => String(data.get(k) ?? '');
    const email = get('email').trim();
    void run('email', f => reset ? f.sendReset(email) : confirming ? f.resendConfirmation(email, get('password')) : mode === 'sign-up' ? f.createWithEmail(get('name').trim(), email, get('password')) : f.withEmail(email, get('password')));
  }

  return <>
    <h1>{say(copy.title)}</h1>
    {confirmed && !user?.emailVerified && <p className="muted-box" role="status">{w(user ? 'Your email is confirmed. Sign in once more to finish.' : 'Your email is confirmed. Sign in to finish.')}</p>}
    {confirming && <p className="quiet">{w('We email a link to the address you signed up with. Once it is confirmed, ContractLock can email review links to your clients for you.')}</p>}
    {user && !reset && !confirming && !(confirmed && !user.emailVerified) && <p className="muted-box auth-current" role="status">{rich('You are signed in as {b}. {link}', {b: <b>{user.email}</b>, link: <Link className="help-link" href="/">{w('Go to your projects')}</Link>})}</p>}
    {reset && <p className="quiet">{w('Enter your account’s email. We’ll send you a link to choose a new password.')}</p>}
    {!reset && !confirming && <>
      <button type="button" className="secondary auth-google-btn" disabled={!!busy} onClick={() => void run('google', f => f.withGoogle())}>
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.2 5.5-4.7 7.2l7.6 5.9c4.4-4.1 6.9-10.1 6.9-17.6z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.2C6.5 42.6 14.6 48 24 48z"/></svg>
        <span>{busy === 'google' ? w('Waiting for Google…') : w('Continue with Google')}</span>
      </button>
      <p className="auth-or"><span>{w('or use your email')}</span></p>
    </>}
    <form onSubmit={submit} className="auth-email-form" noValidate data-attempted={attempted ? '' : undefined} aria-busy={busy === 'email'}>
      {mode === 'sign-up' && <>
        <label>{w('Your name')}<input name="name" autoComplete="name" required minLength={2} maxLength={120} aria-describedby="name-hint"/></label>
        <span id="name-hint" className="field-hint">{w('At least 2 characters. Your clients see this name.')}</span>
      </>}
      <label>{w('Email')}<input key={confirming ? user?.email : ''} defaultValue={confirming ? user?.email : undefined} name="email" type="email" autoComplete="email" inputMode="email" required maxLength={254} aria-describedby="email-hint"/></label>
      <span id="email-hint" className="field-hint">{w('Enter a full email address, like name@example.com.')}</span>
      {!reset && <>
        <label className="password-label" htmlFor="auth-password">{w('Password')}</label>
        <div className="password-field">
          <input ref={password} id="auth-password" name="password" type={showPassword ? 'text' : 'password'} autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'} required minLength={mode === 'sign-up' ? 8 : 1} maxLength={128} aria-describedby="password-hint"/>
          <button type="button" className="password-toggle" aria-controls="auth-password" aria-pressed={showPassword} aria-label={showPassword ? w('Hide password') : w('Show password')} onClick={() => setShowPassword(v => !v)}>{showPassword ? w('Hide') : w('Show')}</button>
        </div>
        {mode === 'sign-up' ? <span id="password-hint" className="fine block">{w('At least 8 characters. A longer passphrase is stronger.')}</span> : <span id="password-hint" className="field-hint">{w('Enter your password.')}</span>}
      </>}
      {mode === 'sign-up' && <p className="fine auth-consent">{rich('By creating an account you agree to the {link} and the {link2}.', {link: <Link className="help-link" href="/terms">{w('Terms of use')}</Link>, link2: <Link className="help-link" href="/privacy">{w('Privacy notice')}</Link>})}</p>}
      {error && <div className="error" role="alert">{say(error)}</div>}
      {message && <p className="muted-box" role="status">{message}</p>}
      <button className="primary auth-email-submit" disabled={!!busy}>{busy === 'email' ? say(copy.busy) : say(copy.submit)}</button>
      <p className="sr-only" aria-live="polite">{busy === 'email' ? say(copy.busy) : ''}</p>
    </form>
    <div className="auth-switch">
      {mode === 'sign-in' && <><p className="fine">{rich('New here? {link}', {link: <Link className="help-link" href={other('sign-up')}>{w('Create an account')}</Link>})}</p><p className="fine"><Link className="help-link" href={other('forgot-password')}>{w('Forgot your password?')}</Link></p></>}
      {mode === 'sign-up' && <p className="fine">{rich('Already have an account? {link}', {link: <Link className="help-link" href={other('sign-in')}>{w('Sign in')}</Link>})}</p>}
      {confirming && <p className="fine">{rich('Opened the link already? {link}', {link: <Link className="help-link" href={other('sign-in')}>{w('Sign in once more')}</Link>})}</p>}
      {reset && <p className="fine">{rich('Remembered it? {link}', {link: <Link className="help-link" href={other('sign-in')}>{w('Back to sign in')}</Link>})}</p>}
    </div>
  </>;
}
