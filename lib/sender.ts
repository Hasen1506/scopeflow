import {db} from './server';

/**
 * The name a client is shown for the person who sent the link: the business name from their profile, else the name
 * they gave when they signed up. Null when neither is known; a name made from the email address is not shown, since
 * that would hand part of the address to whoever holds the link.
 */
export async function senderName(owner: string): Promise<string | null> {
  const r = await db().prepare('SELECT (SELECT business_name FROM business_profiles WHERE owner=?) AS business, (SELECT display_name FROM scopeflow.users WHERE uid=?) AS person, (SELECT email FROM scopeflow.users WHERE uid=?) AS email').bind(owner, owner, owner).first<{business: string | null; person: string | null; email: string | null}>();
  const business = r?.business?.trim(), person = r?.person?.trim();
  if (business) return business;
  return person && !person.includes('@') && person.toLowerCase() !== r?.email?.split('@')[0].toLowerCase() ? person : null;
}
