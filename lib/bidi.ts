import bidiFactory from 'bidi-js';

// Writing that runs from right to left (Arabic, Hebrew, Urdu and others), and the numbers and Latin words in the middle
// of it, which run from left to right. The order on the page follows the Unicode Bidirectional Algorithm (UAX #9).
const bidi = bidiFactory();
const RTL = /[\u200f\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u;
/** Whether anything in the text runs from right to left. */
export const hasRtl = (text: string) => RTL.test(text);
const STRONG = /[\p{L}\p{Nl}]/u;
/** The direction of a paragraph: that of its first letter. */
export function paragraphDirection(text: string): 'ltr' | 'rtl' {
  for (const ch of text) {
    if (ch === '\u200f' || ch === '\u061c' || (RTL.test(ch) && STRONG.test(ch))) return 'rtl';
    if (ch === '\u200e' || STRONG.test(ch)) return 'ltr';
  }
  return 'ltr';
}

// Marks that turn the order of other characters around. A name or a price could be made to read as something else with
// them, so they have no effect here: what an agreement says is the order in which it was written.
const OVERRIDES = /[\u202a-\u202e\u2066-\u2069]/g;
/** One line cut into pieces in the order they stand on the page from the left; `rtl` pieces are still in reading order. */
export function visualPieces(line: string): {text: string; rtl: boolean}[] {
  const text = line.replace(OVERRIDES, '');
  if (!hasRtl(text)) return [{text, rtl: false}];
  const {levels} = bidi.getEmbeddingLevels(text, paragraphDirection(text));
  const pieces: {text: string; level: number}[] = [];
  let at = 0;
  for (const ch of text) { // whole characters: a pair of surrogates has one level
    const last = pieces.at(-1), level = levels[at];
    if (last && last.level === level) last.text += ch; else pieces.push({text: ch, level});
    at += ch.length;
  }
  let highest = 0;
  for (const p of pieces) if (p.level > highest) highest = p.level;
  for (let level = highest; level > 0; level--) for (let i = 0; i < pieces.length; i++) { // rule L2
    let end = i;
    while (end < pieces.length && pieces[end].level >= level) end++;
    if (end > i) {
      for (let a = i, b = end - 1; a < b; a++, b--) { const tmp = pieces[a]; pieces[a] = pieces[b]; pieces[b] = tmp; }
      i = end;
    }
  }
  return pieces.map(p => ({text: p.text, rtl: p.level % 2 === 1}));
}
/** Punctuation and spaces of a right-to-left piece, as a font that knows no direction has to draw them: last first, and brackets turned. */
export const mirrored = (text: string) => [...text].reverse().map(ch => bidi.getMirroredCharacter(ch) ?? ch).join('');
/** A line that continues a paragraph keeps its direction, whatever it happens to begin with (an unseen mark says so). */
export const keepDirection = (line: string, direction: 'ltr' | 'rtl') => line && paragraphDirection(line) !== direction ? (direction === 'rtl' ? '\u200f' : '\u200e') + line : line;
