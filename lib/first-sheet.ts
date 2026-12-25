import 'server-only';
import {linkExpired} from './link';
import {linkStateOf, resolveReviewToken} from './review-link';
import type {Scope} from './scope';
import {senderName} from './sender';

/** What a client reads first, sent with the page itself so a slow phone does not wait for the page's code. */
export type FirstSheet = {version: number; content: Scope; sender: string | null};

/**
 * The sheet waiting for an answer behind this link, or null. Only the plain case: everything else (approved, replaced,
 * expired, closed) needs the full review data, which the page asks for as before. Reading it here is not "opened by
 * the client": chat apps fetch the page for a preview, so only the page's own request counts as that.
 */
export async function firstSheet(token: string): Promise<FirstSheet | null> {
  try {
    const row = await resolveReviewToken(token);
    if (!row || row.readonly || row.status !== 'pending' || row.version !== row.latest || linkExpired(linkStateOf(row))) return null;
    return {version: row.version, content: JSON.parse(row.content) as Scope, sender: await senderName(row.owner)};
  } catch { return null; } // the page loads as before and says what is wrong
}
