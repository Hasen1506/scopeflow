'use client';
// LED-05: a record that lost its newest entries still looks perfect on its own. This device remembers
// how far the record had got, and says so if it ever comes back shorter or different. Only the project
// id, a count and fingerprints are kept, never any content.
export type SeenHead = {count: number; head: string; at: string};
const key = (projectId: string) => 'contractlock:record:v1:' + projectId;

export function lastSeen(projectId: string): SeenHead | null {
  try {
    const v = JSON.parse(localStorage.getItem(key(projectId)) ?? 'null') as SeenHead | null;
    return v && Number.isInteger(v.count) && typeof v.head === 'string' && typeof v.at === 'string' ? v : null;
  } catch { return null; }
}
/** True when `entries` still contain what this device saw last time. */
export function stillContains(seen: SeenHead | null, entries: {seq: number; hash: string}[]) {
  return !seen || seen.count === 0 || entries.some(e => e.seq === seen.count && e.hash === seen.head);
}
export function rememberHead(projectId: string, count: number, head: string, at = new Date().toISOString()) {
  try { localStorage.setItem(key(projectId), JSON.stringify({count, head, at})); } catch { /* private mode: nothing to compare with next time */ }
}
