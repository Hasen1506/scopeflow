import {FileText} from 'lucide-react';
import type {KeptView} from '@/lib/side-record';
import s from './side.module.css';

/** Pictures as pictures, papers as names. The client's page uses it too, with its own address and words. */
export function Files({item, base, open, gone}: {item: KeptView; base: string; open: string; gone: string}) {
  if (!item.files.length) return null;
  return <ul className={s.files}>{item.files.map(f => {
    const away = item.removed.includes(f.id);
    if (away) return <li key={f.id} className={s.paper}><FileText size={16} aria-hidden="true" /><span>{f.name} · {gone}</span></li>;
    // eslint-disable-next-line @next/next/no-img-element -- a private file behind the session or the link; the image optimiser must not fetch or cache it
    return <li key={f.id} className={f.mime === 'application/pdf' ? s.paper : undefined}><a href={base + f.id} target="_blank" rel="noreferrer" aria-label={open.replace('{name}', f.name)}>{f.mime === 'application/pdf' ? <><FileText size={16} aria-hidden="true" /><span>{f.name}</span></> : <img src={base + f.id} alt={f.name} loading="lazy" decoding="async" />}</a></li>;
  })}</ul>;
}

/** The same thing photographed twice stands side by side: how it was, and how it is now. */
export function Pair({item, earlier, words, ...x}: {item: KeptView; earlier: KeptView | null; words: [before: string, after: string]; base: string; open: string; gone: string}) {
  if (!earlier || !item.files.length) return <Files item={item} {...x} />;
  return <div className={s.pair}>{[earlier, item].map((i, n) => <figure key={i.seq}><figcaption>{words[n]}</figcaption><Files item={i} {...x} /></figure>)}</div>;
}
