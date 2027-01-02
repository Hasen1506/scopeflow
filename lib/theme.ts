// Looks (L9 / LT-18 / SF-21). "e" is the new look: its own layout (app/look), places instead of menus, and its own type.
// It is what everyone gets who has not chosen. The other four are the look the app had first, in four colourings; both stay, and one press switches. Those four share every component; they differ in tokens, and "c" and "d" also in type,
// density and small layout rules (app/globals.css): "a" = Etched (dark: cream on grained cobalt), "b" = ContractLock
// original (cobalt ink on cream), "c" = Plain (white sheets, black ink), "d" = Ledger (green, close rows). Each has a light
// and a dark scheme. The owner picks the look and a mode (light / dark / follow the system); the choice lives on
// <html data-theme data-mode data-scheme>, is kept in this browser and, when signed in, with the account (GET/PUT
// /api/theme, account_settings.theme_style/theme_mode).
// Client pages (/review, /pay, /cosign) never use what is stored in this browser: they are the new look in the reader's own
// light or dark, or Etched dark when the person who sent the link keeps the old look (data-sender-look, set by the page itself).
// Pure module (no React import), so the root layout (a server component) can import the constants.
export const THEME_KEY = 'termslock:theme';
export const MODE_KEY = 'termslock:mode';
export const THEME_IDS = ['a', 'b', 'c', 'd', 'e'] as const;
export type ThemeId = typeof THEME_IDS[number];
export type ModeId = 'light' | 'dark' | 'system';
export type Scheme = 'light' | 'dark';
export type ThemeChoice = {theme: ThemeId; mode: ModeId};
/** Order in the menu. bg/ink per scheme draw the small preview; they repeat --bg and --ink (checked by ws-09-theme.test.mjs). */
export const THEMES: {id: ThemeId; name: string; serif: boolean; light: [bg: string, ink: string]; dark: [bg: string, ink: string]}[] = [
  {id: 'a', name: 'Etched', serif: true, light: ['#1F3FA8', '#F3EBD9'], dark: ['#0F1D55', '#F3EBD9']},
  {id: 'b', name: 'Original', serif: true, light: ['#F4EEE1', '#1A2452'], dark: ['#11152A', '#EEE8DA']},
  {id: 'c', name: 'Plain', serif: false, light: ['#F0F0EE', '#17181C'], dark: ['#101114', '#F1F1EF']},
  {id: 'd', name: 'Ledger', serif: true, light: ['#E6EEE0', '#12291D'], dark: ['#0B1510', '#E8F1E6']},
  {id: 'e', name: 'New look', serif: false, light: ['#FFFFFF', '#14211D'], dark: ['#0E1513', '#EAF2EF']},
];
export const isNewLook = (theme: ThemeId) => theme === 'e';
/** Nobody chose yet: the new look, light or dark as the device is. */
export const DEFAULT_CHOICE: ThemeChoice = {theme: 'e', mode: 'system'};
/** The old look as it starts, for whoever goes back to it. */
export const OLD_LOOK: ThemeChoice = {theme: 'a', mode: 'dark'};
export const normalizeTheme = (value: unknown): ThemeId => (THEME_IDS.includes(value as ThemeId) ? value as ThemeId : DEFAULT_CHOICE.theme);
export const normalizeMode = (value: unknown): ModeId => (value === 'light' || value === 'dark' ? value : DEFAULT_CHOICE.mode);
export const resolveScheme = (mode: ModeId, prefersDark: boolean): Scheme => (mode === 'system' ? (prefersDark ? 'dark' : 'light') : mode);
/** Pages a client sees: they render in the sender's look, never a choice stored in this browser. */
export const isClientPath = (path: string) => /^\/(review|pay|cosign)\//.test(path);
/** Parses a stored or posted preference; anything unknown becomes the default. */
export function parseChoice(raw: unknown): ThemeChoice {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const theme = normalizeTheme(r.theme);
  const mode = r.mode === 'light' || r.mode === 'dark' || r.mode === 'system' ? r.mode : (isNewLook(theme) ? DEFAULT_CHOICE.mode : OLD_LOOK.mode);
  return {theme, mode};
}
/** Strict check for PUT /api/theme: null when the body is not a valid choice. */
export function validChoice(raw: unknown): ThemeChoice | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return THEME_IDS.includes(r.theme as ThemeId) && (r.mode === 'light' || r.mode === 'dark' || r.mode === 'system') ? {theme: r.theme as ThemeId, mode: r.mode} : null;
}

const DARK_QUERY = '(prefers-color-scheme: dark)';
// Applies the saved theme before first paint (inline in app/layout.tsx), so there is no flash and no shift.
export const themeScript = `try{var d=document.documentElement,s=localStorage,c=/^\\/(review|pay|cosign)\\//.test(location.pathname),t=s.getItem('${THEME_KEY}'),m=s.getItem('${MODE_KEY}');t=c||!/^[abcde]$/.test(t)?'e':t;m=!c&&(m==='light'||m==='dark'||m==='system')?m:(t==='e'?'system':'dark');d.dataset.theme=t;d.dataset.mode=m;d.dataset.scheme=m==='system'?(matchMedia('${DARK_QUERY}').matches?'dark':'light'):m}catch(e){}`;

const prefersDark = () => typeof matchMedia === 'function' && matchMedia(DARK_QUERY).matches;
const onClientPage = () => typeof location !== 'undefined' && isClientPath(location.pathname);
/** What a client's page shows: the sender's look, never the one stored in this browser. */
const clientChoice = (): ThemeChoice => document.documentElement.dataset.senderLook === 'a' ? OLD_LOOK : DEFAULT_CHOICE;
/** Inline at the top of a client's page when its sender keeps the old look, so it is right before anything is painted. */
export const SENDER_LOOK_SCRIPT = `try{var d=document.documentElement;d.dataset.senderLook='a';d.dataset.theme='${OLD_LOOK.theme}';d.dataset.mode='${OLD_LOOK.mode}';d.dataset.scheme='${OLD_LOOK.mode}'}catch(e){}`;

// Each look keeps its own light or dark, so going back finds the old one as it was.
const OTHER_LOOK = 'termslock:other-look';
/** The choice behind "Try the new look" and "Back to the old look": what was used there last, else each look as it starts. */
export function otherLook(now: ThemeChoice): ThemeChoice {
  let kept: ThemeChoice | null = null;
  try { kept = validChoice(JSON.parse(localStorage.getItem(OTHER_LOOK) ?? 'null')); } catch { /* storage unavailable */ }
  return kept && isNewLook(kept.theme) !== isNewLook(now.theme) ? kept : isNewLook(now.theme) ? OLD_LOOK : DEFAULT_CHOICE;
}
/** Remembers the look being left. */
export function keepOther(left: ThemeChoice, chosen: ThemeChoice) {
  if (isNewLook(left.theme) === isNewLook(chosen.theme)) return;
  try { localStorage.setItem(OTHER_LOOK, JSON.stringify({theme: left.theme, mode: left.mode})); } catch { /* storage unavailable */ }
}

/** Writes the choice to <html> (and this browser unless `store` is false). Client pages keep their sender's look. */
export function applyTheme(choice: ThemeChoice, {store = true}: {store?: boolean} = {}) {
  if (typeof document === 'undefined') return;
  const d = document.documentElement;
  const {theme, mode} = onClientPage() ? clientChoice() : choice;
  d.dataset.theme = theme;
  d.dataset.mode = mode;
  d.dataset.scheme = resolveScheme(mode, prefersDark());
  if (store) try { localStorage.setItem(THEME_KEY, choice.theme); localStorage.setItem(MODE_KEY, choice.mode); } catch { /* storage unavailable: the choice lasts for this page */ }
  syncThemeColor();
}

/** UX-C57: the browser chrome colour (<meta name=theme-color>) follows the page background of the applied theme. */
export function syncThemeColor() {
  if (typeof document === 'undefined') return;
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  if (!bg) return;
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => { m.setAttribute('content', bg); m.removeAttribute('media'); });
}

function readChoice(): ThemeChoice & {scheme: Scheme} {
  const d = document.documentElement.dataset;
  return {theme: normalizeTheme(d.theme), mode: normalizeMode(d.mode), scheme: d.scheme === 'light' ? 'light' : 'dark'};
}
export function subscribeTheme(callback: () => void) {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme', 'data-mode', 'data-scheme']});
  const media = typeof matchMedia === 'function' ? matchMedia(DARK_QUERY) : null;
  const onMedia = () => { const c = readChoice(); if (c.mode === 'system') { document.documentElement.dataset.scheme = resolveScheme('system', prefersDark()); syncThemeColor(); } };
  const onStorage = (e: StorageEvent) => { if (e.key === THEME_KEY || e.key === MODE_KEY) applyTheme(parseChoice({theme: localStorage.getItem(THEME_KEY), mode: localStorage.getItem(MODE_KEY)}), {store: false}); };
  media?.addEventListener('change', onMedia);
  window.addEventListener('storage', onStorage);
  return () => { observer.disconnect(); media?.removeEventListener('change', onMedia); window.removeEventListener('storage', onStorage); };
}
/** Snapshot string 'theme|mode|scheme' for useSyncExternalStore (see app/components/slots/theme-switcher.tsx). */
export const themeSnapshot = () => { const c = readChoice(); return `${c.theme}|${c.mode}|${c.scheme}`; };
export const serverThemeSnapshot = () => 'a|dark|dark';
export function fromSnapshot(key: string): ThemeChoice & {scheme: Scheme} {
  const [theme, mode, scheme] = key.split('|');
  return {theme: normalizeTheme(theme), mode: normalizeMode(mode), scheme: scheme === 'light' ? 'light' : 'dark'};
}

// ---- Contrast (WCAG 2.x), used by tests/property/ws-09-theme.test.mjs over the tokens in globals.css ----
type RGBA = [number, number, number, number];
export function parseColor(value: string): RGBA | null {
  const v = value.trim();
  const hex = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) { const h = hex[1].length === 3 ? [...hex[1]].map(c => c + c).join('') : hex[1]; return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).concat(1) as RGBA; }
  const rgb = v.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i);
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), rgb[4] == null ? 1 : Number(rgb[4])] : null;
}
/** Composites a (possibly translucent) colour over an opaque one. */
export const over = (top: RGBA, under: RGBA): RGBA => [0, 1, 2].map(i => top[i] * top[3] + under[i] * (1 - top[3])).concat(1) as RGBA;
const channel = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
export const luminance = ([r, g, b]: RGBA) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
export function contrastRatio(fg: RGBA, bg: RGBA): number {
  const [a, b] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

const hex = (c: RGBA) => '#' + c.slice(0, 3).map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
/**
 * A version of `color` that reads on `background` at `min`:1 (4.5 for text, 3 for a rule), keeping its hue: the
 * colour itself when it already passes, otherwise mixed toward black on a light background or toward white on a
 * dark one, in small steps until it passes (UX-C05: owner brand colours on the client page, which follows the
 * visitor's light or dark scheme). Null when either value is not a colour.
 */
export function readableOn(color: string | null | undefined, background: string | null | undefined, min = 4.5): string | null {
  const fg = color ? parseColor(color) : null, bg = background ? parseColor(background) : null;
  if (!fg || !bg) return null;
  const solid = over(fg, bg), back = over(bg, [255, 255, 255, 1]);
  if (contrastRatio(parseColor(hex(solid))!, back) >= min) return hex(solid);
  const toward: RGBA = luminance(back) > 0.18 ? [0, 0, 0, 1] : [255, 255, 255, 1];
  for (let t = 0.05; t <= 1.0001; t += 0.05) {
    const c = hex([0, 1, 2].map(i => solid[i] * (1 - t) + toward[i] * t).concat(1) as RGBA);
    if (contrastRatio(parseColor(c)!, back) >= min) return c;
  }
  return hex(toward);
}

// Set when /api/me reports a signed-in session, so returning owners get the compact workspace
// heading before first paint instead of the signed-out hero (avoids a layout shift).
export const SESSION_HINT_KEY = 'scopeflow:signed-in';
export function rememberSession(signedIn: boolean) {
  if (typeof document === 'undefined') return;
  if (signedIn) document.documentElement.dataset.auth = 'in'; else delete document.documentElement.dataset.auth;
  try { if (signedIn) localStorage.setItem(SESSION_HINT_KEY, '1'); else localStorage.removeItem(SESSION_HINT_KEY); } catch { /* storage unavailable */ }
}

/**
 * N5: the business-name colour on the client page. The owner's chosen text colour wins over the accent; either is
 * shaded until it reaches 4.5:1 on `background`. Null (so the page's own --ink applies) when nothing parses.
 */
export function brandNameInk(textColor: string | null | undefined, accent: string | null | undefined, background: string | null | undefined): string | null {
  return readableOn(textColor || accent, background, 4.5);
}

/**
 * UX-C05/C40: what client pages do with an owner's colour that is hard to read as text. UX-14: judged against the pages
 * a client really gets: Etched dark, or the new look in the visitor's own light or dark when the owner uses it.
 */
export function shadeNote(color: string, newLook: boolean): string {
  const c = /^#[0-9a-f]{6}$/i.test(color) ? parseColor(color) : null;
  if (!c) return '';
  const look = THEMES.find(t => t.id === (newLook ? 'e' : OLD_LOOK.theme))!;
  const fails = (bg: string) => contrastRatio(c, parseColor(bg)!) < 4.5;
  const dark = fails(look.dark[0]), light = newLook && fails(look.light[0]);
  if (!newLook) return dark ? 'This colour is dark for text, so on client pages your business name uses a lighter shade of it.' : '';
  if (light && dark) return 'This colour is hard to read as text, so client pages show your business name in a darker shade on light pages and a lighter shade on dark pages.';
  if (light) return 'This colour is light for text, so on light client pages your business name uses a darker shade of it.';
  if (dark) return 'On dark client pages (visitors who use dark mode) your business name uses a lighter shade of this colour.';
  return '';
}
