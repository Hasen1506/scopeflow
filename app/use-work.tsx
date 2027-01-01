'use client';
import {Fragment, useEffect, useMemo, useSyncExternalStore, type ReactNode} from 'react';
import {loadCatalog, translator} from '@/lib/i18n';
import type {AppLang} from '@/lib/i18n/core';
import {sayText, sayWork, type Book, type PageKey, type WorkKey} from '@/lib/i18n/work';
import {formatDay, formatInZone, monthName} from '@/lib/time';
import {currencyName} from '@/lib/currency';
import {ago} from './look/words';
import {useAppLang} from './components/app-lang-provider';

const books: Partial<Record<AppLang, Book>> = {};
let state = 'en';
/** A language whose words are here, and the same with the words of the pages around the workspace ('hi+'). */
const ready = new Set<string>(['en', 'en+']), asked = new Set<string>(), listeners = new Set<() => void>();
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
function load(lang: AppLang) {
  if (ready.has(lang) || asked.has(lang)) return;
  asked.add(lang);
  Promise.all([bookOf(lang), loadCatalog(lang)]).then(([words]) => { books[lang] = {WORK: {...books[lang]?.WORK, ...words.WORK}, SAID: {...books[lang]?.SAID, ...words.SAID}}; tell(lang); }, () => { asked.delete(lang); });
}
const bookOf = (lang: AppLang): Promise<Book> => lang === 'ar' ? import('@/lib/i18n/ar-work') : import('@/lib/i18n/work-strings');
const pagesOf = (lang: AppLang): Promise<Book> => (lang === 'ar' ? import('@/lib/i18n/ar-pages') : import('@/lib/i18n/page-strings')).then(m => ({WORK: m.PAGES, SAID: m.PAGE_SAID}));
function tell(name: string) { ready.add(name); state = [...ready].join(); listeners.forEach(f => f()); }
/** The pages around the workspace (settings, plans, templates, help, sign-in) have a book of their own: the workspace does not wait for it. */
function loadPages(lang: AppLang) {
  const name = lang + '+';
  if (ready.has(name) || asked.has(name)) return;
  asked.add(name);
  Promise.all([bookOf(lang), pagesOf(lang)]).then(([, words]) => { books[lang] = {WORK: {...books[lang]?.WORK, ...words.WORK}, SAID: {...books[lang]?.SAID, ...words.SAID}}; tell(name); }, () => { asked.delete(name); });
}

/** For a message shown outside a component (a pop-up): the same words, in the language the page is in now. */
export function sayNow(text: string): string {
  const lang = typeof document === 'undefined' ? 'en' : document.documentElement.lang as AppLang;
  return sayText(books[lang] ?? null, ready.has(lang) ? lang : 'en', text);
}

/** The working panels' words in the reader's language. English shows until the others have loaded. */
export function useWork(also: AppLang = 'en') {
  const {lang: chosen} = useAppLang(), now = useSyncExternalStore(subscribe, () => state, () => 'en');
  useEffect(() => { load(chosen); load(also); }, [chosen, also]);
  return useMemo(() => wordsIn<WorkKey>(now.split(','), chosen, ''), [chosen, now]);
}
/** The same for the pages around the workspace, which have words of their own as well. */
export function usePages() {
  const {lang: chosen} = useAppLang(), now = useSyncExternalStore(subscribe, () => state, () => 'en');
  useEffect(() => { load(chosen); loadPages(chosen); }, [chosen]);
  return useMemo(() => wordsIn<WorkKey | PageKey>(now.split(','), chosen, '+'), [chosen, now]);
}
function wordsIn<Key extends string>(has: string[], chosen: AppLang, pages: '' | '+') {
    const lang: AppLang = has.includes(chosen) && has.includes(chosen + pages) ? chosen : 'en';
    const book = books[lang] ?? null;
    const w = (key: Key, vars?: Record<string, string | number>) => sayWork(book, lang, key, vars);
    return {
      lang, w, t: translator(lang),
      /** A finished English sentence from the shared rules, said again in this language. */
      say: (text: string, to: AppLang = lang) => sayText(books[to] ?? null, has.includes(to) ? to : 'en', text),
      /** The same words with an element (a link, a figure) in one of the places. */
      rich: (key: Key, parts: Record<string, ReactNode>) => w(key).split(/(\{\w+\})/).map((p, i) => { const m = /^\{(\w+)\}$/.exec(p); return <Fragment key={i}>{m && m[1] in parts ? parts[m[1]] : p}</Fragment>; }),
      currency: (c: {code: string; name: string}) => currencyName(c, lang),
      day: (d: string | null | undefined) => formatDay(d, lang),
      at: (iso: string | null | undefined, zone?: string | null) => formatInZone(iso, zone, lang),
      month: (m: string) => monthName(m, lang), ago: (iso: string | null | undefined) => ago(iso, lang),
    };
}
/** One of these words where a hook can’t be called. */
export function Word({k, vars}: {k: WorkKey; vars?: Record<string, string | number>}) { return <>{useWork().w(k, vars)}</>; }
/** A sentence of a page that is made on the server, with links or figures in its places. */
export function PageWords({k, parts}: {k: WorkKey | PageKey; parts?: Record<string, ReactNode>}) { return <>{usePages().rich(k, parts ?? {})}</>; }
/** A sentence one of the shared lists in lib/ already holds (what a plan includes, a place's name). */
export function PageSaid({text}: {text: string}) { return <>{usePages().say(text)}</>; }
export type Work = ReturnType<typeof useWork>;
