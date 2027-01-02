'use client';

import {createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore} from 'react';
import {APP_LANGS, isAppLang, LANG_STORAGE_KEY, type AppLang as Lang} from '@/lib/i18n/core';
import {getAppStrings, type AppStrings} from '@/lib/i18n/app-strings';
import {setAppPageLang} from '@/lib/page-lang';

interface AppLangContextValue {
  lang: Lang;
  setLang: (next: Lang) => void;
  strings: AppStrings;
}

const AppLangContext = createContext<AppLangContextValue>({
  lang: 'en',
  setLang: () => {},
  strings: getAppStrings('en'),
});

const SHORT_LABELS: Record<Lang, string> = {
  en: 'EN',
  ta: 'தமிழ்',
  hi: 'हिन्दी',
  ar: 'العربية',
};

const GROUP_LABEL: Record<Lang, string> = {en: 'Interface language', ta: 'செயலியின் மொழி', hi: 'ऐप की भाषा', ar: 'لغة التطبيق'};

const listeners = new Set<() => void>();
/** Arabic is a file of its own, fetched when it is first wanted; English shows until it is here. */
let arabic: 'no' | 'asked' | 'here' = 'no';
function fetchArabic() {
  if (arabic !== 'no') return;
  arabic = 'asked';
  import('@/lib/i18n/ar-app').then(() => { arabic = 'here'; listeners.forEach(fn => fn()); }, () => { arabic = 'no'; });
}

function subscribeLang(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === LANG_STORAGE_KEY) listener();
  };
  if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
  };
}

function getClientLangSnapshot(): Lang {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'ar' && arabic !== 'here') { fetchArabic(); return 'en'; }
    return isAppLang(saved) ? saved : 'en';
  } catch {
    return 'en';
  }
}

function getServerLangSnapshot(): Lang {
  return 'en';
}

export function AppLangProvider({children}: {children: React.ReactNode}) {
  const lang = useSyncExternalStore(subscribeLang, getClientLangSnapshot, getServerLangSnapshot);

  useEffect(() => {
    setAppPageLang(lang);
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      /* ignore storage errors */
    }
    listeners.forEach((fn) => fn());
  }, []);

  const value = useMemo(
    () => ({
      lang,
      setLang,
      strings: getAppStrings(lang),
    }),
    [lang, setLang],
  );

  return <AppLangContext.Provider value={value}>{children}</AppLangContext.Provider>;
}

export function useAppLang() {
  return useContext(AppLangContext);
}

/** The languages side by side, or (compact) as one small list where there is no room for four names, as in a phone's header. */
export function LangSwitcher({compact = false}: {compact?: boolean}) {
  const {lang, setLang} = useAppLang();
  if (compact) return (
    <select className="lang-names lang-list" aria-label={GROUP_LABEL[lang]} value={lang} onChange={e => { if (isAppLang(e.target.value)) setLang(e.target.value); }}>
      {APP_LANGS.map(code => <option key={code} value={code} lang={code}>{SHORT_LABELS[code]}</option>)}
    </select>
  );
  return (
    <div
      className="inline-flex items-center rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] p-0.5 text-xs"
      role="group"
      aria-label={GROUP_LABEL[lang]}
    >
      {APP_LANGS.map((code) => {
        const active = lang === code;
        return (
          <button
            key={code}
            type="button"
            onClick={() => setLang(code)}
            aria-pressed={active}
            lang={code}
            // Its own letters come with the language: three names here would otherwise fetch 1 MB of fonts on every first visit.
            className={`${active ? '' : 'lang-names '}!min-h-[30px] !px-2 !py-0.5 whitespace-nowrap rounded-[4px] font-medium transition ${
              active
                ? 'bg-[var(--accent)] !text-[var(--on-accent)]'
                : 'bg-transparent !text-[var(--ink-2)] hover:!text-[var(--ink)]'
            }`}
          >
            {SHORT_LABELS[code]}
          </button>
        );
      })}
    </div>
  );
}
