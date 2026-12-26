import type {Version} from '@/lib/scope';

/**
 * A link to one project (/?project=<id>, as in our emails) once the account is known. Signed out, the reader signs in
 * and comes back to it; signed in to an account that does not have it, they are told so instead of seeing another page.
 * In the new look a new agreement starts with a page of its own, so nothing is asked about an unsaved draft yet.
 * /?new=1 and /?tab=insights are the two other places the app itself links to.
 */
export function linkedProject(scopes: Version[], account: string | null | undefined, email?: string | null): {open?: Version; fresh?: true; start?: true; insights?: true; problem?: string} | null {
  const asked = new URLSearchParams(location.search), id = asked.get('project');
  if (account && asked.get('new') === '1') return document.documentElement.dataset.theme === 'e' ? {start: true} : {fresh: true};
  if (account && asked.get('tab') === 'insights') return {insights: true};
  if (!id || account === undefined) return null;
  if (account === null) { location.replace('/auth/sign-in?return_to=' + encodeURIComponent('/?project=' + id)); return null; }
  const open = scopes.find(x => x.project_id === id);
  return open ? {open} : {problem: `That project is not in this account${email ? ` (${email})` : ''}. It may have been deleted, or it belongs to another account of yours: sign out, then open the link again.`};
}
