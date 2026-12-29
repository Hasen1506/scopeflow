import type {ReactNode} from 'react';
import s from './look.module.css';

/** Whose yes is there: yours, theirs, both (the overlap), or nobody's yet. Always said in words as well. */
export type YesState = 'both' | 'you' | 'them' | 'none';

/** Two slips of paper. Left is yours, right is theirs; where they overlap is what both agreed. A yes that is missing is an outline. */
export function TwoSlips({state = 'both', label = '', big = false}: {state?: YesState; label?: string; big?: boolean}) {
  return (
    <svg className={s.slipsMark + (big ? ' ' + s.big : '')} viewBox="0 0 40 26" {...(label ? {role: 'img', 'aria-label': label} : {'aria-hidden': true})}>
      {state === 'both' ? <><rect className={s.fYou} x="1" y="1" width="24" height="18" /><rect className={s.fThem} x="15" y="7" width="24" height="18" /><rect className={s.fBoth} x="15" y="7" width="10" height="12" /></>
        : <>
          {state === 'you' ? <rect className={s.fYou} x="1" y="4" width="17" height="18" /> : <rect className={s.fNone} x="2" y="5" width="15" height="16" />}
          {state === 'them' ? <rect className={s.fThem} x="22" y="4" width="17" height="18" /> : <rect className={s.fNone} x="23" y="5" width="15" height="16" />}
        </>}
    </svg>
  );
}

/** Yours and theirs side by side, overlapping in the middle. `both` is what stands in the overlap. */
export function Sheets({you, them, both = null, head = false}: {you: ReactNode; them: ReactNode; both?: ReactNode; head?: boolean}) {
  return (
    <div className={s.sheets + (head ? ' ' + s.head : '') + (both ? ' ' + s.agreed : '')}>
      <div className={s.you}>{you}</div>
      <div className={s.both} {...(both ? {} : {'aria-hidden': true})}>{both}</div>
      <div className={s.them}>{them}</div>
    </div>
  );
}

export type Part = {kind: 'in' | 'said' | 'late' | 'due'; amount: number};
/** How much of the agreed money is in, said to be paid, late, and still to come. The figures beside it say the same. */
export function MoneyBar({parts, tall = false}: {parts: Part[]; tall?: boolean}) {
  const shown = parts.filter(p => p.amount > 0);
  return <div className={s.bar + (tall ? ' ' + s.tall : '')} aria-hidden="true">{shown.map(p => <span key={p.kind} className={s[p.kind]} style={{flexGrow: p.amount}} />)}</div>;
}
/** The parts of one agreement's money. Never more than the agreed total. */
export function moneyParts(o: {agreed_total: number | null; paid: number; balance: number | null; currency?: string; claims?: {amount: number; currency?: string} | null; late?: {amount: number}}): Part[] {
  const open = Math.max(0, o.balance ?? 0), said = Math.min(open, o.claims && (!o.claims.currency || o.claims.currency === o.currency) ? o.claims.amount : 0), late = Math.min(open - said, o.late?.amount ?? 0);
  return [{kind: 'in', amount: Math.min(o.paid, o.agreed_total ?? 0)}, {kind: 'said', amount: said}, {kind: 'late', amount: late}, {kind: 'due', amount: open - said - late}];
}
