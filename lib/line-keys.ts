// UX-09: which keys finish a line of the sheet being written (app/look/write-page.tsx). Pure.
const TYPED_IN = new Set(['text', 'email', 'number', 'date', 'tel', 'url', 'search', 'time', 'month']);
/**
 * Escape closes the line, unless something in front of it took that Escape (an open list or box: those are drawn
 * outside the line but their keys still reach it). Enter closes it from a box one types in, never from a tick.
 */
export function finishesLine(k: {key: string; taken: boolean; inside: boolean; composing: boolean; /** The input's type, or null when it is not an input. */ input: string | null}): boolean {
  if (k.taken || !k.inside) return false;
  return k.key === 'Escape' || (k.key === 'Enter' && !k.composing && k.input !== null && TYPED_IN.has(k.input));
}
