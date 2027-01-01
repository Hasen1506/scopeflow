// Client-page message catalogs (SF-09, owner: WS-07). en is the source; the others must carry the same
// keys and placeholders (tests/property/ws-07-i18n.test.mjs). Only English ships with the page: the
// server sends the reader's language with the first response (lib/i18n/server.ts), and another one is
// fetched when it is picked, so a reader never downloads the languages they do not use.
import en from '../../messages/en.json';
import {makeTranslator, type Catalog, type Lang, type Translate} from './core';

export * from './core';
export {sayError} from './errors';

const loaded: Partial<Record<Lang, Catalog>> & {en: Catalog} = {en};
const cache = new Map<Lang, Translate>();
const LOADERS: Record<Exclude<Lang, 'en'>, () => Promise<{default: Catalog}>> = {
  hi: () => import('../../messages/hi.json'), ta: () => import('../../messages/ta.json'), ar: () => import('../../messages/ar.json'), es: () => import('../../messages/es.json'),
  fr: () => import('../../messages/fr.json'), de: () => import('../../messages/de.json'), pt: () => import('../../messages/pt.json'),
};
export const hasCatalog = (lang: Lang) => !!loaded[lang];
/** Registers a catalog that came with the page. Catalogs are static, so doing it twice changes nothing. */
export function addCatalog(lang: Lang, catalog: Catalog | null | undefined) { if (catalog && !loaded[lang]) loaded[lang] = catalog; }
export async function loadCatalog(lang: Lang): Promise<void> {
  if (lang !== 'en' && !loaded[lang]) addCatalog(lang, (await LOADERS[lang]()).default);
}
/** The translator for `lang` (memoised); English until that language has been loaded. */
export function translator(lang: Lang): Translate {
  const own = loaded[lang];
  if (!own) return translator('en');
  let t = cache.get(lang);
  if (!t) { t = makeTranslator({[lang]: own, en: loaded.en}, lang); cache.set(lang, t); }
  return t;
}
/** English, for code paths that have no language (keeps today's wording). */
export const tEn: Translate = (key, vars) => translator('en')(key, vars);
