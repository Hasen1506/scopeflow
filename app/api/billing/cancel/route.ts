import {json, ownerAuth, safeOrigin, allowWrite, failure} from '@/lib/server';
import {BillingError, cancelRenewal} from '@/lib/billing';
// The signed-in owner stops the renewal of their ContractLock plan. It stays until the paid period ends.
// Browser sessions only, like the checkout.
export async function POST(request: Request) {
  try {
    if (!safeOrigin(request) || !request.headers.get('origin')) return json({error: 'Origin not allowed.'}, 403);
    const auth = await ownerAuth(request);
    if (!auth) return json({error: 'Sign in to manage your plan.'}, 401);
    if (auth.via !== 'session') return json({error: 'Cancel from the Plans page in your browser.'}, 403);
    if (!await allowWrite('owner:' + auth.user)) return json({error: 'Write limit reached. Try again in a minute.'}, 429);
    try { return json(await cancelRenewal(auth.user)); }
    catch (e) { if (e instanceof BillingError) return json({error: e.message, code: e.code}, e.status); throw e; }
  } catch (e) { return failure(e); }
}
