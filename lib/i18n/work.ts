// The words of the working panels (changes, money, invoices, approval) in the app's other languages, keyed by the
// English sentence: what an English reader sees is the key itself, and a key without a translation does not compile
// (work-strings.ts). The book is loaded only for a reader who needs it.
import type {AppLang} from './core';
import type {SAID, WORK} from './work-strings';

export type WorkKey = keyof typeof WORK;
export type Book = {WORK: Readonly<Record<string, readonly [hi: string, ta: string]>>; SAID: Readonly<Record<string, readonly [hi: string, ta: string]>>};
export type SaidKey = keyof typeof SAID;
type Vars = Record<string, string | number>;

const put = (text: string, vars: Vars = {}) => text.replace(/\{(\w+)\}/g, (all, k: string) => k in vars ? String(vars[k]) : all);
const pick = (pair: readonly [string, string] | undefined, lang: AppLang) => pair && (lang === 'hi' ? pair[0] : pair[1]);

export function sayWork(book: Book | null, lang: AppLang, key: string, vars?: Vars): string {
  return put((lang !== 'en' && pick(book?.WORK[key], lang)) || key, vars);
}

const patterns = new WeakMap<Book, {key: string; test: RegExp; names: string[]}[]>();
function patternsOf(book: Book) {
  let list = patterns.get(book);
  if (!list) {
    // The longest sentence first, so a general one never takes the words of a more exact one.
    list = Object.keys(book.SAID).filter(k => k.includes('{')).sort((a, b) => b.length - a.length).map(key => {
      const names: string[] = [];
      const source = key.split(/(\{\w+\})/).map(p => { const m = /^\{(\w+)\}$/.exec(p); if (!m) return p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); names.push(m[1]); return '([\\s\\S]+?)'; }).join('');
      return {key, test: new RegExp('^' + source + '$'), names};
    });
    patterns.set(book, list);
  }
  return list;
}
/** A finished English sentence from the shared rules (a reason, a status, a warning). One it does not know stays as it is. */
export function sayText(book: Book | null, lang: AppLang, text: string): string {
  if (lang === 'en' || !book || !text) return text;
  const whole = pick(book.SAID[text], lang);
  if (whole) return whole;
  for (const p of patternsOf(book)) {
    const m = p.test.exec(text);
    if (m) return put(pick(book.SAID[p.key], lang)!, Object.fromEntries(p.names.map((n, i) => [n, n === 'how' || n === 'what' ? sayText(book, lang, m[i + 1]) : m[i + 1]])));
  }
  return text;
}
/** The language a message is written in, as far as its letters tell: an answer to it is written in the same one. */
export function scriptOf(text: string): AppLang {
  const n = (r: RegExp) => text.match(r)?.length ?? 0, hi = n(/\p{Script=Devanagari}/gu), ta = n(/\p{Script=Tamil}/gu);
  return Math.max(hi, ta) <= n(/[a-z]/gi) ? 'en' : hi >= ta ? 'hi' : 'ta';
}
