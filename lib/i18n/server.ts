import 'server-only';
import {DEFAULT_LANG, isLang, parseAcceptLanguage, type Catalog, type Lang} from './core';
import hi from '../../messages/hi.json';
import ta from '../../messages/ta.json';
import ar from '../../messages/ar.json';
import es from '../../messages/es.json';
import fr from '../../messages/fr.json';
import de from '../../messages/de.json';
import pt from '../../messages/pt.json';

const CATALOGS: Partial<Record<Lang, Catalog>> = {hi, ta, ar, es, fr, de, pt};
export type FirstLang = {queryLang: Lang | null; acceptLang: Lang | null; /** The language the agreement is written in, when the page already knows it. */ agreed?: Lang | null; catalog: Catalog | null};
/** What a client page needs to be in the reader's language from its first paint: ?lang=, else the agreement's, else the browser's. */
export function firstLang(query: string | string[] | undefined, accept: string | null, agreed: Lang | null = null): FirstLang {
  const q = Array.isArray(query) ? query[0] : query, queryLang = isLang(q) ? q : null, acceptLang = parseAcceptLanguage(accept);
  return {queryLang, acceptLang, ...(agreed ? {agreed} : {}), catalog: CATALOGS[queryLang ?? agreed ?? acceptLang ?? DEFAULT_LANG] ?? null};
}
