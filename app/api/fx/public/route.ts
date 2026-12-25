import {json, allowRead, failure, ipKey} from '@/lib/server';
import {FxError, MANUAL_RATE_FIELDS, referenceRate} from '@/lib/fx';

// The reference rate for a visitor trying the editor without an account (MON-09): the same published
// source as the signed-in route, or an error. A rate goes into a signed agreement, so there is no
// built-in "roughly right" number to fall back on; the editor asks for a rate, its source and its date.
export async function GET(request: Request) {
  try {
    if (!(await allowRead('fx-public:' + await ipKey(request)))) return json({error: 'Too many requests. Try again in a minute.'}, 429);
    const url = new URL(request.url);
    const from = (url.searchParams.get('from') ?? '').toUpperCase(), to = (url.searchParams.get('to') ?? '').toUpperCase();
    try { return json(await referenceRate(from, to)); }
    catch (e) {
      if (e instanceof FxError) return json({error: e.message, code: e.status === 400 ? 'invalid_currency' : 'fx_unavailable', ...(e.manual ? {manual: {required: MANUAL_RATE_FIELDS, tried: e.tried}} : {})}, e.status);
      throw e;
    }
  } catch (e) { return failure(e); }
}
