'use client';
// Slot: ThemeSwitcher. Owner: WS-09 (implements it). Mounted by: WS-09 (the header in app/ui.tsx).
// The Look menu (the looks; light, dark or the device's setting), and the ThemeProvider that keeps the choice in step
// with the signed-in account. State and DOM helpers live in lib/theme.ts.
import {useEffect, useSyncExternalStore, type CSSProperties, type ReactNode} from 'react';
import {DropdownMenu as DropdownMenuPrimitive} from 'radix-ui';
import {Check, ChevronDown} from 'lucide-react';
import {DropdownMenu, DropdownMenuContent, DropdownMenuTrigger} from '@/components/ui/dropdown-menu';
import {useAppLang} from '../app-lang-provider';
import {THEMES, applyTheme, fromSnapshot, isClientPath, isNewLook, keepOther, normalizeMode, normalizeTheme, otherLook, parseChoice, serverThemeSnapshot, subscribeTheme, syncThemeColor, themeSnapshot, type ThemeChoice} from '@/lib/theme';
import {dropEarly, takeEarly} from '@/lib/early';

export function useTheme() {
  return fromSnapshot(useSyncExternalStore(subscribeTheme, themeSnapshot, serverThemeSnapshot));
}

const signedIn = () => document.documentElement.dataset.auth === 'in';

/** Saves the choice with the account when signed in (best effort: the browser copy already holds it). */
export async function saveChoice(choice: ThemeChoice) {
  keepOther(fromSnapshot(themeSnapshot()), choice);
  applyTheme(choice);
  if (!signedIn()) return;
  dropEarly();
  try { await fetch('/api/theme', {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(choice)}); } catch { /* offline: kept in this browser */ }
}

/** Whether the new look is on. False on the server, so its parts load only where they are used. */
export const useNewLook = () => isNewLook(useTheme().theme);
/** The same for code that runs before React does; false on the server. */
export const newLookNow = () => typeof document !== 'undefined' && isNewLook(fromSnapshot(themeSnapshot()).theme);
/** Old look ⇄ new look. Everything stays where it is: same page, same agreements, only the arrangement changes. */
export const switchLook = () => saveChoice(otherLook(fromSnapshot(themeSnapshot())));

/** Loads the account's saved theme once signed in, so it follows the owner to any browser. */
export function ThemeProvider({children}: {children?: ReactNode}) {
  // UX-C57: the theme set before paint also sets the browser chrome colour.
  useEffect(() => { syncThemeColor(); }, []);
  useEffect(() => {
    if (isClientPath(location.pathname)) return;
    let last = '';
    const sync = async () => {
      if (!signedIn() || last === 'in') { if (!signedIn()) last = ''; return; }
      last = 'in';
      try {
        const r = await takeEarly('/api/theme') ?? await fetch('/api/theme', {cache: 'no-store'});
        const data = r.ok ? await r.json() : null;
        if (data?.theme) applyTheme(parseChoice(data));
      } catch { /* keep the browser copy */ }
    };
    void sync();
    const observer = new MutationObserver(() => { void sync(); });
    observer.observe(document.documentElement, {attributes: true, attributeFilter: ['data-auth']});
    return () => observer.disconnect();
  }, []);
  return <>{children}</>;
}

export type ThemeSwitcherProps = {className?: string};

/** One menu in the header: the looks, then light, dark or whatever the device uses. It stays open so looks can be compared. */
export default function ThemeSwitcher({className = ''}: ThemeSwitcherProps) {
  const {theme, mode} = useTheme();
  const {strings} = useAppLang();
  const N = strings.nav;
  const chip = (t: typeof THEMES[number]) => <span aria-hidden="true" className={'look-chip' + (t.serif ? ' is-serif' : '')} style={{'--sw-bg': t.light[0], '--sw-ink': t.light[1]} as CSSProperties}>Aa</span>;
  const now = THEMES.find(t => t.id === theme) ?? THEMES[0];
  const modes = {light: N.light, dark: N.dark, system: N.system};
  return (
    <div className={`theme-switch ${className}`.trim()}>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger className="nav-menu">{N.look}<ChevronDown size={14} aria-hidden="true"/></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="account-menu look-menu">
          <DropdownMenuPrimitive.RadioGroup value={now.id} aria-label={N.look} onValueChange={v => { const next = normalizeTheme(v); void (isNewLook(next) && !isNewLook(theme) ? switchLook() : saveChoice({theme: next, mode})); }}>
            {THEMES.map(t => (
              <DropdownMenuPrimitive.RadioItem key={t.id} value={t.id} onSelect={e => e.preventDefault()}>
                {chip(t)}<span><span className="menu-label">{N.lookNames[t.id]}</span><span className="menu-hint">{N.lookHints[t.id]}</span></span>{t.id === theme && <Check size={16} aria-hidden="true"/>}
              </DropdownMenuPrimitive.RadioItem>
            ))}
          </DropdownMenuPrimitive.RadioGroup>
          <DropdownMenuPrimitive.RadioGroup className="look-modes" value={mode} aria-label={`${N.light} / ${N.dark}`} onValueChange={v => { void saveChoice({theme, mode: normalizeMode(v)}); }}>
            {(['light', 'dark', 'system'] as const).map(m => <DropdownMenuPrimitive.RadioItem key={m} value={m} onSelect={e => e.preventDefault()}>{modes[m]}</DropdownMenuPrimitive.RadioItem>)}
          </DropdownMenuPrimitive.RadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
