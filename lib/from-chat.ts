// A first draft from a pasted conversation (WhatsApp, email or plain notes). Pure and on this device:
// no AI and no network, so it works signed out and nothing a client wrote leaves the browser.
//
// It only reports what somebody actually wrote. Every value it finds carries the message it came from, a
// value nobody mentioned stays empty, and a price asked for after the deal was struck is listed separately
// instead of being added in.
import {blank, type Item, type Scope} from './scope';
import {currencyCodes} from './currency';

export type ChatMessage = {from: string | null; at: string | null; text: string};
export type Found<T> = {value: T; quote: string; from: string | null};
export type ChatDraft = {
  scope: Scope;
  people: string[];
  client: string;
  found: {work?: Found<string>; price?: Found<number>; deposit?: Found<number>; due?: Found<string>; revisions?: Found<number>; excluded?: Found<string>};
  /** The price stands because the other side said yes to it. */
  priceAgreed: boolean;
  /** Requests written after the price was agreed: not in the price, so named as not included. */
  later: {text: string; from: string | null}[];
  /** Things worth writing down that the chat does not say. */
  missing: ('client' | 'work' | 'price' | 'due' | 'revisions' | 'excluded')[];
};
export const CHAT_MAX = 12000;

const strip = (s: string) => s.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\u202f|\u00a0/g, ' ');
const pad = (n: number) => String(n).padStart(2, '0');
const real = (y: number, m: number, d: number) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null; };
/** 12/10/2026 is 12 October unless that cannot be, or `monthFirst` says otherwise. */
function numericDate(a: number, b: number, y: number, monthFirst: boolean) {
  const year = y < 100 ? 2000 + y : y;
  return monthFirst && a <= 12 || b > 12 ? real(year, a, b) : real(year, b, a);
}

// [12/10/26, 10:21 am] Name: text · 12/10/2026, 10:21 - Name: text · [10:21, 12/10/2026] Name: text
const TIME = String.raw`\d{1,2}[:.]\d{2}(?:[:.]\d{2})?\s*(?:[ap]\.?m\.?)?`;
const DAY = String.raw`(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})`;
const STAMPS = [new RegExp(String.raw`^\[?${DAY},?\s+${TIME}\]?\s*(?:[-–]\s*)?([^:]{1,60}):\s*(.*)$`, 'i'), new RegExp(String.raw`^\[${TIME},\s*${DAY}\]\s*([^:]{1,60}):\s*(.*)$`, 'i')];
const SYSTEM = /end-to-end encrypted|<media omitted>|(?:image|video|audio|sticker|document) omitted|this message was deleted|missed (?:voice|video) call/i;
const LABELS = /^(subject|sent|date|to|cc|from|price|budget|fee|cost|total|note|notes|scope|deliverables?|deadline|timeline|due|payment|advance|deposit|client|project|work|includes?|excludes?|https?|ps)$/i;

/** The messages in a pasted conversation, oldest first as pasted. Text without any structure is one message. */
export function parseMessages(raw: string, {monthFirst = false}: {monthFirst?: boolean} = {}): {messages: ChatMessage[]; subject: string} {
  const lines = strip(raw.slice(0, CHAT_MAX)).replace(/\r\n?/g, '\n').split('\n');
  const out: ChatMessage[] = [];
  let subject = '';
  const stamped = lines.some(l => STAMPS.some(r => r.test(l.trim())));
  const named = lines.map(l => l.trim().match(/^([\p{L}+][\p{L}\p{M}\p{N} .'+()-]{0,40}?):\s+(\S.*)$/u)).filter(m => m && !LABELS.test(m[1].trim()));
  const isTalk = !stamped && new Set(named.map(m => m![1])).size >= 2;
  const mail = !stamped && /^(from|subject|to|sent|date):\s/im.test(lines.join('\n')) && /^from:\s/im.test(lines.join('\n'));
  let header = false;
  for (const line of lines) {
    const t = line.trim();
    if (stamped) {
      const m = STAMPS[0].exec(t) ?? STAMPS[1].exec(t);
      if (m) { if (!SYSTEM.test(m[5])) out.push({from: m[4].trim().replace(/^~\s*/, ''), at: numericDate(Number(m[1]), Number(m[2]), Number(m[3]), monthFirst), text: m[5].trim()}); continue; }
      if (new RegExp(`^\\[?${DAY},?\\s+${TIME}`, 'i').test(t)) continue; // a system line: "… added you", "… are encrypted"
    } else if (mail) {
      const m = t.match(/^(from|subject|to|cc|sent|date):\s*(.*)$/i);
      if (m) {
        header = true;
        if (/^from$/i.test(m[1])) out.push({from: m[2].replace(/<[^>]*>/g, '').replace(/["']/g, '').trim() || m[2].trim(), at: null, text: ''});
        if (/^subject$/i.test(m[1]) && !subject) subject = m[2].replace(/^(?:(?:re|fwd?|aw):\s*)+/i, '').trim();
        if (/^(sent|date)$/i.test(m[1]) && out.length) { const d = Date.parse(m[2].replace(/\bat\b/, '')); if (Number.isFinite(d)) out[out.length - 1].at = new Date(d).toISOString().slice(0, 10); }
        continue;
      }
      if (header && !t) { header = false; continue; }
    } else if (isTalk) {
      const m = t.match(/^([\p{L}+][\p{L}\p{M}\p{N} .'+()-]{0,40}?):\s+(\S.*)$/u);
      if (m && !LABELS.test(m[1].trim())) { out.push({from: m[1].trim(), at: null, text: m[2]}); continue; }
    }
    if (/^>/.test(t) || /^on .{6,80} wrote:$/i.test(t) || SYSTEM.test(t)) continue;
    if (!out.length) out.push({from: null, at: null, text: ''});
    out[out.length - 1].text += (out[out.length - 1].text ? '\n' : '') + t;
  }
  const messages = out.map(m => ({...m, text: m.text.trim()})).filter(m => m.text);
  // An email thread is pasted newest first.
  if (mail && messages.length > 1 && messages.every(m => m.at) && messages[0].at! > messages[messages.length - 1].at!) messages.reverse();
  return {messages, subject};
}

// ---- money ----------------------------------------------------------------------------------------------------
const SYMBOL: [RegExp, string][] = [
  [/^(?:₹|rs\.?|inr|rupees?|रुपये|रु\.?|ரூபாய்|ரூ\.?)$/i, 'INR'], [/^(?:us\$|usd|dollars?)$/i, 'USD'], [/^(?:€|eur|euros?)$/i, 'EUR'], [/^(?:£|gbp|pounds?|quid)$/i, 'GBP'],
  [/^(?:aed|dhs?|dirhams?)$/i, 'AED'], [/^(?:s\$|sgd)$/i, 'SGD'], [/^(?:a\$|aud)$/i, 'AUD'], [/^(?:c\$|cad)$/i, 'CAD'], [/^(?:nz\$|nzd)$/i, 'NZD'], [/^(?:¥|jpy|yen)$/i, 'JPY'],
  [/^(?:php|₱|pesos?)$/i, 'PHP'], [/^(?:ngn|₦|naira)$/i, 'NGN'], [/^(?:zar|rands?)$/i, 'ZAR'], [/^(?:brl|r\$|reais)$/i, 'BRL'], [/^(?:chf)$/i, 'CHF'], [/^(?:sar|riyals?)$/i, 'SAR'], [/^(?:kes|ksh)$/i, 'KES'], [/^(?:idr|rp)$/i, 'IDR'], [/^(?:myr|rm)$/i, 'MYR'],
  [/^(?:hk\$|hkd)$/i, 'HKD'], [/^(?:mx\$|mxn)$/i, 'MXN'], [/^(?:nt\$|twd)$/i, 'TWD'], [/^(?:₺|try|tl|lira)$/i, 'TRY'], [/^(?:₪|ils|nis|shekels?)$/i, 'ILS'], [/^(?:₫|vnd|đ)$/i, 'VND'], [/^(?:₩|krw|won)$/i, 'KRW'], [/^(?:฿|thb|baht)$/i, 'THB'],
  [/^(?:zł|pln|zloty)$/i, 'PLN'], [/^(?:kč|czk)$/i, 'CZK'], [/^(?:ft|huf)$/i, 'HUF'], [/^(?:ron|lei)$/i, 'RON'], [/^(?:sek)$/i, 'SEK'], [/^(?:nok)$/i, 'NOK'], [/^(?:dkk)$/i, 'DKK'], [/^(?:cny|rmb|yuan)$/i, 'CNY'],
  [/^(?:pkr)$/i, 'PKR'], [/^(?:lkr)$/i, 'LKR'], [/^(?:npr)$/i, 'NPR'], [/^(?:bdt|৳|taka)$/i, 'BDT'], [/^(?:ghs|gh₵|₵|cedis?)$/i, 'GHS'], [/^(?:tzs|tsh)$/i, 'TZS'], [/^(?:ugx|ush)$/i, 'UGX'], [/^(?:egp)$/i, 'EGP'], [/^(?:mad)$/i, 'MAD'],
  [/^(?:qar)$/i, 'QAR'], [/^(?:kwd)$/i, 'KWD'], [/^(?:bhd)$/i, 'BHD'], [/^(?:omr)$/i, 'OMR'], [/^(?:ars)$/i, 'ARS'], [/^(?:clp)$/i, 'CLP'], [/^(?:cop)$/i, 'COP'], [/^(?:pen|s\/)$/i, 'PEN'],
];
// Words and signs several countries share mean the reader's own money when theirs is one of them.
const SHARED: [RegExp, string[]][] = [
  [/^\$$/, ['USD', 'CAD', 'AUD', 'SGD', 'NZD', 'HKD', 'TWD', 'MXN', 'ARS', 'CLP', 'COP']], [/^(?:rs\.?|rupees?)$/i, ['INR', 'PKR', 'LKR', 'NPR']], [/^pesos?$/i, ['PHP', 'MXN', 'ARS', 'CLP', 'COP']],
  [/^kr\.?$/i, ['SEK', 'NOK', 'DKK']], [/^riyals?$/i, ['SAR', 'QAR']], [/^(?:dhs?|dirhams?)$/i, ['AED', 'MAD']], [/^¥$/, ['JPY', 'CNY']], [/^shillings?$/i, ['KES', 'TZS', 'UGX']],
];
const currencyOf = (mark: string, home: string): string | null => {
  const shared = SHARED.find(([r]) => r.test(mark))?.[1];
  return shared ? (shared.includes(home) ? home : shared[0]) : SYMBOL.find(([r]) => r.test(mark))?.[1] ?? null;
};
/** "1,200.50", "1.200,50", "1 200,50" and "1'200.50" are the same amount; "1,20,000" is lakh grouping. */
const numberIn = (text: string) => {
  const t = text.replace(/[\u00a0\u202f' ]/g, '');
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(t) || /^\d+,\d{1,2}$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.'));
  return Number(t.replace(/,/g, ''));
};
// Codes that are also everyday words (try, pen, mad, won, ft) are left out: “try 3 options” is not Turkish lira.
const MARK = String.raw`us\$|a\$|c\$|s\$|nz\$|r\$|₹|\$|€|£|¥|₱|₦|rs\.?|inr|usd|eur|gbp|aed|dhs?|sgd|aud|cad|nzd|jpy|php|ngn|zar|brl|chf|sar|kes|ksh|idr|rp|myr|rm|रु\.?|ரூ\.?|hk\$|mx\$|nt\$|₺|₪|₫|₩|฿|৳|gh₵|₵|hkd|mxn|twd|ils|vnd|krw|thb|pln|czk|huf|sek|nok|dkk|cny|pkr|lkr|npr|bdt|ghs|tzs|tsh|ugx|ush|egp|qar|kwd|bhd|omr|ars|clp|s\/|kr\.?`;
const AFTER = String.raw`rupees?|inr|usd|dollars?|eur|euros?|gbp|pounds?|aed|dirhams?|sgd|aud|cad|रुपये|ரூபாய்|€|₹|\$|£|kr\.?|sek|nok|dkk|zł|pln|zloty|kč|czk|huf|₺|lira|₪|shekels?|₫|đ|vnd|₩|krw|฿|baht|thb|৳|taka|pesos?|mxn|php|reais|brl|naira|ngn|rands?|zar|cedis?|shillings?|kes|riyals?|sar|qar|egp|kwd|yen|jpy|yuan|rmb|chf|hkd|nzd|myr|idr|clp|ars`;
const MONEY = new RegExp(String.raw`(?<![\p{L}\p{M}\p{N}.,/])(${MARK})?\s?(\d{1,3}(?:[.\u00a0\u202f']\d{3})+(?:,\d{1,2})?|\d+,\d{1,2}(?!\d|,)|\d[\d,]*(?:\.\d{1,2})?)\s?(k|l|lakhs?|lacs?|cr|crores?|thousand|mil|juta|jt|ribu|rb|million|mn|हज़ार|हजार|लाख|ஆயிரம்|லட்சம்)?(?![\p{L}\p{M}\p{N}])\s?(\/-)?\s?(${AFTER})?(?![\p{L}\p{M}\p{N}])`, 'giu');
const PRICE_WORD = /price|cost|charge|budget|quote|quotation|fees?|total|final|only|rate|amount|pay|advance|deposit|upfront|token|balance|do it (?:for|in)|for all|package|kitna|paisa|पैसे|कीमत|விலை/i;
type Money = {amount: number; currency: string | null; at: number; raw: string; marked: boolean};
function moneyIn(text: string, home = 'INR'): Money[] {
  const out: Money[] = [];
  for (const m of text.matchAll(MONEY)) {
    const [raw, before, digits, scale, slash, after] = m, end = m.index + raw.length;
    let amount = numberIn(digits);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const s = scale?.toLowerCase() ?? '';
    if (/^(k|thousand|mil|ribu|rb|हज़ार|हजार|ஆயிரம்)$/.test(s)) amount *= 1000; else if (/^(million|mn|juta|jt)$/.test(s)) amount *= 1e6; else if (/^(l|la|लाख|லட்சம்)/.test(s)) amount *= 1e5; else if (/^cr/.test(s)) amount *= 1e7;
    const marked = !!(before || after || slash);
    if (!marked && !scale) {
      // A bare number is money only when the words around it say so, and never a year, a phone number or a count.
      const plain = digits.replace(/,/g, '');
      if (amount < 100 || plain.length > 8 || /^(19|20)\d\d$/.test(digits) && !/(?:price|budget|fee|cost|advance|total)\s*(?:is|of|:|=)?\s*$/i.test(text.slice(0, m.index))) continue;
      const near = text.slice(Math.max(0, m.index - 40), end + 25);
      if (!PRICE_WORD.test(near) && !/^\s*$/.test(text.replace(raw, '').replace(/[.!?\s]|ok(?:ay)?|for|done/gi, ''))) continue;
      if (/^\s*(?:%|x\b|px|words?|pages?|posts?|reels?|photos?|videos?|people|guests?|sq|km|hours?|hrs?|days?|weeks?|months?)/i.test(text.slice(end))) continue;
    }
    if (/^\s*%/.test(text.slice(end)) || /[/:.-]$/.test(text.slice(0, m.index))) continue;
    const mark = (before ?? after ?? '').trim();
    out.push({amount: Math.round(amount * 100) / 100, currency: currencyOf(mark, home) ?? (slash || /^(l|cr)/.test(s) ? 'INR' : /^(jt|juta|rb|ribu)$/.test(s) ? 'IDR' : null), at: m.index, raw: raw.trim(), marked});
  }
  return out;
}

// ---- dates ----------------------------------------------------------------------------------------------------
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const plus = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86400_000).toISOString().slice(0, 10);
const WORDNUM: Record<string, number> = {a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10};
/** The day a message sets as the end date, or null. Relative days count from `base`. */
function dueIn(text: string, base: string, monthFirst: boolean): string | null {
  const soon = (y: number, m: number, d: number) => { const iso = real(y, m, d); return iso && iso < base ? real(y + 1, m, d) : iso; };
  const year = Number(base.slice(0, 4)), word = String.raw`(?:by|before|on|till|until|deadline|due|launch(?:es|ing)?|live|ready|deliver(?:y|ed)?|tak|तक|event is|wedding is)`;
  let m = text.match(new RegExp(String.raw`(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(${MONTHS.join('|')})[a-z]*\.?(?:,?\s+(\d{4}))?`, 'i'));
  if (m) return m[3] ? real(Number(m[3]), MONTHS.indexOf(m[2].toLowerCase()) + 1, Number(m[1])) : soon(year, MONTHS.indexOf(m[2].toLowerCase()) + 1, Number(m[1]));
  m = text.match(new RegExp(String.raw`(?<![a-z])(${MONTHS.join('|')})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?!\d)(?:,?\s+(\d{4}))?`, 'i'));
  if (m) return m[3] ? real(Number(m[3]), MONTHS.indexOf(m[1].toLowerCase()) + 1, Number(m[2])) : soon(year, MONTHS.indexOf(m[1].toLowerCase()) + 1, Number(m[2]));
  m = text.match(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/);
  if (m) return real(Number(m[1]), Number(m[2]), Number(m[3]));
  m = text.match(/(?<![\d/])(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})(?![\d/])/);
  if (m) return numericDate(Number(m[1]), Number(m[2]), Number(m[3]), monthFirst);
  m = text.match(/\b(?:in|within|takes?|need|about|next)\s+(?:about\s+|max(?:imum)?\s+)?(\d{1,2}|a|an|one|two|three|four|five|six|seven|eight|nine|ten)(?:\s*[-–to]+\s*(\d{1,2}))?\s+(day|week|month)s?\b/i) ?? text.match(/\b(\d{1,2})(?:\s*(?:-|–|to)\s*(\d{1,2}))?\s+(day|week)s?\b(?=.{0,20}(?:deliver|ready|complete|finish|done|timeline))/i);
  if (m) { const n = m[2] ? Number(m[2]) : WORDNUM[m[1].toLowerCase()] ?? Number(m[1]); return plus(base, n * (/week/i.test(m[3]) ? 7 : /month/i.test(m[3]) ? 30 : 1)); }
  m = text.match(new RegExp(String.raw`${word}\s+(?:the\s+)?(?:this\s+|next\s+|coming\s+)?(${DAYS.join('|')})`, 'i'));
  if (m) { const gap = (DAYS.indexOf(m[1].toLowerCase()) - new Date(base).getUTCDay() + 7) % 7 || 7; return plus(base, gap + (/next\s+\w+$/i.test(m[0]) && gap < 7 ? 7 : 0)); }
  return null;
}
const DUE_WORD = /\bby\b|before|deadline|launch|deliver|ready|due|need (?:it|this|them)|timeline|within|finish|complete|\btak\b|तक|go live|event|wedding|in \w+ (?:day|week|month)/i;

// ---- words ----------------------------------------------------------------------------------------------------
const YES = /^(?:\W*)(?:ok(?:ay|ie)?|k|yes|yeah|yep|yup|sure|done|deal|agreed|confirmed?|perfect|great|sounds? good|works for me|fine|good|let'?s (?:go|do|start)|go ahead|please (?:start|proceed)|approved|theek|thik|haan|haa|pakka|ठीक|हाँ|हां|मंज़ूर|sari|seri|சரி|ஆம்|👍|🤝)(?![\p{L}\p{M}])/iu;
const YES_INSIDE = /\b(?:it'?s a deal|we have a deal|please (?:start|proceed|go ahead)|go ahead|let'?s (?:start|go ahead|do it)|that works|works for (?:me|us)|i (?:agree|confirm|accept)|we (?:agree|accept))\b/i;
const NO = /\b(?:too (?:much|high|expensive)|can you (?:do|reduce)|any discount|not possible|can'?t do|bit high|lower|reduce|kam karo)\b/i;
const ASK = /\b(?:need|needs|want|wants|looking for|require|(?:would|we'd|i'd) like|can you (?:make|do|design|build|create|write|shoot|edit|help)|make (?:me|us)|design|build|develop|create|redesign|shoot|chahiye|venum|vendum)\b|चाहिए|வேண்டும்/i;
const EXTRA = /\b(?:also|can you (?:just|also|add|include)|could you (?:just|also|add)|one more|just add|please add|add (?:a|an|one|the|some)|plus|bhi)\b|भी|கூட/i;
const EXCLUDE = /[^.\n]*\b(?:not? includ\w*|doesn'?t include|does not include|exclud\w*|without|(?:is|are|will be|charged?) (?:extra|separate(?:ly)?)|extra charges?|billed separately|outside (?:the )?scope)\b[^.\n]*/i;
const GIVES = /\b(?:i|we)(?:'ll| will| can|'ve| have)?\s+(?:send|share|provide|give|sending)\s+(?:you\s+)?(?:all\s+)?(?:the\s+|my\s+|our\s+)?([^.,;!?\n]{3,60})/i;
const WANTS = /\b(?:please|pls|you(?:'ll| will)? need to|kindly)\s+(?:send|share|provide|give)\s+(?:me\s+|us\s+)?(?:all\s+)?(?:the\s+|your\s+)?([^.,;!?\n]{3,60})/i;
const ADVANCE = /advance|upfront|up front|deposit|token|booking|half now|to start|before (?:start|we start|starting)|பணம் முன்|முன்பணம்|एडवांस/i;

const short = (s: string, n = 140) => { const one = s.replace(/\s+/g, ' ').trim(); return one.length > n ? one.slice(0, n - 1).trimEnd() + '…' : one; };
const cap = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);
const TAIL = /\s*[,;:.!?–-]*\s*$/;
/** "a 5-page website for my clinic please" → "5-page website for my clinic". */
function tidy(s: string) {
  let text = s;
  for (const m of moneyIn(s).reverse()) if (m.marked) text = text.slice(0, m.at) + ' ' + text.slice(m.at + m.raw.length);
  return text
    .replace(new RegExp(String.raw`\s+(?:on|by|before)\s+(?:the\s+)?(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:${MONTHS.join('|')})|(?:${MONTHS.join('|')})[a-z]*\s+\d)[^,]*$`, 'i'), ' ')
    .replace(/\b(?:please|pls|plz|asap|urgently|bro|bhai|bhaiya|sir|ma'?am|dear|thanks?(?: you)?)\b/gi, ' ')
    .replace(/\b(?:for|at|in|by|around|about|total|=|@|within|before|is|will be|costs?)\s*$/i, ' ')
    .replace(/^\s*(?:and|also|plus|some|a|an|the|to|with|including|includes?|get|have|just|with me|you to|someone to|somebody to|help with)\s+/i, '')
    .replace(/^\s*(?:and|also|some|a|an|the|ek)\s+/i, '').replace(/^\s*(?:मुझे|हमें|எனக்கு|எங்களுக்கு)\s+/u, '').replace(/^\s*(?:एक|ஒரு)\s+/u, '').replace(/\([^)]*$/, '').replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').replace(TAIL, '').trim();
}
const usefulItem = (s: string) => s.length >= 3 && s.length <= 160 && /[\p{L}\p{M}]{3}/u.test(s) && !YES.test(s) && !/^(?:it|this|that|them|something|help|you|me|us|to know|a quote|your (?:help|rates?|price))$/i.test(s);

const ROW_PRICE = new RegExp(String.raw`\s*[-–:=]\s*(?:${MARK})?\s?\d[\d,]*(?:\.\d+)?\s?(?:k|l|lakhs?)?(?:\s?\/-)?\s*(?:${AFTER})?\s*$`, 'iu');
function listItems(text: string): {title: string; price: number | null}[] {
  const rows = text.split('\n').map(l => l.trim()).filter(l => /^(?:[-*•▪●✅➤]|\d{1,2}[.)])\s*\S/.test(l));
  if (rows.length < 2) return [];
  return rows.map(l => { const body = l.replace(/^(?:[-*•▪●✅➤]+|\d{1,2}[.)])\s*/, ''), cash = moneyIn(body), at = body.search(ROW_PRICE);
    // "Logo design - 8000": after a dash the last figure on a line is its price, marked or not.
    const price = at > 0 ? moneyIn('price ' + body.slice(at).replace(/^\s*[-–:=]\s*/, ''))[0]?.amount ?? null : cash.length === 1 ? cash[0].amount : null;
    return {title: tidy(at > 0 && price !== null ? body.slice(0, at) : body), price}; })
    .filter(i => usefulItem(i.title) && !/^(?:total|advance|balance|deposit|deadline|timeline|payment|price|cost|budget|delivery|revisions?|gst)\b/i.test(i.title));
}
/** The work named in "we need a logo, 5 page website and business cards for our cafe by June". */
function askedItems(text: string): string[] {
  const m = text.match(/\b(?:need|needs|want|wants|looking for|require|(?:would|we'd|i'd) like|make (?:me|us)|design|build|develop|create|redesign|shoot|do)\s+([^.\n!?]{4,240})/i) ?? text.match(/([^.\n!?]{4,160}?)\s+(?:chahiye|venum|vendum|चाहिए|வேண்டும்)/iu);
  if (!m) return [];
  const verb = m[0].match(/^(redesign|shoot)/i)?.[1];
  const phrase = m[1].replace(new RegExp(String.raw`\s*\b(?:by|before|within|in)\s+(?=(?:the\s+)?(?:\d|${MONTHS.join('|')}|${DAYS.join('|')}|next|this|end|a week|a month|one|two|three|four|five|six)).*$`, 'i'), '')
    .replace(/\s*\b(?:budget|how much|what(?:'s| is| would)|can you|could you|my budget|kitna|please (?:share|quote|let))\b.*$/i, '');
  const tail = phrase.match(/\s+(?:for (?:my|our|a|an|the) [^,]+)$/i)?.[0] ?? '';
  const parts = phrase.slice(0, phrase.length - tail.length).split(/\s*(?:,|;|\+|&|\band\b|\baur\b|(?<=\s)(?:और|மற்றும்)(?=\s))\s*/iu).map(tidy).filter(usefulItem);
  if (!parts.length) return [];
  // The client says "my boutique"; in an agreement written by someone else it is "the boutique".
  if (parts.length === 1) return [cap(tidy((verb ? verb + ' ' : '') + parts[0] + tail.replace(/^(\s+for )(?:my|our) /i, '$1the ')))];
  return parts.map(cap);
}

/** What a pasted conversation says about the work, the price and the dates. `client` names who the client is. */
export function draftFromChat(raw: string, {client: chosen, today = new Date().toISOString().slice(0, 10), currency = 'INR', monthFirst = false, defaults = {}}: {client?: string; today?: string; currency?: string; monthFirst?: boolean; defaults?: Partial<Scope>} = {}): ChatDraft | null {
  const {messages, subject} = parseMessages(raw, {monthFirst});
  if (!messages.length || raw.trim().length < 12) return null;
  const people = [...new Set(messages.map(m => m.from).filter((x): x is string => !!x))];
  const score = new Map(people.map(p => [p, 0]));
  for (const m of messages) if (m.from) {
    let n = 0;
    if (ASK.test(m.text) && !/\b(?:i|we) (?:can|will|'ll) (?:design|build|create|make|do)\b/i.test(m.text)) n += 2;
    if (/\b(?:my|our) (?:budget|business|shop|company|wedding|brand|website|cafe|clinic|office)\b|budget|how much|your (?:rate|price|charge)/i.test(m.text)) n += 2;
    if (/\b(?:i|we) (?:charge|can do (?:it|this)|will charge|quote)\b|my (?:rate|fee|charges?)|will be (?:₹|rs|\$)|would be (?:₹|rs|\$)|advance (?:to start|before)/i.test(m.text)) n -= 3;
    score.set(m.from, score.get(m.from)! + n);
  }
  const others = people.filter(p => !/^(?:you|me)$/i.test(p));
  const client = chosen !== undefined ? chosen : people.length > others.length && others.length === 1 ? others[0] : [...others].sort((a, b) => score.get(b)! - score.get(a)!)[0] ?? '';
  const isClient = (m: ChatMessage) => (m.from ? m.from === client : null);

  // The price that stands: the last total named before the other side said yes, else the last one named.
  type Total = Money & {i: number};
  const totals: Total[] = [], advances: Total[] = [];
  let agreedAt = -1;
  const said = (i: number) => messages[i], quoteOf = (i: number) => short(said(i).text);
  messages.forEach((m, i) => {
    const cash = moneyIn(m.text, currency), rows = listItems(m.text), late = agreedAt >= 0 && EXTRA.test(m.text);
    if (cash.length && !late) {
      const summed = rows.length >= 2 && rows.every(r => r.price !== null) ? cash.filter(c => !rows.some(r => r.price === c.amount)) : cash;
      for (const c of summed) {
        const around = m.text.slice(Math.max(0, c.at - 28), c.at + c.raw.length + 28).split('\n').find(l => l.includes(c.raw)) ?? '';
        const own = m.text.slice(c.at + c.raw.length, c.at + c.raw.length + 14);
        if (/^\s*(?:each|per\b|\/\s*(?:page|post|reel|hour|day|photo|video|piece)|an hour|a page|only for)/i.test(own)) continue;
        const nearAdvance = ADVANCE.test(around) && (/^[^,.;]{0,14}(?:advance|upfront|up front|deposit|token|now|to start|booking)/i.test(own) || /(?:advance|deposit|token|upfront|booking)[^,.;\d]{0,16}$/i.test(m.text.slice(0, c.at)));
        if (nearAdvance) advances.push({...c, i}); else if (!/\bbalance|remaining|rest\b/i.test(m.text.slice(Math.max(0, c.at - 14), c.at))) totals.push({...c, i});
      }
      if (rows.length >= 2 && rows.every(r => r.price !== null) && !summed.length) totals.push({amount: Math.round(rows.reduce((n, r) => n + r.price!, 0) * 100) / 100, currency: cash[0].currency, at: 0, raw: '', marked: true, i});
    }
    const yes = (YES.test(m.text) || YES_INSIDE.test(m.text)) && !NO.test(m.text);
    if (yes && agreedAt < 0 && totals.some(t => t.i < i && (!m.from || said(t.i).from !== m.from))) agreedAt = i;
    // A yes with the number in it: "ok 45k done".
    else if (yes && agreedAt < 0 && cash.length && totals.some(t => t.i === i) && totals.some(t => t.i < i)) agreedAt = i;
  });
  const before = agreedAt >= 0 ? totals.filter(t => t.i <= agreedAt) : totals;
  // "Total 60k" wins over other figures in the same message.
  const lastI = before.at(-1)?.i, same = before.filter(t => t.i === lastI);
  const total = same.find(t => /total|final|all|overall|package/i.test(said(t.i).text.slice(Math.max(0, t.at - 18), t.at + t.raw.length + 14))) ?? same.reduce<Total | undefined>((a, b) => (!a || b.amount > a.amount ? b : a), undefined);
  const named = [total, ...totals, ...advances].map(x => x?.currency).find(Boolean) ?? null;
  const cur = (currencyCodes as readonly string[]).includes(named ?? currency) ? named ?? currency : currency;

  // What is asked for: a list wins, then the first request; the other side's own list of what they will do counts.
  let items: {title: string; price: number | null}[] = [], workAt = -1;
  const until = agreedAt >= 0 ? agreedAt + 1 : messages.length;
  for (let i = until - 1; i >= 0 && !items.length; i--) { const list = listItems(said(i).text); if (list.length) { items = list; workAt = i; } }
  for (let i = 0; i < until && !items.length; i++) if (isClient(said(i)) !== false || people.length < 2) { const asked = askedItems(said(i).text); if (asked.length) { items = asked.map(title => ({title, price: null})); workAt = i; } }
  for (let i = 0; i < until && !items.length; i++) { const asked = askedItems(said(i).text); if (asked.length) { items = asked.map(title => ({title, price: null})); workAt = i; } }
  items = items.slice(0, 30);
  const first = items[0]?.title ?? '';
  // "₹18,000 for the logo, 2 concepts": how many the client gets to choose from is part of what was promised.
  if (items.length === 1 && !/concept|option|variation/i.test(items[0].title)) for (let i = until - 1; i >= 0; i--) {
    const many = said(i).text.match(/\b(\d{1,2}|two|three|four|five|six)\s+(?:(?:design|logo|initial|different)\s+)?(concepts?|options?|variations?)\b/i);
    if (many) { items = [{...items[0], title: `${items[0].title}, ${WORDNUM[many[1].toLowerCase()] ?? many[1]} ${many[2].toLowerCase()}`}]; break; }
  }
  const priced = items.length > 0 && items.every(i => i.price !== null);
  const sum = priced ? Math.round(items.reduce((n, i) => n + i.price!, 0) * 100) / 100 : null;
  const fee = total?.amount ?? sum ?? 0;
  // Item prices are kept only when they add up to the price agreed.
  const keep = priced && sum === fee;

  // Deposit: "50% advance", "half upfront", or an amount that is a clean share of the price.
  let deposit: Found<number> | undefined, advanceNote = '';
  messages.forEach((m, i) => {
    if (agreedAt >= 0 && i > agreedAt + 3) return;
    const pct = m.text.match(/(\d{1,2}|100)\s?%\s*(?:\w+\s+){0,2}(?:advance|upfront|up front|deposit|now|token|to start|before|first)/i) ?? m.text.match(/(?:advance|upfront|deposit|token)(?:\s+(?:of|is|=|:))?\s*(\d{1,2}|100)\s?%/i) ?? m.text.match(/(\d{1,2})\s?%[^.\n]{0,30}\band\b[^.\n]{0,20}(?:rest|balance|remaining|\d{1,2}\s?%)[^.\n]{0,40}(?:deliver|complet|finish|after|done)/i);
    if (pct) deposit = {value: Number(pct[1]), quote: short(m.text), from: m.from};
    else if (/\bhalf\b[^.\n]{0,20}(?:advance|upfront|up front|now|first)|aadha advance/i.test(m.text)) deposit = {value: 50, quote: short(m.text), from: m.from};
  });
  const adv = advances.filter(a => agreedAt < 0 || a.i <= agreedAt + 3).at(-1);
  if (!deposit && adv && fee > adv.amount) {
    const pct = Math.round(adv.amount / fee * 10000) / 100;
    if (Math.abs(Math.round(fee * pct) / 100 - adv.amount) < 0.005) deposit = {value: pct, quote: quoteOf(adv.i), from: said(adv.i).from};
    else advanceNote = `Advance of ${adv.raw} before work starts, balance on delivery.`;
  }

  let due: Found<string> | undefined, revisions: Found<number> | undefined, excluded: Found<string> | undefined;
  messages.forEach((m, i) => {
    if (agreedAt >= 0 && i > agreedAt + 3) return;
    const base = m.at ?? today, day = DUE_WORD.test(m.text) ? dueIn(m.text, base, monthFirst) : null;
    if (day && day >= today) due = {value: day, quote: short(m.text), from: m.from};
    const rounds = m.text.match(/(\d{1,2}|one|two|three|four|five)\s+(?:free\s+|round(?:s)?\s+(?:of\s+)?)?(?:revisions?|rounds?|iterations?|corrections?|changes)/i);
    if (rounds) revisions = {value: WORDNUM[rounds[1].toLowerCase()] ?? Number(rounds[1]), quote: short(m.text), from: m.from};
    const out = m.text.match(EXCLUDE);
    if (out && out[0].trim().length > 6) excluded = {value: cap(short(out[0], 300)), quote: short(m.text), from: m.from};
  });

  const inputs: string[] = [];
  for (const m of messages) {
    const give = isClient(m) !== false ? m.text.match(GIVES) : null, want = isClient(m) !== true ? m.text.match(WANTS) : null;
    for (const x of [give?.[1], want?.[1]]) { const t = x && cap(tidy(x.replace(/\s+(?:by|on|tomorrow|today|tonight|soon|now|to you|over|in a)\b.*$/i, ''))); if (t && usefulItem(t) && !moneyIn(x!).length && !/invoice|advance|payment|link|quote|proposal|contract|agreement|scope/i.test(t) && !inputs.includes(t)) inputs.push(t); }
  }
  const later = agreedAt < 0 ? [] : messages.slice(agreedAt + 1).filter(m => isClient(m) !== false && EXTRA.test(m.text) && !YES.test(m.text)).map(m => ({text: short(m.text, 200), from: m.from}));

  const exclusions = [excluded?.value, ...later.map(l => `Asked for after the price was agreed, not in it: “${l.text}”`)].filter(Boolean).join('\n').slice(0, 3000);
  const title = subject.length >= 3 ? subject : items.length > 2 ? `${first} and more` : items.length === 2 ? `${first} and ${items[1].title.charAt(0).toLowerCase() + items[1].title.slice(1)}` : first;
  const scopeItems: Item[] = items.map((it, i) => ({id: 'i_chat' + (i + 1), title: it.title.slice(0, 200), qty: 1, unit: '', price: keep ? it.price : null, acceptance: ''}));
  const numberName = /^[+\d\s()-]+$/.test(client);
  const scope: Scope = {
    ...blank, ...defaults, title: title.slice(0, 160), client: numberName ? '' : client.slice(0, 120), currency: cur as Scope['currency'], fee, items: scopeItems, deliverables: '',
    exclusions: [defaults.exclusions, exclusions].filter(Boolean).join('\n').slice(0, 3000), due: due?.value ?? '',
    ...(inputs.length ? {client_inputs: inputs.slice(0, 10).map((t, i) => ({id: 'c_chat' + (i + 1), title: t.slice(0, 200), due: ''}))} : {}),
    ...(revisions ? {revisions: Math.min(50, revisions.value)} : {}),
    ...(deposit && deposit.value > 0 ? {deposit_pct: deposit.value} : {}),
    ...(advanceNote ? {payment_terms: advanceNote} : {}),
  };
  const missing: ChatDraft['missing'] = [];
  if (!scope.client) missing.push('client');
  if (!items.length) missing.push('work');
  if (!fee) missing.push('price');
  if (!due) missing.push('due');
  if (!revisions) missing.push('revisions');
  if (!exclusions) missing.push('excluded');
  return {
    scope, people, client, priceAgreed: agreedAt >= 0 && !!fee, later, missing,
    found: {
      ...(items.length ? {work: {value: items.map(i => i.title).join(', '), quote: quoteOf(workAt), from: said(workAt).from}} : {}),
      ...(total ? {price: {value: fee, quote: quoteOf(total.i), from: said(total.i).from}} : fee && workAt >= 0 ? {price: {value: fee, quote: quoteOf(workAt), from: said(workAt).from}} : {}),
      ...(deposit ? {deposit} : {}), ...(due ? {due} : {}), ...(revisions ? {revisions} : {}), ...(excluded ? {excluded} : {}),
    },
  };
}
