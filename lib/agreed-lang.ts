import 'server-only';
import {db} from './server';
import {isLang, type Lang} from './i18n/core';

/**
 * The language the agreement behind this link is written in, so a client's page is in it from the first byte whichever
 * link they were sent. Null for an unknown link, or one from before agreements had a language.
 */
export async function agreedLang(token: string, link: 'review' | 'cosign' = 'review'): Promise<Lang | null> {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  try {
    const direct = link === 'cosign'
      ? await db().prepare('SELECT v.content FROM scopeflow.cosign_invites c JOIN versions v ON v.project_id=c.project_id AND v.version=c.version WHERE c.token=? LIMIT 1').bind(token).first<{content: string}>()
      : await db().prepare('SELECT v.content FROM versions v WHERE v.token=? UNION ALL SELECT v.content FROM scopeflow.version_link_aliases a JOIN versions v ON v.project_id=a.project_id AND v.version=a.version WHERE a.token=? LIMIT 1').bind(token, token).first<{content: string}>();
    const of = link === 'cosign' ? 'SELECT project_id FROM scopeflow.cosign_invites WHERE token=?' : 'SELECT project_id FROM versions WHERE token=? UNION ALL SELECT project_id FROM scopeflow.version_link_aliases WHERE token=?';
    const row = direct ?? await db().prepare(`SELECT content FROM versions WHERE project_id IN (${of}) ORDER BY version DESC LIMIT 1`).bind(...(link === 'cosign' ? [token] : [token, token])).first<{content: string}>();
    const said: unknown = row && JSON.parse(row.content).language;
    return isLang(said) ? said : null;
  } catch { return null; } // the page then opens in the browser's language, as before
}
