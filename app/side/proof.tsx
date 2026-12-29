'use client';
import {Check} from 'lucide-react';
import {useAppLang} from '../components/app-lang-provider';
import {fill} from '@/lib/i18n/side-strings';
import {PAYER_STRINGS} from '@/lib/i18n/payer-strings';
import {formatDay, localDay} from '@/lib/time';
import type {SideView} from '@/lib/side-record-server';
import s from './side.module.css';

/** How far what you kept would carry you today: you kept it, they got it, they said it is right. Never more than is true. */
export function Proof({view}: {view: Pick<SideView, 'items' | 'last_opened'>}) {
  const {lang} = useAppLang(), p = PAYER_STRINGS[lang], day = (iso: string) => formatDay(localDay(iso), lang);
  const mine = view.items.filter(i => i.by === 'owner');
  if (!mine.length) return null;
  const shown = mine.filter(i => i.shown), unseen = shown.filter(i => i.strength === 'kept').length, right = shown.filter(i => i.strength === 'agreed').length, wrong = shown.filter(i => i.strength === 'disputed').length;
  const first = mine.reduce((a, i) => i.created < a ? i.created : a, mine[0].created), got = view.last_opened && shown.length > unseen;
  const steps: [title: string, text: string, on: boolean][] = [
    [p.keptIt, fill(mine.length === 1 ? p.kept1 : p.keptN, {n: mine.length, date: day(first)}), true],
    [p.gotIt, !shown.length ? p.allPrivate : !got ? p.gotNot : fill(unseen ? p.gotSome : p.gotOn, {date: day(view.last_opened!), n: unseen}), !!got && !unseen],
    [p.saidIt, [right ? right === mine.length ? fill(p.saidAll, {n: right}) : fill(p.saidSome, {n: right, total: mine.length}) : wrong ? '' : p.saidNone, wrong ? fill(p.saidWrong, {n: wrong}) : ''].filter(Boolean).join(' '), right === mine.length],
  ];
  return (
    <section className={s.proof} aria-label={p.showToday} data-testid="proof">
      <strong>{p.showToday}</strong>
      <ol>{steps.map(([title, text, on]) => <li key={title} data-on={on}><strong>{on && <Check size={16} aria-hidden="true" />}{title}</strong><span>{text}</span></li>)}</ol>
      {shown.length > right + wrong && <p className="fine flush">{p.silence}</p>}
    </section>
  );
}
