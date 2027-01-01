'use client';
import {usePages} from '@/app/use-work';
import {useState} from 'react';
import {CircleAlert, CircleCheck, CircleX} from 'lucide-react';
import {findKeptFile, verifyRecordFile, type RecordCheckResult} from '@/lib/record-verifier';
import {api} from '@/app/ui';

const VERDICT = {
  verified: 'This copy is genuine and complete: every part of it is sealed and unchanged.',
  incomplete: 'Nothing in this copy is broken, but part of it could not be proved. See the notes.',
  failed: 'This copy does not verify. Do not rely on it.',
} as const;
type Kept = Awaited<ReturnType<typeof findKeptFile>>;
type Side = {side?: {entries?: {kind: string; payload: null | {files?: unknown[]}}[]} | null};
const hasFiles = (r: unknown) => ((r as Side | null)?.side?.entries ?? []).some(e => e.kind === 'kept' && e.payload?.files?.length);
const ICON = {pass: CircleCheck, warn: CircleAlert, fail: CircleX} as const, WORD = {pass: 'Holds', warn: 'Note', fail: 'Broken'} as const;

/** LED-06: checks a downloaded record file in the browser, with the same code as the free command-line checker. */
export function CheckSavedCopy() { const {w, rich, say} = usePages();
  const [result, setResult] = useState<RecordCheckResult | null>(null), [error, setError] = useState(''), [name, setName] = useState(''), [busy, setBusy] = useState(false);
  const [record, setRecord] = useState<unknown>(null), [photo, setPhoto] = useState<{name: string; found: Kept} | null>(null);
  async function check(file: File | undefined) {
    if (!file) return;
    setResult(null); setRecord(null); setPhoto(null); setError(''); setName(file.name); setBusy(true);
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error('This file is too large to be a ContractLock record.');
      let record: unknown;
      try { record = JSON.parse(await file.text()); } catch { throw new Error('This file is not a ContractLock record. Choose the .json file from “Download full record”.'); }
      const {keys} = await api('/api/signing-key') as {keys: {kid: string; x: string}[]};
      setResult(await verifyRecordFile(record, {keys})); setRecord(record);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function checkPhoto(file: File | undefined) {
    if (!file) return;
    setPhoto(null); setError('');
    try { setPhoto({name: file.name, found: await findKeptFile(record, await file.arrayBuffer())}); }
    catch { setError(w('That photo could not be read. Choose it again.')); }
  }
  return (
    <section id="saved-copy" className="editor section-gap" aria-labelledby="saved-copy-heading">
      <h2 id="saved-copy-heading" className="h-sub">{w('Check a saved copy')}</h2>
      <p className="quiet">{w('Choose the file from “Download full record (JSON)”. Your browser checks it here: the file is not uploaded. It works even if the record has since been changed or removed on ContractLock.')}</p>
      <label>{w('Record file')}<input type="file" accept="application/json,.json" onChange={e => { void check(e.target.files?.[0]); e.target.value = ''; }} /></label>
      {busy && <p className="fine" role="status">{w('Checking {name}…', {name})}</p>}
      {error && <p className="error" role="alert">{say(error)}</p>}
      {result && (<div className="muted-box section-gap" role="status" data-copy-verdict={result.verdict}>
          <p className={'chain ' + (result.verdict === 'verified' ? 'ok' : result.verdict === 'failed' ? 'bad' : 'unsigned')}>{say(VERDICT[result.verdict])}</p>
          <p className="fine">{name}</p>
          <ul className="copy-checks">
            {result.checks.map((c, i) => { const Icon = ICON[c.result]; return <li key={i} data-result={c.result}><Icon size={16} aria-hidden="true" /><span><strong>{say(c.name)}</strong> <span className="sr-only">({say(WORD[c.result])})</span><br /><span className="fine">{say(c.detail)}</span></span></li>; })}
          </ul>
          {result.verdict !== 'failed' && hasFiles(record) && <>
            <label>{w('Is this photo or file on the record?')}<input type="file" onChange={e => { void checkPhoto(e.target.files?.[0]); e.target.value = ''; }} /></label>
            {photo && <p className={'chain ' + (photo.found ? 'ok' : 'unsigned')} role="status" data-kept={photo.found?.which ?? 'none'}>{photo.found ? w('Yes. {name} is {stored} for “{title}”, kept {photo} UTC and unchanged since.', {name: photo.name, stored: photo.found.which === 'original' ? w('the original file') : w('the copy ContractLock stored'), title: photo.found.title, photo: photo.found.kept.slice(0, 16).replace('T', ' ')}) : w('No. {name} is not on this record. A photo that was edited, or sent through WhatsApp, becomes a different file: try the original.', {name: photo.name})}</p>}
          </>}
        </div>)}
      <p className="fine">{rich('To check without this site, run {link} with Node: it needs no internet connection. Save {link2} next to your record.', {link: <a className="help-link" href="/contractlock-verify.mjs" download>{w('the free checker')}</a>, link2: <a className="help-link" href="/api/signing-key">{w('today’s public key')}</a>})}</p>
    </section>
  );
}
