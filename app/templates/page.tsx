'use client';
import {usePages} from '@/app/use-work';
import Link from 'next/link';
import {useCallback, useEffect, useState} from 'react';
import {toast} from '../toast';
import {Copy, GitCompare, History, Link2, Tag} from 'lucide-react';
import {Header, api, post} from '../ui';
import {formatMoney} from '@/lib/scope';
import {builtinTemplates, filterTemplates, revisionDiff, type RevisionView, type TemplateView} from '@/lib/template-store';
import {MODES, type Mode} from '@/lib/mode-core'; // integration: client page uses WS-08's pure module (lib/mode.ts reads the database)
import {useAuth} from '@/lib/auth/client';
import GuidedBuilder from '../components/guided-builder';

const MODE_LABEL: Record<Mode, string> = {freelancer: 'Freelancer', agency: 'Agency', consumer: 'Home & events', enterprise: 'Enterprise'};

/**
 * SF-18 (WS-09): Templates as a top-level section. Your templates (search, tag filter, tags, revision history
 * with diff and restore, share links with revoke, Use template), the built-in starters and vertical packs
 * (SF-22) ordered by mode, and importing a template someone shared by link.
 */
export default function Templates() { const {lang, w, rich, say, at} = usePages();
  const {user: fbUser, loading: authLoading} = useAuth();
  const [list, setList] = useState<TemplateView[] | null>(null), [builtins, setBuiltins] = useState<TemplateView[]>(() => builtinTemplates()), [signedIn, setSignedIn] = useState<boolean | null>(null), [error, setError] = useState(''), [filter, setFilter] = useState(''), [query, setQuery] = useState(''), [mode, setMode] = useState<Mode>('freelancer');
  const [history, setHistory] = useState<{id: string; revisions: RevisionView[]; current: RevisionView; compare: number | null} | null>(null), [importLink, setImportLink] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(() => api('/api/templates').then(d => { const all = d.templates as TemplateView[]; setSignedIn(!!d.signed_in); setBuiltins(all.filter(t => t.builtin)); setList(all.filter(t => !t.builtin)); }, e => setError(e.message)), []);
  const fbUid = fbUser?.uid ?? '';
  useEffect(() => { if (authLoading) return; void load(); }, [authLoading, fbUid, load]);
  const replace = (t: TemplateView) => setList(l => l && l.map(x => x.id === t.id ? t : x));
  async function run(fn: () => Promise<void>) { setBusy(true); setError(''); try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }
  const saveTags = (t: TemplateView, text: string) => run(async () => { const tags = text.split(',').map(x => x.trim()).filter(Boolean); const r = await api(`/api/templates/${t.id}`, {...post({tags}), method: 'PUT'}); replace(r.template); toast.success(w('Tags saved.')); });
  const share = (t: TemplateView, on: boolean, rotate = false) => run(async () => { const r = await api(`/api/templates/${t.id}/share`, post({share: on, ...(rotate ? {rotate} : {})})); replace(r.template); toast.success(on ? (rotate ? w('New share link made; the old one stopped working.') : w('Share link ready.')) : w('Sharing turned off.')); });
  const showHistory = (t: TemplateView) => run(async () => { const r = await api(`/api/templates/${t.id}/revisions`); setHistory({id: t.id, revisions: r.revisions, current: r.current, compare: null}); });
  const restore = (id: string, revision: number) => run(async () => { const r = await api(`/api/templates/${id}/revisions`, post({revision})); replace(r.template); setHistory(null); toast.success(w('Revision {revision} restored as revision {revision2}.', {revision, revision2: r.template.revision})); });
  const importShared = () => run(async () => { const token = importLink.trim().match(/([a-f0-9]{32})\/?$/)?.[1]; if (!token) throw new Error(w('Paste a ContractLock template share link.')); const r = await api(`/api/templates/shared/${token}`, post({})); setList(l => [r.template, ...(l ?? [])]); setImportLink(''); toast.success(w('Added “{name}” to your templates.', {name: r.template.name})); });
  const tags = [...new Set((list ?? []).flatMap(t => t.tags))].sort();
  const shown = filterTemplates(list ?? [], query, filter);
  const starters = filterTemplates(builtins, query).sort((a, b) => Number(!!b.modes?.includes(mode)) - Number(!!a.modes?.includes(mode)));
  const packs = starters.filter(t => t.pack), general = starters.filter(t => !t.pack);
  const templateLink = (t: TemplateView) => <Link className="secondary" href={`/?template=${encodeURIComponent(t.id)}`} aria-label={w('Use template {name}', {name: say(t.name)})}>{w('Use template')}</Link>;
  const starterCard = (t: TemplateView) => {
    const suggested = !!t.modes?.includes(mode);
    return <li key={t.id} className={suggested ? 'is-suggested' : undefined}>
      <div><strong>{say(t.name)}</strong> <span className="quiet"><span className="sep">· </span>{[t.pack ? say(t.pack) : w('Starter'), w('{n} deliverables', {n: t.content.items?.length ?? 0}), t.content.engagement === 'retainer' && w('monthly retainer'), !!t.content.milestones?.length && w('{n} payment stages', {n: t.content.milestones.length}), suggested && w('suggested for {who}', {who: say(MODE_LABEL[mode])})].filter(Boolean).join(' · ')}</span></div>
      {lang === 'en' && t.tags.length > 0 && <p className="fine">{t.tags.join(' · ')}</p>}
      {t.rate_card?.length ? <p className="fine">{w('Rate card: {t}', {t: t.rate_card.map(r => w('{what} (per {unit})', {what: r.title, unit: r.unit})).join(', ')})}</p> : null}
      <div className="actions">{templateLink(t)}</div>
    </li>;
  };
  return <><Header /><main id="content" tabIndex={-1} className="shell">
    <header className="page-top"><h1>{w('Templates')}</h1><p className="lead">{rich('Start from a draft someone in your line of work would send, then change it. Planning something with several vendors? {link}.', {link: <Link className="help-link" href="/events">{w('Plan it as an event')}</Link>})}</p></header>
    <GuidedBuilder />
    {error && <p className="error" role="alert">{say(error)}</p>}
    <label className="section-gap">{w('Search templates')}<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={w('Name, tag or trade (e.g. wedding, interiors, retainer, website)')} /></label>
    {signedIn === false && <p className="muted-box">{rich('Sign in to keep your own templates. {link}', {link: <Link className="help-link" href="/auth/sign-in?return_to=%2Ftemplates">{w('Sign in')}</Link>})}</p>}
    {signedIn && <section className="editor" aria-labelledby="your-templates">
      <h2 id="your-templates">{w('Your templates')}</h2>
      <p className="quiet">{w('Save a draft as a template from the workspace. Here you can tag templates, see, compare and restore earlier revisions, and share a template with another ContractLock user by link. A share link shows the template, never who made it or your clients.')}</p>
      {tags.length > 0 && <div className="actions section-gap" role="group" aria-label={w('Filter by tag')}><button className={filter ? 'secondary' : 'primary'} onClick={() => setFilter('')} aria-pressed={!filter}>{w('All')}</button>{tags.map(t => <button key={t} className={filter === t ? 'primary' : 'secondary'} aria-pressed={filter === t} onClick={() => setFilter(t)}><Tag size={13} aria-hidden="true" />{t}</button>)}</div>}
      {list && !list.length && <p className="fine section-gap">{rich('You have no templates yet. In the workspace, use {b} on a draft.', {b: <strong>{w('Save as template')}</strong>})}</p>}
      {list && list.length > 0 && !shown.length && <p className="fine section-gap">{w('No templates match.')}</p>}
      <ul className="receipt-list template-admin">{shown.map(t => <li key={t.id} aria-label={t.name}>
        <div><strong>{t.name}</strong> <span className="quiet">· {[w('revision {n}', {n: t.revision}), t.content.fee && formatMoney(t.content.fee, t.content.currency), t.origin && say(t.origin)].filter(Boolean).join(' · ')}</span></div>
        <form className="tag-row" onSubmit={e => { e.preventDefault(); void saveTags(t, String(new FormData(e.currentTarget).get('tags') ?? '')); }}><label>{w('Tags')}{' '}<span className="quiet">{w('· comma separated')}</span><input name="tags" defaultValue={t.tags.join(', ')} maxLength={220} placeholder={w('branding, retainer')} /></label><button className="secondary" disabled={busy}>{w('Save tags')}</button></form>
        {t.share_path ? <p className="fine"><Link2 size={13} aria-hidden="true" />{' '}{w('Shared:')} <span className="mono">{typeof location !== 'undefined' ? location.origin : ''}{t.share_path}</span> <button className="help-link" onClick={() => { navigator.clipboard.writeText(location.origin + t.share_path).then(() => toast.success(w('Share link copied.')), () => toast.error(w('Copy failed. Select the link and copy it.'))); }}><Copy size={13} aria-hidden="true" />{w('Copy')}</button> · <button className="help-link" disabled={busy} onClick={() => void share(t, true, true)}>{w('New link')}</button> ·{' '}<button className="help-link" disabled={busy} onClick={() => void share(t, false)}>{w('Stop sharing')}</button></p> : null}
        <div className="actions">{templateLink(t)}{!t.share_path && <button className="secondary" disabled={busy} onClick={() => void share(t, true)}><Link2 size={14} aria-hidden="true" />{w('Share by link')}</button>}<button className="secondary" disabled={busy} onClick={() => void showHistory(t)}><History size={14} aria-hidden="true" />{w('History')}</button></div>
        {history?.id === t.id && <div className="muted-box" role="region" aria-label={w('Revisions of {name}', {name: t.name})}>
          <ul>
            <li>{w('Revision {n} · “{name}” · current · saved {when}', {n: history.current.revision, name: history.current.name, when: at(history.current.saved)})}</li>
            {history.revisions.map(r => <li key={r.revision}>{w('Revision {n} · “{name}” · saved {when}', {n: r.revision, name: r.name, when: at(r.saved)})} <button className="help-link" disabled={busy} onClick={() => setHistory(h => h && {...h, compare: h.compare === r.revision ? null : r.revision})} aria-expanded={history.compare === r.revision}><GitCompare size={13} aria-hidden="true" />{w('Compare with current')}</button> · <button className="help-link" disabled={busy} onClick={() => void restore(t.id, r.revision)}>{w('Restore revision {revision}', {revision: r.revision})}</button>{history.compare === r.revision && (() => { const lines = revisionDiff(r, history.current); return <div role="region" aria-label={w('Changes from revision {revision} to {revision2}', {revision: r.revision, revision2: history.current.revision})}>{lines.length ? <ul className="observations">{lines.map((l, i) => <li key={i}>{say(l)}</li>)}</ul> : <p className="fine">{w('No differences.')}</p>}</div>; })()}</li>)}
          </ul>
          {!history.revisions.length && <p className="fine">{w('No earlier revisions yet. Each time you update the template from a draft, the previous version is kept here (up to 20).')}</p>}
          <button className="help-link" onClick={() => setHistory(null)}>{w('Close')}</button></div>}
      </li>)}</ul>
      <div className="section-gap"><h2>{w('Add a shared template')}</h2><form className="tag-row" onSubmit={e => { e.preventDefault(); void importShared(); }}><label>{w('Share link')}<input value={importLink} onChange={e => setImportLink(e.target.value)} placeholder="https://…/templates/shared/…" /></label><button className="primary" style={{marginBottom: 'var(--s4)'}} disabled={busy || !importLink.trim()}>{w('Add to my templates')}</button></form></div>
    </section>}
    <section className="section-gap" aria-labelledby="starter-templates">
      <h2 id="starter-templates">{w('Ready-made drafts')}</h2>
      <div className="actions starter-modes" role="group" aria-label={w('Suggested for')}>{MODES.map(m => <button key={m} type="button" className={mode === m ? 'primary' : 'secondary'} aria-pressed={mode === m} onClick={() => setMode(m)}>{say(MODE_LABEL[m])}</button>)}</div>
      {!starters.length && <div className="muted-box"><p className="flush">{w('No built-in templates match “{query}”.', {query: query.trim()})}</p><div className="actions gap-top"><button type="button" className="secondary" onClick={() => setQuery('')}>{w('Clear search')}</button></div></div>}
      {packs.length > 0 && <><h3 className="section-gap">{w('With payment stages and a rate card')}</h3><ul className="receipt-list template-admin starter-grid">{packs.map(starterCard)}</ul></>}
      {general.length > 0 && <><h3 className="section-gap">{w('Simple')}</h3><ul className="receipt-list template-admin starter-grid">{general.map(starterCard)}</ul></>}
    </section>
  </main></>;
}
