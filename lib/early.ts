// Opening the app signed in: everything the first view needs is asked for by the first lines of the page, at the same
// time and before the app's own code has arrived. Each request used to wait for the answer to the one before it (who is
// this, which account, which draft, which projects), which on a line with 0.8 s per answer made seven seconds.
// An answer is used once, by the first to ask for that address; whoever asks later asks the server.

const WHO = ['/api/auth/session', '/api/theme'];
/** What each page asks for when it opens, by its address. */
export const EARLY: Readonly<Record<string, readonly string[]>> = {
  '/': [...WHO, '/api/me', '/api/unsaved-draft', '/api/scopes', '/api/overview', '/api/templates', '/api/settings', '/api/profile', '/api/payments/claims'],
  '/money': [...WHO, '/api/overview', '/api/scopes', '/api/payments/claims'],
};
/** Older than this an answer is not used: the page was asleep, or its code took too long. */
const FRESH_MS = 20_000;

type Early = {at: number; got: Record<string, Promise<Response | null> | undefined>};
declare global { interface Window { __early?: Early } }

/** Runs inline at the top of every page (lib/inline-scripts.ts). Nothing is asked for a visitor: they have no such cookie. */
export const EARLY_SCRIPT = `try{var l=${JSON.stringify(EARLY)}[location.pathname];if(l&&/(?:^|;\\s*)contractlock_in=1/.test(document.cookie)){var g={};l.forEach(function(p){g[p]=fetch(p,{cache:'no-store'}).then(function(r){return r.ok?r:null},function(){return null})});window.__early={at:Date.now(),got:g}}}catch(e){}`;

/** The answer to a GET asked for early, or null: then ask now. A refused or failed one is asked again, so its message is heard. */
export async function takeEarly(path: string): Promise<Response | null> {
  const early = typeof window === 'undefined' ? undefined : window.__early, answer = early?.got[path];
  if (!early || !answer) return null;
  delete early.got[path];
  return Date.now() - early.at < FRESH_MS ? answer : null;
}
/** Something is being changed: what was asked for before it is no longer true. */
export function dropEarly() { if (typeof window !== 'undefined') delete window.__early; }
