'use client';
import {useAppLang} from '../components/app-lang-provider';
import {fill} from '@/lib/i18n/side-strings';
import {LOOK_STRINGS} from '@/lib/i18n/look-strings';
import {PAYER_STRINGS} from '@/lib/i18n/payer-strings';
import {formatDay, localDay} from '@/lib/time';

/** "today", "yesterday", "6 days ago", in the reader's language. */
export function ago(iso: string | null | undefined, lang: string, now = Date.now()) {
  const t = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(t)) return '';
  return new Intl.RelativeTimeFormat(lang === 'en' ? 'en-GB' : lang + '-u-nu-latn', {numeric: 'auto'}).format(-Math.max(0, Math.floor((now - t) / 86400_000)), 'day');
}
/** The new look's words in the owner's language. */
export function useWords() {
  const {lang, strings} = useAppLang(), t = LOOK_STRINGS[lang];
  return {t, lang, strings, fill, day: (iso: string | null | undefined) => formatDay(iso && localDay(iso), lang), ago: (iso: string | null | undefined) => ago(iso, lang)};
}
/** The same, with the words for the person who pays. */
export function usePayerWords() {
  const w = useWords();
  return {...w, p: PAYER_STRINGS[w.lang]};
}
