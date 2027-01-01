// The words of the working panels (changes, money, invoices, approval) in the app's other languages, keyed by the
// English sentence: what an English reader sees is the key itself, and a key without a translation does not compile
// (work-strings.ts). The book is loaded only for a reader who needs it.
import {apart, type AppLang} from './core';
import type {PAGES} from './page-strings';
import type {SAID, WORK} from './work-strings';

export type WorkKey = keyof typeof WORK;
/** The pages around the workspace: settings, plans, templates, help, sign-in (page-strings.ts). */
export type PageKey = keyof typeof PAGES;
/** Hindi and Tamil share a book; Arabic has one of its own, with the words alone. */
type Words = string | readonly [hi: string, ta: string];
export type Book = {WORK: Readonly<Record<string, Words>>; SAID: Readonly<Record<string, Words>>};
export type SaidKey = keyof typeof SAID;
type Vars = Record<string, string | number>;

const put = (text: string, vars: Vars = {}) => text.replace(/\{(\w+)\}/g, (all, k: string) => k in vars ? apart(text, vars[k]) : all);
const pick = (said: Words | undefined, lang: AppLang) => typeof said === 'string' ? said : said && (lang === 'hi' ? said[0] : said[1]);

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
/**
 * A finished English sentence from the shared rules (a reason, a status, a warning). One it does not know stays as it is.
 * A blank named how or what holds words of ours too, and one named list several of them. Sentences in a row are said
 * one by one when all of them are known.
 */
export function sayText(book: Book | null, lang: AppLang, text: string): string {
  if (lang === 'en' || !book || !text) return text;
  const whole = pick(book.SAID[text], lang);
  if (whole) return whole;
  const parts = text.split(/(?<=[.!?]) (?=\p{Lu})/u).map(x => known(book, lang, x));
  return parts.length > 1 && parts.every(x => x != null) ? parts.join(' ') : known(book, lang, text) ?? text;
}
function known(book: Book, lang: AppLang, text: string): string | null {
  const whole = pick(book.SAID[text], lang);
  if (whole) return whole;
  for (const p of patternsOf(book)) {
    const m = p.test.exec(text);
    if (m) return put(pick(book.SAID[p.key], lang)!, Object.fromEntries(p.names.map((n, i) => [n, /^(how|what)/.test(n) ? sayText(book, lang, m[i + 1]) : n === 'list' ? m[i + 1].split(', ').map(x => sayText(book, lang, x)).join(', ') : m[i + 1]])));
  }
  return null;
}
/** The language a message is written in, as far as its letters tell: an answer to it is written in the same one. */
export function scriptOf(text: string): AppLang {
  const n = (r: RegExp) => text.match(r)?.length ?? 0, hi = n(/\p{Script=Devanagari}/gu), ta = n(/\p{Script=Tamil}/gu), ar = n(/\p{Script=Arabic}/gu), most = Math.max(hi, ta, ar);
  return most <= n(/[a-z]/gi) ? 'en' : most === hi ? 'hi' : most === ta ? 'ta' : 'ar';
}
