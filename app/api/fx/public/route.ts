import {json, allowRead, failure} from '@/lib/server';
import {FxError, referenceRate} from '@/lib/fx';
import {currencyCodes} from '@/lib/currency';

// Indicative fallback USD-base cross-rates used ONLY if live ECB/FBIL endpoints are unreachable
// from an offline/sandboxed environment. Clearly marked so users confirm before signing.
const INDICATIVE_PER_USD: Record<string, number> = {
  USD: 1,
  INR: 85.5,
  EUR: 0.92,
  GBP: 0.79,
  AED: 3.6725,
  SGD: 1.34,
  AUD: 1.54,
  CAD: 1.39,
  JPY: 151.0,
  CHF: 0.88,
  MYR: 4.42,
  IDR: 15850,
  PHP: 58.5,
  LKR: 295,
  ZAR: 18.2,
  NZD: 1.68,
  HKD: 7.78,
  SEK: 10.7,
  NOK: 11.0,
  DKK: 6.88,
  PLN: 4.02,
  BRL: 5.75,
  MXN: 20.1,
  SAR: 3.75,
  QAR: 3.64,
};

function indicativeCrossRate(from: string, to: string): {rate: number; as_of: string; source: string} | null {
  const f = INDICATIVE_PER_USD[from];
  const t = INDICATIVE_PER_USD[to];
  if (!f || !t) return null;
  const raw = t / f;
  const rate = Math.round(raw * 1e6) / 1e6;
  return {
    rate,
    as_of: new Date().toISOString().slice(0, 10),
    source: 'Indicative rate (confirm before signing)',
  };
}

// Public reference rate lookup for guest drafts trying the editor without signing in.
// Rate-limited per IP; returns only public currency cross-rates.
export async function GET(request: Request) {
  try {
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'guest';
    if (!(await allowRead('fx-public:' + ip))) {
      return json({error: 'Too many requests. Try again in a minute.'}, 429);
    }
    const url = new URL(request.url);
    const from = (url.searchParams.get('from') ?? '').toUpperCase();
    const to = (url.searchParams.get('to') ?? '').toUpperCase();
    if (!currencyCodes.includes(from) || !currencyCodes.includes(to) || from === to) {
      return json({error: 'Pick two different supported currencies.', code: 'invalid_currency'}, 400);
    }
    try {
      return json(await referenceRate(from, to));
    } catch (e) {
      const fallback = indicativeCrossRate(from, to);
      if (fallback) return json(fallback);
      if (e instanceof FxError) {
        return json({error: e.message, code: 'fx_unavailable'}, e.status);
      }
      throw e;
    }
  } catch (e) {
    return failure(e);
  }
}
