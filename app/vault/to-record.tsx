'use client';
import {useEffect, useState} from 'react';
import Link from 'next/link';
import {FileCheck2} from 'lucide-react';
import type {ApiError} from '../ui';
import {loadScopes} from '../workspace/load-scopes';
import {useSide} from '../side/use-side';
import {useAppLang} from '../components/app-lang-provider';
import {readyToKeep, type Ready} from '@/lib/shrink-image';
import {loadMediaBlob} from '@/lib/media-store';
import {formatCurrencyAmount} from '@/lib/universal-verticals';
import {fill, VAULT_MOVE} from '@/lib/i18n/side-strings';
import type {EvidenceEntry, VaultDeal} from '@/lib/evidence-vault';
import type {KeptKind} from '@/lib/side-record';
import {localDay} from '@/lib/time';

const WHAT: Record<EvidenceEntry['kind'], KeptKind> = {'agreement-snapshot': 'note', 'whatsapp-confirm': 'message', 'payment-utr': 'document', 'photo-baseline': 'photo', 'delivery-inspection': 'photo', 'dispute-notice': 'message'};
const requestId = (e: EvidenceEntry) => ('vault-' + e.id).replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 120);

/** Copies one deal's private notes and files onto an agreement's signed record, where they are dated and cannot be lost with the phone. */
export function ToRecord({deal, onMoved}: {deal: VaultDeal; onMoved: (projectId: string, entryIds: string[]) => void}) {
  const t = VAULT_MOVE[useAppLang().lang];
  const [open, setOpen] = useState(false), [projects, setProjects] = useState<{project_id: string; title: string; client: string}[] | null>(null), [problem, setProblem] = useState<'signin' | string>(''), [chosen, setChosen] = useState('');
  const waiting = deal.entries.filter(e => !deal.onRecord?.entries.includes(e.id));
  useEffect(() => {
    if (!open || projects) return;
    let live = true;
    loadScopes().then(all => { if (!live) return; const mine = all.filter(v => !v.archived).map(v => ({project_id: v.project_id, title: v.content.title, client: v.content.client})); setProjects(mine); setChosen(deal.onRecord?.project_id ?? mine[0]?.project_id ?? ''); }, (e: ApiError) => { if (live) setProblem(e.status === 401 ? 'signin' : e.message); });
    return () => { live = false; };
  }, [open, projects, deal.onRecord?.project_id]);
  if (!waiting.length && deal.onRecord) return <p className="chain ok section-gap"><FileCheck2 size={16} aria-hidden="true" /> {t.done} <Link className="help-link" href={'/?project=' + encodeURIComponent(deal.onRecord.project_id)}>{t.openIt}</Link></p>;
  if (!open) return <div className="actions"><button type="button" className="primary" onClick={() => setOpen(true)}><FileCheck2 size={15} aria-hidden="true" />{t.button}</button></div>;
  return (
    <section className="muted-box section-gap" aria-labelledby="to-record-h">
      <h3 id="to-record-h" className="h-sub">{t.button}</h3>
      <p className="quiet">{t.body}</p>
      {problem === 'signin' ? <p><Link className="primary" href="/auth/sign-in?return_to=/vault">{t.signIn}</Link></p> : problem ? <p className="error" role="alert">{problem}</p>
        : !projects ? <p role="status">{t.loading}</p>
        : !projects.length ? <p>{t.none} <Link className="help-link" href="/">{t.start}</Link></p>
        : <>
          <label>{t.which}<select value={chosen} disabled={!!deal.onRecord} onChange={e => setChosen(e.target.value)}>{projects.map(p => <option key={p.project_id} value={p.project_id}>{p.title}{p.client ? ` · ${p.client}` : ''}</option>)}</select></label>
          {chosen && <Mover key={chosen} projectId={chosen} deal={deal} waiting={waiting} onMoved={onMoved} />}
        </>}
    </section>
  );
}

function Mover({projectId, deal, waiting, onMoved}: {projectId: string; deal: VaultDeal; waiting: EvidenceEntry[]; onMoved: (projectId: string, entryIds: string[]) => void}) {
  const t = VAULT_MOVE[useAppLang().lang], side = useSide(projectId);
  const [show, setShow] = useState(false), [at, setAt] = useState(0), [left, setLeft] = useState<string[]>([]);
  async function move() {
    const moved: string[] = [], missed: string[] = [];
    setLeft([]);
    for (const [i, e] of waiting.entries()) {
      setAt(i + 1);
      const files: Ready[] = [], only: string[] = [];
      for (const a of e.attachments ?? []) {
        const blob = await loadMediaBlob(a.sha256), r = blob && await readyToKeep(new File([blob], a.name, {type: a.mimeType}));
        if (r && !('why' in r)) files.push(r); else { only.push(`${a.name}: SHA-256 ${a.sha256}`); missed.push(a.name); }
      }
      const kept = files.length ? await side.upload(files, () => undefined) : [];
      if (!kept) break;
      const note = [e.summary, e.amount ? formatCurrencyAmount(e.amount, deal.currency) : '', e.utrOrRef ? `UTR / Ref: ${e.utrOrRef}` : '', ...(only.length ? [t.onlyPrint, ...only] : [])].filter(Boolean).join('\n').slice(0, 3000);
      if (!await side.add('kept', {title: e.title.slice(0, 160), what: WHAT[e.kind], note: note.length < 2 ? e.title : note, happened: localDay(e.createdAt), files: kept, visible: show}, requestId(e))) break;
      moved.push(e.id);
    }
    setAt(0); setLeft(missed);
    if (moved.length) onMoved(projectId, moved);
  }
  return <>
    <label className="check-row"><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} />{fill(t.show, {who: deal.counterparty})}</label>
    <div className="actions"><button type="button" className="primary" disabled={at > 0} onClick={() => void move()}>{at ? fill(t.moving, {n: at, of: waiting.length}) : fill(t.move, {n: waiting.length})}</button></div>
    {left.length > 0 && <p className="fine">{fill(t.stays, {names: left.join(', ')})}</p>}
    {side.error && <p className="error" role="alert">{side.error}</p>}
  </>;
}
