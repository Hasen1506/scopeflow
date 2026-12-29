import {currencies as configured} from '../config/currencies';
import {exponentOf, fromMinor, toMinor, type Minor} from './minor';

// PR C: the currency list comes from config/currencies.ts (ISO 4217 code, formatting locale,
// display name). Amounts are formatted in each currency's own locale, so INR shows lakh grouping
// (₹1,80,000.00) and JPY has no minor unit, instead of every amount in en-US.

// WS-01 (M4): the number of decimals shown is the currency's ISO 4217 exponent (config/currencies.ts),
// and the amount is rounded to it exactly (half-up on the decimal text, never on a binary float), so
// a yen amount never shows ¥333.33 and a rupee amount never shows ₹0.004999.
export type CurrencyInfo = {code: string; locale: string; name: string; exponent: number};
export const currencyList: CurrencyInfo[] = configured;
const byCode = new Map(currencyList.map(c => [c.code, c]));
/** Every configured code; the scope schema accepts exactly these. */
export const currencyCodes = currencyList.map(c => c.code) as [string, ...string[]];
/** A currency's name in the reader's language, where their browser knows it. */
export const currencyName = (c: {code: string; name: string}, lang: string) => { try { return (lang !== 'en' && new Intl.DisplayNames(lang, {type: 'currency'}).of(c.code)) || c.name; } catch { return c.name; } };
export function currencyInfo(code: string): CurrencyInfo | undefined { return byCode.get(code); }

// "$2,400" on a contract between two countries is not an amount until you know whose dollar it is, and
// the same goes for "kr" and "Rs". These currencies show a mark nobody else uses; only US dollars are a plain "$".
const CLEAR_MARK: Record<string, string> = {AUD: 'A$', CAD: 'CA$', SGD: 'S$', NZD: 'NZ$', MXN: 'MX$', ARS: 'AR$', CLP: 'CL$', COP: 'CO$', SEK: 'SEK', NOK: 'NOK', DKK: 'DKK', PKR: 'PKR'};
const formatters = new Map<string, Intl.NumberFormat>();
/** Locale-aware money: the currency's configured locale unless one is given. Unknown codes fall back to plain numbers. */
export function formatMoney(amount: number, currency: string, locale?: string) {
  const loc = locale ?? byCode.get(currency)?.locale ?? 'en-US';
  const digits = exponentOf(currency);
  const key = loc + '|' + currency;
  let f = formatters.get(key);
  if (!f) {
    try { f = new Intl.NumberFormat(loc, {style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits}); }
    catch { f = new Intl.NumberFormat('en-US', {minimumFractionDigits: digits, maximumFractionDigits: digits}); }
    formatters.set(key, f);
  }
  // Round exactly first; Intl would otherwise round the binary value (1.005 → "1.00").
  let value = amount;
  try { value = fromMinor(toMinor(amount, currency), currency); } catch { /* not finite or out of range: let Intl format it */ }
  const mark = CLEAR_MARK[currency];
  return mark ? f.formatToParts(value).map(p => p.type === 'currency' ? mark : p.value).join('') : f.format(value);
}
/** The short mark shown beside an amount field: "₹", "$", "A$", or the code when the currency has no short mark. */
export function currencyMark(currency: string): string {
  if (CLEAR_MARK[currency]) return CLEAR_MARK[currency];
  try { return new Intl.NumberFormat(byCode.get(currency)?.locale ?? 'en-US', {style: 'currency', currency}).formatToParts(0).find(p => p.type === 'currency')?.value ?? currency; } catch { return currency; }
}
/** An amount in minor units, formatted like formatMoney ("¥1,800", "₹29,500.00"). */
export function formatMinor(minor: Minor, currency: string, locale?: string) {
  return formatMoney(fromMinor(minor, currency), currency, locale);
}
