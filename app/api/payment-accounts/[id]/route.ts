import {db, json, ownerAuth, safeOrigin, allowWrite, failure} from '@/lib/server';
import {accountById, accountSecret, disconnectAccount, setProfileUpi, PROFILE_UPI} from '@/lib/payment-accounts-server';
import {partnerConfig} from '@/lib/payment-accounts';
import {revokeToken} from '@/lib/razorpay';
type Ctx = {params: Promise<{id: string}>};

// Disconnects one of the owner's payment accounts: no new charges go to it. Payments it already
// took can still be looked up and refunded through it, so a connected Razorpay OAuth grant is revoked
// only when no order was ever made with it (MON-PAY-11); otherwise its sealed token stays, as keys do.
export async function DELETE(request: Request, ctx: Ctx) {
  try {
    if (!safeOrigin(request)) return json({error: 'Origin not allowed.'}, 403);
    const auth = await ownerAuth(request);
    if (!auth) return json({error: 'Sign in or provide a valid API token.'}, 401);
    if (!auth.scopes.includes('scopes:write')) return json({error: 'This credential cannot change payment accounts.'}, 403);
    if (!await allowWrite('owner:' + auth.user)) return json({error: 'Write limit reached. Try again in a minute.'}, 429);
    const {id} = await ctx.params;
    if (id === PROFILE_UPI) { await setProfileUpi(auth.user, null); return json({disconnected: true}); }
    const account = await accountById(id);
    if (!account || account.owner !== auth.user) return json({error: 'Payment account not found.'}, 404);
    if (!await disconnectAccount(auth.user, id)) return json({disconnected: true, replayed: true});
    if (account.kind === 'upi') await setProfileUpi(auth.user, null);
    const partner = partnerConfig();
    const used = !!await db().prepare('SELECT 1 AS x FROM payments WHERE account_id=? LIMIT 1').bind(id).first();
    if (account.kind === 'razorpay_oauth' && partner && !used) { const s = await accountSecret(id); if (s.access_token) await revokeToken(partner, s.access_token); }
    return json({disconnected: true});
  } catch (e) { return failure(e); }
}
