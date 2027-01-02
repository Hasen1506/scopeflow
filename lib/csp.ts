import {createHash, randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {SESSION_SCRIPT} from './inline-scripts';
import {SENDER_LOOK_SCRIPT} from './theme';

// SEC-13: the page's content security policy. A browser runs an inline script only when it is one of ours: pages built
// for each request carry a one-time mark (nonce) that Next.js puts on its own scripts, and pages built in advance, which
// cannot, are allowed by the fingerprint of each inline script they were built with. So words a person typed can never
// run as a script, even where one day they were written into a page without being escaped.
// style-src keeps 'unsafe-inline': React writes style attributes, and a style cannot read or send anything by itself
// while images, fonts and requests may only go to the addresses below.
const production = process.env.NODE_ENV === 'production';
// The sign-in test double (tests/support/firebase-auth.mjs); only a localhost address is ever added.
const authDouble = /^http:\/\/(?:localhost|127\.0\.0\.1):\d+$/.test(process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR ?? '') ? ' ' + process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR : '';

/** The whole policy. `inline`: what may run inline ('nonce-…', 'sha256-…'); nothing does without it. `next dev` needs more. */
export function contentSecurityPolicy(inline: string[] = [], isProduction = production) {
  return [
    "default-src 'self'",
    `script-src 'self' ${isProduction ? inline.map(s => `'${s}' `).join('') : "'unsafe-inline' 'unsafe-eval' "}https://checkout.razorpay.com https://apis.google.com`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://cdn.razorpay.com https://lh3.googleusercontent.com",
    "font-src 'self' data:",
    // PR F: Razorpay Checkout + Firebase Auth endpoints for Google & Email sign-in.
    `connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://apis.google.com https://www.googleapis.com${authDouble}`,
    'frame-src https://api.razorpay.com https://checkout.razorpay.com https://*.firebaseapp.com https://accounts.google.com',
    // Nobody may frame the app: a page that can be framed can trick a client into pressing Approve
    // (clickjacking). Only `next dev` allows it, for the AI Studio preview.
    ...(isProduction ? ["frame-ancestors 'none'"] : []),
    "object-src 'none'",
    "base-uri 'self'",
    // The OAuth consent form redirects to the connecting app (https, or loopback for local clients).
    "form-action 'self' https: http://localhost:* http://127.0.0.1:*",
    "manifest-src 'self'",
    "worker-src 'self' blob:",
  ].join('; ');
}

const fingerprint = (script: string) => 'sha256-' + createHash('sha256').update(script, 'utf8').digest('base64');
/** The fingerprint of every script written into a page; scripts with an address and data (JSON) are not run inline. */
export function inlineScripts(html: string) {
  const out = new Set<string>();
  for (const [, attributes, script] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/(?:^|\s)src\s*=/i.test(attributes)) continue;
    const type = /\btype\s*=\s*"([^"]*)"/i.exec(attributes)?.[1];
    if (!type || /^(module|text\/javascript)$/i.test(type)) out.add(fingerprint(script));
  }
  return [...out];
}

const built = (path: string) => { try { return readFileSync(join(/* turbopackIgnore: true */ process.cwd(), '.next', path), 'utf8'); } catch { return null; } };
let prerendered: Set<string> | null | undefined;
const pages = new Map<string, string[] | undefined>();
/** The inline scripts of a page built in advance, null for a page built on each request, undefined when the build cannot be read. */
function builtPage(pathname: string) {
  // Only names out of Next's own list become a file name.
  if (prerendered === undefined) {
    const list = built('prerender-manifest.json');
    try { prerendered = list === null ? null : new Set(Object.keys((JSON.parse(list) as {routes?: object}).routes ?? {})); }
    catch { prerendered = null; }
    if (!prerendered) console.error('[contractlock:csp] The list of pages built in advance cannot be read; inline scripts are not restricted.');
  }
  if (!prerendered) return undefined;
  if (!prerendered.has(pathname)) return null;
  if (!pages.has(pathname)) { const html = built(`server/app${pathname === '/' ? '/index' : pathname}.html`); pages.set(pathname, html === null ? undefined : inlineScripts(html)); }
  return pages.get(pathname);
}
const OURS = [SESSION_SCRIPT, SENDER_LOOK_SCRIPT].map(fingerprint);
/** The policy for one page. An unknown address shows the not-found page, and any page can end in the error page; both are built in advance. */
export function pagePolicy(pathname: string) {
  const page = builtPage(pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname);
  // A page whose scripts we do not know would stand still. Better the policy of before than an app nobody can use.
  if (page === undefined) return contentSecurityPolicy(['unsafe-inline']);
  const nonce = page ? null : 'nonce-' + randomBytes(16).toString('base64');
  return contentSecurityPolicy([...new Set([...(nonce ? [nonce] : page!), ...OURS, ...(nonce ? builtPage('/_not-found') ?? [] : []), ...(builtPage('/_global-error') ?? [])])]);
}
