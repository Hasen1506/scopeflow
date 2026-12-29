import {roundMajor} from './minor';
import {classifyVertical, verticalById, type VerticalId} from './universal-verticals';
import {localToday} from './time';

export type ExtractedDeal = {
  verticalId: VerticalId;
  currency: 'INR' | 'USD';
  amount: number | null;
  advancePct: number | null;
  partyName: string;
  subject: string;
  date: string;
  phone: string;
  utr: string;
  highlights: string[];
  source: 'local-parser' | 'gemini-multimodal';
  aiSummary?: string;
  aiCounterMessage?: string;
};

type Money = {currency: 'INR' | 'USD'; amount: number};
const SCALE: Record<string, number> = {k: 1e3, lakh: 1e5, lac: 1e5, l: 1e5, crore: 1e7, cr: 1e7};
const LITRES = /^\s*(?:of\s+)?(?:water|milk|oil|petrol|diesel|fuel|paint|primer|juice|can|cans|jars?|bottles?|tanks?|buckets?|cookers?|capacity|geysers?)\b/i;
/**
 * The amounts written in a text, in order: ₹1,50,000 | Rs 6.8L | 2.5 lakh | 1.5 crore | $4,200 | $12.50 | ₹45k. A bare
 * number is not money, and neither is "5L water": L means lakh after ₹ or Rs, or where the words do not say litres.
 */
export function moneyIn(text: string): Money[] {
  const out: Money[] = [];
  for (const m of text.matchAll(/(₹|\b(?:rs\.?|inr)|\$|\busd)?\s*(?<![\d.,])(\d[\d,]*(?:\.\d+)?)\s*(k|lakhs?|lacs?|l|crores?|cr)?(?![\p{L}\d])/giu)) {
    const mark = m[1]?.toLowerCase(), unit = m[3]?.toLowerCase().replace(/s$/, '') ?? '';
    if (!mark && (!unit || unit === 'k' || (unit === 'l' && LITRES.test(text.slice(m.index + m[0].length))))) continue;
    const amount = roundMajor(Number(m[2].replaceAll(',', '')) * (SCALE[unit] ?? 1), 'INR');
    if (Number.isFinite(amount) && amount > 0) out.push({currency: mark === '$' || mark === 'usd' ? 'USD' : 'INR', amount});
  }
  return out;
}

/** The deal total in a quote: its largest amount, in rupees when the quote names both currencies. */
export function parseMoneyFromText(text: string): {currency: 'INR' | 'USD'; amount: number | null} {
  const all = moneyIn(text), currency = all.length && all.every(m => m.currency === 'USD') ? 'USD' : 'INR';
  if (all.length) return {currency, amount: Math.max(...all.filter(m => m.currency === currency).map(m => m.amount))};
  // Fallback "45k" token
  const k = Number(text.match(/\b(\d+(?:\.\d+)?)\s*k\b/i)?.[1] ?? NaN) * 1000;
  return {currency, amount: k >= 500 ? roundMajor(k, 'INR') : null};
}

/** Deterministic offline extractor for raw WhatsApp chats, voice-note transcripts, or OCR text. */
export function extractDealLocally(rawText: string): ExtractedDeal {
  const clean = rawText.trim();
  const verticalId = classifyVertical(clean);
  const vertical = verticalById(verticalId);
  const {currency, amount} = parseMoneyFromText(clean);

  // Advance percentage detection (e.g., "50% advance", "30% booking", "100% upfront")
  const advMatch = clean.match(/(\d{1,3})\s*%\s*(?:advance|booking|upfront|deposit|token)/i);
  const advancePct = advMatch ? Math.min(100, Math.max(0, parseInt(advMatch[1], 10))) : null;

  // Phone number extraction (India +91 / 10-digit or US format)
  const phoneMatch = clean.match(/(?:\+?91[\s-]?)?[6-9]\d{9}|\+?1?[\s-]?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/);
  const phone = phoneMatch ? phoneMatch[0].trim() : '';

  // UTR / transaction reference extraction
  const utrMatch = clean.match(/\b(?:UTR|Ref(?:erence)?|TXN|UPI)[\s:#-]*([A-Z0-9]{8,24})\b/i);
  const utr = utrMatch ? utrMatch[1].toUpperCase() : '';

  // ISO or natural date detection
  const isoDate = clean.match(/\b(20\d{2}-\d{2}-\d{2})\b/)?.[1];
  const date = isoDate ?? localToday();

  // Best-effort party name from greeting or "From:" / "Vendor:" / "Owner:"
  const labeledParty =
    clean.match(/(?:vendor|owner|landlord|seller|company|clinic|institute|from|party)\s*[:\-]\s*([^\n,.]{2,48})/i)?.[1]?.trim() ||
    clean.match(/^([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})\s*:/m)?.[1]?.trim() ||
    '';

  const firstSentence = clean.split(/[\n.!?]/).map((s) => s.trim()).find((s) => s.length >= 12) ?? '';
  const subject = firstSentence ? firstSentence.slice(0, 72) : vertical.defaultDeal.subject;

  const highlights: string[] = [];
  if (amount) highlights.push(`Detected amount: ${currency === 'INR' ? '₹' : '$'}${amount.toLocaleString(currency === 'INR' ? 'en-IN' : 'en-US')}`);
  if (advancePct !== null) highlights.push(`Detected upfront advance: ${advancePct}%`);
  if (phone) highlights.push(`Phone captured: ${phone}`);
  if (utr) highlights.push(`Payment UTR captured: ${utr}`);
  highlights.push(`Matched vertical: ${vertical.name}`);

  return {
    verticalId,
    currency,
    amount,
    advancePct,
    partyName: labeledParty || vertical.defaultDeal.partyName,
    subject,
    date,
    phone,
    utr,
    highlights,
    source: 'local-parser',
  };
}
