// UX-11: the time by the server's clock, learned from its answers (browser only). A phone whose clock is a few
// minutes off must not decide whether something was made before or after a button was pressed.
let ahead = 0;
/** Every answer says when it was sent (the Date header, whole seconds). */
export function heardFrom(date: string | null, now = Date.now()) {
  const t = date ? Date.parse(date) : NaN;
  if (Number.isFinite(t)) ahead = Math.abs(t - now) < 2000 ? 0 : t - now;
}
export const serverNow = (now = Date.now()) => new Date(now + ahead);
