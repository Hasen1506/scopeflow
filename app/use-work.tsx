'use client';
import {Fragment, useEffect, useMemo, useSyncExternalStore, type ReactNode} from 'react';
import {loadCatalog, translator} from '@/lib/i18n';
import type {AppLang} from '@/lib/i18n/core';
import {sayText, sayWork, type Book, type WorkKey} from '@/lib/i18n/work';
import {formatDay, formatInZone, monthName} from '@/lib/time';
import {ago} from './look/words';
import {useAppLang} from './components/app-lang-provider';

let book: Book | null = null, state = 'en';
const ready = new Set<AppLang>(['en']), asked = new Set<AppLang>(), listeners = new Set<() => void>();
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
function load(lang: AppLang) {
  if (ready.has(lang) || asked.has(lang)) return;
  asked.add(lang);
  Promise.all([import('@/lib/i18n/work-strings'), loadCatalog(lang)]).then(([words]) => { book = words; ready.add(lang); state = [...ready].join(); listeners.forEach(f => f()); }, () => { asked.delete(lang); });
}

/** For a message shown outside a component (a pop-up): the same words, in the language the page is in now. */
export function sayNow(text: string): string {
  const lang = typeof document === 'undefined' ? 'en' : document.documentElement.lang as AppLang;
  return sayText(book, ready.has(lang) ? lang : 'en', text);
}

/** The working panels' words in the reader's language. English shows until the others have loaded. */
export function useWork(also: AppLang = 'en') {
  const {lang: chosen} = useAppLang(), now = useSyncExternalStore(subscribe, () => state, () => 'en');
  useEffect(() => { load(chosen); load(also); }, [chosen, also]);
  return useMemo(() => {
    const has = now.split(','), lang: AppLang = has.includes(chosen) ? chosen : 'en';
    const w = (key: WorkKey, vars?: Record<string, string | number>) => sayWork(book, lang, key, vars);
    return {
      lang, w, t: translator(lang),
      /** A finished English sentence from the shared rules, said again in this language. */
      say: (text: string, to: AppLang = lang) => sayText(book, has.includes(to) ? to : 'en', text),
      /** The same words with an element (a link, a figure) in one of the places. */
      rich: (key: WorkKey, parts: Record<string, ReactNode>) => w(key).split(/(\{\w+\})/).map((p, i) => { const m = /^\{(\w+)\}$/.exec(p); return <Fragment key={i}>{m && m[1] in parts ? parts[m[1]] : p}</Fragment>; }),
      currency: (c: {code: string; name: string}) => { try { return (lang !== 'en' && new Intl.DisplayNames(lang, {type: 'currency'}).of(c.code)) || c.name; } catch { return c.name; } },
      day: (d: string | null | undefined) => formatDay(d, lang),
      at: (iso: string | null | undefined, zone?: string | null) => formatInZone(iso, zone, lang),
      month: (m: string) => monthName(m, lang), ago: (iso: string | null | undefined) => ago(iso, lang),
    };
  }, [chosen, now]);
}
/** One of these words where a hook can’t be called. */
export function Word({k, vars}: {k: WorkKey; vars?: Record<string, string | number>}) { return <>{useWork().w(k, vars)}</>; }
export type Work = ReturnType<typeof useWork>;
