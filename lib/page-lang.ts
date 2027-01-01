import {dirOf} from './i18n/core';

// I18N-01: the language of the page as the browser is told it (<html lang>): screen readers, hyphenation and the
// Hindi and Tamil type sizes follow it. A client's page is in the client's language, whatever language the
// owner's side of the app is set to in this browser; every other page is in the app's language.
let clientPage: string | null = null, app = 'en';
const apply = () => { const html = document.documentElement; html.lang = clientPage ?? app; html.dir = dirOf(html.lang); };
export function setAppPageLang(lang: string) { app = lang; apply(); }
/** Called by a client's page while it is open; the returned function gives the page back to the app. */
export function setClientPageLang(lang: string) { clientPage = lang; apply(); return () => { clientPage = null; apply(); }; }
