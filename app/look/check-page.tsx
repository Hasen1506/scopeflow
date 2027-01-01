'use client';
import {Fragment, useMemo, useState} from 'react';
import {useRouter} from 'next/navigation';
import {toast} from '../toast';
import {Header} from '../ui';
import {usePages} from '../use-work';
import {usePlace} from '../use-place';
import {firstWork, guessScenario, marked, mostlyOtherScript, numbered, placeRules, trapsOf} from '@/lib/check-text';
import {analyzeAgreementText, jurisdictionById, JURISDICTIONS, SCENARIOS, scenarioById, type JurisdictionId, type ScenarioId} from '@/lib/legal-shield';
import {CHECK_FORM_KEY, handToEditor} from '@/lib/deal-draft';
import {draftFromChat} from '@/lib/from-chat';
import {blank} from '@/lib/scope';
import {waLink} from '@/lib/whatsapp-share';
import {usePayerWords} from './payer-words';
import s from './look.module.css';
import {localToday} from '@/lib/time';

type Kept = {clauseText: string; scenario: ScenarioId | ''; jurisdiction: JurisdictionId | ''; partyName: string; off: string[]};
const EMPTY: Kept = {clauseText: '', scenario: '', jurisdiction: '', partyName: '', off: []};
/** Coming back from the editor: what was typed is still here. */
function kept(): Kept {
  try {
    const v = JSON.parse(sessionStorage.getItem(CHECK_FORM_KEY) ?? 'null') as Record<string, unknown> | null; sessionStorage.removeItem(CHECK_FORM_KEY);
    if (!v) return EMPTY;
    const text = (k: string) => typeof v[k] === 'string' ? v[k] as string : '';
    return {clauseText: text('clauseText'), partyName: text('partyName'), scenario: SCENARIOS.find(x => x.id === v.scenario)?.id ?? '', jurisdiction: JURISDICTIONS.find(x => x.id === v.jurisdiction)?.id ?? '', off: Array.isArray(v.off) ? v.off.filter((x): x is string => typeof x === 'string') : []};
  } catch { return EMPTY; }
}

/** Before you pay: what in their words could cost you, and what to ask for. The polite message comes first, the link second. */
export default function CheckPage() {
  const {p, fill, lang} = usePayerWords(), {say} = usePages(), place = usePlace(), router = useRouter(), [from] = useState(kept);
  const [text, setText] = useState(from.clauseText), [reading, setReading] = useState(!!from.clauseText), [who, setWho] = useState(from.partyName), [off, setOff] = useState<string[]>(from.off), [own, setOwn] = useState<string | null>(null);
  const [kind, setKind] = useState<ScenarioId | ''>(from.scenario), [where, setWhere] = useState<JurisdictionId | ''>(from.jurisdiction);
  const scenario = kind || guessScenario(text), rules = where || placeRules(place.code), rule = jurisdictionById(rules);
  const traps = useMemo(() => { const report = analyzeAgreementText(text, scenario, rules); return trapsOf(report, text); }, [text, scenario, rules]);
  const words = (id: string) => { const w = p.traps[id as keyof typeof p.traps]; return {...w, ask: fill(w.ask, {days: rule.returnWindowDays})}; };
  const asks = traps.filter(t => !off.includes(t.id)).map(t => words(t.id).ask), foreign = mostlyOtherScript(text);
  const written = [who.trim() ? fill(p.hello, {who: who.trim()}) : p.helloAll, p.msgIn, numbered(asks), p.msgOut].join('\n\n'), message = own ?? written;

  const copy = async () => { try { await navigator.clipboard.writeText(message); toast.success(p.copied); } catch { toast.error(p.copyFail); } };
  /** Their words, read as a chat, with what was asked for beneath; the reader looks it over before anyone else sees it. */
  const write = () => {
    const read = draftFromChat(text, {client: who.trim(), currency: place.currency, today: localToday(), defaults: {revisions: 0}})?.scope ?? {...blank, revisions: 0, currency: place.currency as typeof blank.currency};
    const told = firstWork(text), items = read.items?.some(i => i.title.trim()) ? read.items : told ? [{id: 'i_check1', title: told, qty: 1, unit: '', price: null, acceptance: ''}] : read.items;
    const scope = {...read, items, title: read.title || p.titles[scenario], client: who.trim(), payer: 'sender' as const, /* "Refund in 60 days" is not the day you move in. */ due: scenario === 'rental' ? '' : read.due, notes: [read.notes, asks.length ? `${p.agreedAsk}:\n${numbered(asks)}` : ''].filter(Boolean).join('\n\n')};
    try { sessionStorage.setItem(CHECK_FORM_KEY, JSON.stringify({clauseText: text, scenario, jurisdiction: rules, partyName: who, off})); } catch { /* storage unavailable */ }
    if (handToEditor(scope, '/check')) router.push('/?guided=1'); else toast.error(p.noStash);
  };
  const toggle = (id: string) => { setOwn(null); setOff(o => o.includes(id) ? o.filter(x => x !== id) : [...o, id]); };

  const choose = <div className={s.pickers}>
    <label>{p.about}<select value={scenario} onChange={e => { setKind(e.target.value as ScenarioId); setOwn(null); }}>{SCENARIOS.map(x => <option key={x.id} value={x.id}>{p.kinds[x.id]}</option>)}</select></label>
    <label>{p.where}<select value={rules} onChange={e => { setWhere(e.target.value as JurisdictionId); setOwn(null); }}>{JURISDICTIONS.map(j => <option key={j.id} value={j.id}>{say(j.label)}</option>)}</select></label>
  </div>;

  return <><Header /><main className={s.page} id="content" tabIndex={-1}>
    {!reading ? <>
      <div className={s.block}><h1>{p.checkTitle}</h1><p className={s.lead}>{p.checkLead}</p></div>
      <form className={s.startGrid} onSubmit={e => { e.preventDefault(); if (text.trim()) { setReading(true); setOwn(null); window.scrollTo({top: 0}); } }}>
        <div className={s.block}>
          <label>{p.theirWords}<textarea required minLength={10} maxLength={12000} rows={9} value={text} placeholder={p.theirWordsPh} onChange={e => { setText(e.target.value); setOff([]); }} /></label>
          <p className={s.lead}>{p.stays}</p>
          <div className={s.acts}><button className="primary">{p.checkIt}</button>{!text && <button type="button" className="secondary" onClick={() => { setText(scenarioById(kind || 'rental').sampleClause); setReading(true); }}>{p.example}</button>}</div>
        </div>
        <aside className={s.aside}><h2>{p.sharePhoto}</h2><p>{p.sharePhotoBody}</p></aside>
      </form>
    </> : <>
      <div className={s.titleRow}>
        <h1 aria-live="polite">{traps.length === 1 ? p.ask1 : traps.length ? fill(p.askN, {n: traps.length}) : p.ask0}</h1>
        <div className={s.acts}><button type="button" className="secondary" onClick={() => setReading(false)}>{p.another}</button></div>
      </div>
      {foreign && <p className="muted-box" role="note">{p.onlyEnglish}</p>}
      <div className={s.checked}>
        <div className={s.theirs}>
          <figure className={s.quote}><figcaption>{p.theirWords}</figcaption><blockquote dir="auto">{marked(text, traps).map((x, i) => x.n.length ? <Fragment key={i}><mark>{x.text}</mark><sup>{x.n.join(', ')}</sup></Fragment> : <span key={i}>{x.text}</span>)}</blockquote></figure>
        </div>
        <div className={s.found}>
          {traps.length ? <ol className={s.traps}>{traps.map((t, i) => { const w = words(t.id); return <li key={t.id}>
            <span className={s.num} data-gap={!t.excerpt} aria-hidden="true">{i + 1}</span>
            <div><h2>{w.title}</h2><p>{w.why}{!t.excerpt && <> <em>{p.notThere}.</em></>}</p>
              <label className={s.askFor}><input type="checkbox" checked={!off.includes(t.id)} onChange={() => toggle(t.id)} /><span><strong>{p.askFor}</strong> {w.ask}</span></label></div>
          </li>; })}</ol> : <p>{p.ask0Body}</p>}
          {asks.length > 0 && <section className={s.send} aria-labelledby="first-h">
            <h2 id="first-h">{p.first}</h2><p>{p.firstBody}</p>
            <label>{p.theirName}<input autoComplete="off" maxLength={80} value={who} onChange={e => { setWho(e.target.value); setOwn(null); }} /></label>
            <label>{p.message}<textarea rows={8 + asks.length * 2} value={message} lang={lang} onChange={e => setOwn(e.target.value)} /></label>
            <div className={s.acts}><a className="primary" href={waLink(null, message)} target="_blank" rel="noreferrer">{p.whatsapp}</a><button type="button" className="secondary" onClick={() => void copy()}>{p.copy}</button></div>
          </section>}
          <section className={s.aside} aria-labelledby="then-h"><h2 id="then-h">{p.then}</h2><p>{p.thenBody}</p><button type="button" className="secondary" onClick={write}>{p.write}</button></section>
          <details className="disclosure"><summary>{fill(p.rules, {place: say(rule.label)})}</summary><div lang="en"><p className="fine">{p.rulesEn}</p><ul>{rule.keyRights.map(r => <li key={r.title}><strong>{r.title}</strong> <span className="quiet">{r.citation}</span><br />{r.detail}</li>)}</ul></div></details>
        </div>
        <div className={s.about}>{choose}<p className={s.lead}>{p.limits}</p></div>
      </div>
    </>}
  </main></>;
}
