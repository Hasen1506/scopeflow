'use client';

import {createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore} from 'react';
import {DEFAULT_LANG, isLang, LANG_STORAGE_KEY, type Lang} from '@/lib/i18n/core';
import {getAppStrings, type AppStrings} from '@/lib/i18n/app-strings';

interface AppLangContextValue {
  lang: Lang;
  setLang: (next: Lang) => void;
  strings: AppStrings;
}

const AppLangContext = createContext<AppLangContextValue>({
  lang: DEFAULT_LANG,
  setLang: () => {},
  strings: getAppStrings(DEFAULT_LANG),
});

const SHORT_LABELS: Record<Lang, string> = {
  en: 'EN',
  ta: 'தமிழ்',
  hi: 'हिन्दी',
};

const listeners = new Set<() => void>();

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
  if (typeof window === 'undefined') return DEFAULT_LANG;
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    return isLang(saved) ? saved : DEFAULT_LANG;
  } catch {
    return DEFAULT_LANG;
  }
}

function getServerLangSnapshot(): Lang {
  return DEFAULT_LANG;
}

export function AppLangProvider({children}: {children: React.ReactNode}) {
  const lang = useSyncExternalStore(subscribeLang, getClientLangSnapshot, getServerLangSnapshot);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
      document.documentElement.lang = next;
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

export function LangSwitcher({compact = false}: {compact?: boolean}) {
  const {lang, setLang} = useAppLang();
  return (
    <div
      className={`inline-flex items-center rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] p-0.5 ${
        compact ? 'text-[11px]' : 'text-[12px]'
      }`}
      role="group"
      aria-label="Interface language"
    >
      {(['en', 'ta', 'hi'] as const).map((code) => {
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
