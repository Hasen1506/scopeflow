import type {EventCollection, EventVendor} from './event-collections';
import type {Version} from './scope';
import {serverNow} from './server-clock';

// An event vendor and the agreement made with them. "Get a yes" opens the editor on another page, so which vendor it
// was for is remembered on this device (ids only, no names) until the agreement exists; then the two are joined.
export const EVENT_LINK_KEY = 'scopeflow:event-link';
/** The question carried from the plan to the event page (lib/event-plan.ts). Both leave this browser on sign-out. */
export const PLAN_ASK_KEY = 'contractlock:plan-ask';
type Going = {collection: string; vendor: string; at: string};
export function rememberVendor(collection: string, vendor: string) {
  try { localStorage.setItem(EVENT_LINK_KEY, JSON.stringify([...going().filter(g => g.vendor !== vendor), {collection, vendor, at: new Date(+serverNow() - 2000).toISOString()}].slice(-20))); } catch { /* the reader can still pick the agreement by hand */ }
}
export function going(): Going[] {
  try { const v = JSON.parse(localStorage.getItem(EVENT_LINK_KEY) ?? '[]'); return Array.isArray(v) ? v.filter((g): g is Going => !!g && [g.collection, g.vendor, g.at].every(x => typeof x === 'string')) : []; } catch { return []; }
}
export function arrived(vendors: string[]) {
  try { localStorage.setItem(EVENT_LINK_KEY, JSON.stringify(going().filter(g => !vendors.includes(g.vendor)))); } catch { /* it is matched again next time, to the same agreement */ }
}
const same = (a: string, b: string) => !!a.trim() && a.trim().toLowerCase() === b.trim().toLowerCase();
/** Vendors whose agreement was written since: the same name, first saved after "Get a yes" was pressed, and nobody else's yet. */
export function joined(collection: EventCollection, scopes: Pick<Version, 'project_id' | 'created' | 'version' | 'content'>[], waiting: Going[]): {vendor: string; project: string}[] {
  const taken = new Set(collection.vendors.map(v => v.projectId).filter(Boolean)), out: {vendor: string; project: string}[] = [];
  for (const g of waiting) {
    const vendor = g.collection === collection.id ? collection.vendors.find(v => v.id === g.vendor && !v.projectId) : null;
    const found = vendor && scopes.filter(s => s.version === 1 && s.created >= g.at && same(s.content.client, vendor.vendorName) && !taken.has(s.project_id)).at(-1);
    if (vendor && found) { taken.add(found.project_id); out.push({vendor: vendor.id, project: found.project_id}); }
  }
  return out;
}
export const withLink = (c: EventCollection, vendor: string, project: string | null): EventCollection => ({...c, vendors: c.vendors.map((v): EventVendor => v.id === vendor ? {...v, projectId: project} : v)});
