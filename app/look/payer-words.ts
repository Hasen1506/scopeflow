'use client';
import {PAYER_STRINGS} from '@/lib/i18n/payer-strings';
import {useWords} from './words';

/** The new look's words with those for the person who pays. A file of its own, or the header would bring them to every page. */
export function usePayerWords() {
  const w = useWords();
  return {...w, p: PAYER_STRINGS[w.lang]};
}
