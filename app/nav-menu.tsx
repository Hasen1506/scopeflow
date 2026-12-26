'use client';
import {ChevronDown} from 'lucide-react';
import Link from 'next/link';
import type {ReactNode} from 'react';
import {DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger} from '@/components/ui/dropdown-menu';

/** One menu of links in the site header. `at` marks the page a link stands for, for the current-page mark. */
export function NavMenu({name, links, path, children}: {name: string; links: {href: string; title: string; hint: string}[]; path: string | null; children?: ReactNode}) {
  const here = (href: string) => path === href || !!path?.startsWith(href + '/');
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger className={'nav-menu' + (links.some(l => here(l.href)) ? ' is-current' : '')}>{name}<ChevronDown size={14} aria-hidden="true" /></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="account-menu">
        {children}
        {links.map(l => <DropdownMenuItem key={l.href} asChild><Link href={l.href} aria-current={here(l.href) ? 'page' : undefined}><span className="menu-label">{l.title}</span><span className="menu-hint">{l.hint}</span></Link></DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
