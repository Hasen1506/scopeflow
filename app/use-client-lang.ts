'use client';
import {useEffect, useMemo, useState} from 'react';
import {LANG_STORAGE_KEY, addCatalog, hasCatalog, isLang, loadCatalog, pickLang, translator, type Lang} from '@/lib/i18n';
import type {FirstLang} from '@/lib/i18n/server';
import {setClientPageLang} from '@/lib/page-lang';

/**
 * The client page's language. ?lang= > the reader's own choice on this device > the language the owner set
 * on the agreement > the browser's > English. A language that is not on the device yet is fetched, and the
 * page keeps the one it is showing until then.
 */
export function useClientLang({queryLang, acceptLang, agreed: early, catalog}: FirstLang, agreed?: string) {
  const first = queryLang ?? early ?? acceptLang ?? 'en';
  addCatalog(first, catalog);
  const [chosen, setChosen] = useState<Lang | null>(queryLang), [shown, setShown] = useState<Lang>(hasCatalog(first) ? first : 'en');
  useEffect(() => { if (queryLang) return; try { const s = localStorage.getItem(LANG_STORAGE_KEY); if (isLang(s)) queueMicrotask(() => setChosen(s)); } catch { /* storage blocked */ } }, [queryLang]);
  const wanted = pickLang({query: chosen, scope: agreed ?? early ?? undefined, accept: acceptLang ?? undefined});
  useEffect(() => { let live = true; loadCatalog(wanted).then(() => { if (live) setShown(wanted); }, () => { /* offline: keep the language on screen */ }); return () => { live = false; }; }, [wanted]);
  const lang = hasCatalog(wanted) ? wanted : shown, t = useMemo(() => translator(lang), [lang]);
  useEffect(() => setClientPageLang(lang), [lang]);
  const choose = (next: Lang) => {
    setChosen(next);
    try { localStorage.setItem(LANG_STORAGE_KEY, next); } catch { /* storage blocked */ }
    const url = new URL(location.href); url.searchParams.set('lang', next); history.replaceState(null, '', url.pathname + url.search);
  };
  return {lang, t, choose};
}
