import 'server-only';
import {db} from './server';
import {isNewLook, normalizeTheme} from './theme';

/** Whether the person who sent this link keeps the old look: their client's pages then have it too. False when they never chose, or the link is unknown. */
export async function senderKeepsOldLook(token: string, link: 'review' | 'cosign' = 'review'): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/.test(token)) return false;
  const of = link === 'cosign' ? 'SELECT project_id FROM scopeflow.cosign_invites WHERE token=?' : 'SELECT project_id FROM versions WHERE token=? UNION ALL SELECT project_id FROM scopeflow.version_link_aliases WHERE token=?';
  try {
    const row = await db().prepare(`SELECT s.theme_style FROM projects p JOIN account_settings s ON s.owner=p.owner WHERE p.id IN (${of})`).bind(...(link === 'cosign' ? [token] : [token, token])).first<{theme_style: string | null}>();
    return !isNewLook(normalizeTheme(row?.theme_style));
  } catch { return false; } // the look is not worth a broken page
}
