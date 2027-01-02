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
let arabicRetryAt = 0;
function fetchArabic() {
  if (arabic !== 'no' || Date.now() < arabicRetryAt) return;
  arabic = 'asked';
  import('@/lib/i18n/ar-app').then(() => { arabic = 'here'; listeners.forEach(fn => fn()); }, () => { arabic = 'no'; arabicRetryAt = Date.now() + 10_000; });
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

function savedLang(): Lang {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    return isAppLang(saved) ? saved : 'en';
  } catch {
    return 'en';
  }
}

function getClientLangSnapshot(): Lang {
  const saved = savedLang();
  return saved === 'ar' && arabic !== 'here' ? 'en' : saved;
}

function getServerLangSnapshot(): Lang {
  return 'en';
}

export function AppLangProvider({children}: {children: React.ReactNode}) {
  const lang = useSyncExternalStore(subscribeLang, getClientLangSnapshot, getServerLangSnapshot);

  useEffect(() => {
    if (savedLang() === 'ar' && arabic !== 'here') fetchArabic();
    setAppPageLang(lang);
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      /* ignore storage errors */
    }
    if (next === 'ar' && arabic !== 'here') fetchArabic();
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

export function LangSwitcher({compact = false}: {compact?: boolean}) {
  const {lang, setLang} = useAppLang();
  return (
    <div
      className={`inline-flex items-center rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] p-0.5 ${
        compact ? 'text-xs' : 'text-xs'
      }`}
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
            className={`!min-h-[30px] !px-2 !py-0.5 whitespace-nowrap rounded-[4px] font-medium transition ${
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
