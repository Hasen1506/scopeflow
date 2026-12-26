'use client';
// Slot: ThemeSwitcher. Owner: WS-09 (implements it). Mounted by: WS-09 (the header in app/ui.tsx).
// The Look menu (four looks; light, dark or the device's setting), and the ThemeProvider that keeps the choice in step
// with the signed-in account. State and DOM helpers live in lib/theme.ts.
import {useEffect, useSyncExternalStore, type CSSProperties, type ReactNode} from 'react';
import {DropdownMenu as DropdownMenuPrimitive} from 'radix-ui';
import {Check, ChevronDown} from 'lucide-react';
import {DropdownMenu, DropdownMenuContent, DropdownMenuTrigger} from '@/components/ui/dropdown-menu';
import {useAppLang} from '../app-lang-provider';
import {THEMES, applyTheme, fromSnapshot, isClientPath, normalizeMode, normalizeTheme, parseChoice, serverThemeSnapshot, subscribeTheme, syncThemeColor, themeSnapshot, type ThemeChoice} from '@/lib/theme';

export function useTheme() {
  return fromSnapshot(useSyncExternalStore(subscribeTheme, themeSnapshot, serverThemeSnapshot));
}

const signedIn = () => document.documentElement.dataset.auth === 'in';

/** Saves the choice with the account when signed in (best effort: the browser copy already holds it). */
export async function saveChoice(choice: ThemeChoice) {
  applyTheme(choice);
  if (!signedIn()) return;
  try { await fetch('/api/theme', {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(choice)}); } catch { /* offline: kept in this browser */ }
}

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
        const r = await fetch('/api/theme', {cache: 'no-store'});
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

/** One menu in the header: the four looks, then light, dark or whatever the device uses. It stays open so looks can be compared. */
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
          <DropdownMenuPrimitive.RadioGroup value={now.id} aria-label={N.look} onValueChange={v => { void saveChoice({theme: normalizeTheme(v), mode}); }}>
            {THEMES.map(t => (
              <DropdownMenuPrimitive.RadioItem key={t.id} value={t.id} onSelect={e => e.preventDefault()}>
                {chip(t)}<span><span className="menu-label">{t.name}</span><span className="menu-hint">{N.lookHints[t.id]}</span></span>{t.id === theme && <Check size={16} aria-hidden="true"/>}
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
