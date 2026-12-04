import {classifyVertical, verticalById, type VerticalId} from './universal-verticals';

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

/** Parse Indian & US money tokens: Rs 1,50,000 | ₹6.8L | 2.5 lakh | $4,200 | 45k */
export function parseMoneyFromText(text: string): {currency: 'INR' | 'USD'; amount: number | null} {
  const hasUsd = /\$\s*\d|USD\s*\d/i.test(text);
  const hasInr = /₹|\bRs\.?\s*\d|\bINR\s*\d|\blakh|\blac|\bcrore/i.test(text);
  const currency: 'INR' | 'USD' = hasUsd && !hasInr ? 'USD' : 'INR';

  // Lakh / L shorthand (e.g. "6.8L", "1.5 lakh", "2 lac")
  const lakhMatch = text.match(/(?:₹|Rs\.?|INR)?\s*(\d+(?:\.\d+)?)\s*(?:lakhs?|lacs?|L)\b/i);
  if (lakhMatch) {
    const val = Math.round(parseFloat(lakhMatch[1]) * 100000);
    if (Number.isFinite(val) && val > 0) return {currency: 'INR', amount: val};
  }

  // Explicit currency prefix with commas (pick the largest plausible deal total)
  const moneyRegex = /(?:₹|Rs\.?|INR|\$|USD)\s*(\d[\d,]*(?:\.\d{1,2})?)\s*([kK])?\b/g;
  let best = 0;
  for (const m of text.matchAll(moneyRegex)) {
    const num = parseFloat(m[1].replace(/,/g, ''));
    if (!Number.isFinite(num)) continue;
    const scaled = m[2] ? num * 1000 : num;
    if (scaled > best) best = Math.round(scaled);
  }
  if (best > 0) return {currency, amount: best};

  // Fallback "45k" token
  const kMatch = text.match(/\b(\d+(?:\.\d+)?)\s*k\b/i);
  if (kMatch) {
    const val = Math.round(parseFloat(kMatch[1]) * 1000);
    if (Number.isFinite(val) && val >= 500) return {currency, amount: val};
  }

  return {currency, amount: null};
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
  const date = isoDate ?? new Date().toISOString().slice(0, 10);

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
