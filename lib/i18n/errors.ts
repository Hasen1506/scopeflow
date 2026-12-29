// What went wrong, in the reader's language. The server answers in English (its messages are also the
// API's); the client page shows the matching line from the catalogs. tests/property/global.test.mjs reads
// every client route and fails when one of its messages has no line here.
import type {Translate} from './core';

const RULES: [RegExp, string][] = [
  [/money is already recorded on this agreement in/, 'decide.currency'],
  [/^Too many (?:requests|attempts)\b/, 'err.limited'],
  [/link was not found/, 'err.link'],
  [/closed (?:this link|their ContractLock account)|link is closed/, 'err.closed'],
  [/link (?:has )?expired/, 'err.expired'],
  [/not for the current approved agreement|has been replaced\. Ask|Only the current approved version|link the creator sent to your role/, 'err.latest'],
  [/already (?:has a decision|countersigned|been settled)|(?:is|are) waiting for you/, 'err.decided'],
  [/^This is your own link/, 'err.own'],
  [/^They said something new/, 'err.new'],
  [/questions are still open/, 'err.points'],
  [/link was closed\. Ask/, 'err.latest'],
  [/already settled|already said so|cannot agree to your own|nothing to agree to|Only the other side/, 'err.decided'],
  [/^That (?:file |question )?was not found/, 'err.reload'],
  [/^(?:Name what|Provide kind)/, 'err.fields'],
  [/newer version of this scope exists|Reload|Version mismatch|did not load completely|changed at the same time|^Origin not allowed|(?:Invoice|Payment) not found|need an email code|no code is needed|no decision yet/, 'err.reload'],
  [/^(?:Enter your name|Confirm that you reviewed|Please describe|Say what|Provide valid JSON|Choose send)/, 'err.fields'],
  [/can’t be signed right now/, 'err.signing'],
  [/payment reference|razorpay_order_id/, 'err.payFields'],
  [/more than the whole agreement/, 'err.payMuch'],
  [/reference was already reported/, 'err.payTwice'],
  [/once this version is approved/, 'err.payLater'],
  [/still being processed|once Razorpay confirms|confirmation did not verify/, 'err.payWait'],
  [/already (?:cover|paid|made)|has no deposit|pays you|was already made/, 'err.payDone'],
  [/(?:Online|card) (?:card )?payment is not|not set up for this scope/i, 'err.payOffline'],
  [/^Enter the 6-digit/, 'err.code'],
  [/^(?:This code (?:has expired|was already used)|Too many wrong codes)/, 'err.codeNew'],
  [/sent a moment ago/, 'err.codeWait'],
  [/^Too many codes|codes were already sent|^Codes cannot be sent for/, 'err.codeToday'],
  [/^Codes (?:cannot|can’t)|has not set your|could not be sent|couldn’t be sent/i, 'err.codeSend'],
];
/** The catalog key for a server message, or null when there is none. */
export const errorKey = (message: string): string | null => RULES.find(([r]) => r.test(message))?.[1] ?? null;
/** The message to show for a failed request: the server's own words in English, else the reader's language. */
export function sayError(e: unknown, t: Translate): string {
  const message = e instanceof Error ? e.message : String(e);
  if ((e as {code?: string} | null)?.code === 'no_answer') return t('err.noAnswer');
  if (t('lang.name') === 'English') return message;
  const wrong = /^That code is not right\. (\d+)/.exec(message);
  if (wrong) return t('err.codeWrong', {count: wrong[1]});
  return t(errorKey(message) ?? 'err.other');
}
