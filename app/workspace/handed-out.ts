import type {Version} from '@/lib/scope';

/**
 * The owner took the link of a later version to send it. The client's older link then leads to it. A first version
 * has no older link, and marking it would lock the client's address before the owner has filled it in.
 */
export function handedOut(v: Version | null, via: 'copy' | 'whatsapp' = 'copy') {
  if (!v || v.version < 2 || v.status !== 'pending') return;
  void fetch(`/api/scopes/${v.project_id}/review-link`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({version: v.version, action: 'shared', via})}).catch(() => undefined);
}
