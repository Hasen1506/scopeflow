'use client';
import {usePages} from './use-work';

/** The legal pages are written in English only. A reader of another language is told so, in that language. */
export function LegalNote() {
  const {w, lang} = usePages();
  return lang === 'en' ? null : <p className="muted-box" lang={lang} data-testid="legal-note">{w('This page is written in English, and the English text is the one that applies. Ask us before you agree if something is unclear.')}</p>;
}
