import {api} from '../ui';
import type {Version} from '@/lib/scope';

/** Every project of the account, newest first. The API answers 100 at a time; ten pages match /api/overview. */
export async function loadScopes(): Promise<Version[]> {
  const all: Version[] = [];
  let before: string | null = null;
  for (let page = 0; page < 10; page++) {
    const r: {scopes: Version[]; next?: string | null} = await api('/api/scopes' + (before ? `?before=${encodeURIComponent(before)}` : ''));
    all.push(...r.scopes);
    before = r.next ?? null;
    if (!before) break;
  }
  return all;
}
