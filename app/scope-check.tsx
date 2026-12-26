'use client';
import {useEffect, useId, useRef, useState} from 'react';
import {Copy, Search} from 'lucide-react';
import type {RadarResult} from '@/lib/radar';
import {providerName} from '@/lib/llm-names';
import {api, post} from './ui';

export type AiStatus = {enabled: boolean; provider: string | null; model?: string | null; careful_model?: string | null; warning?: string | null; reason?: string};
/** Fast (the default model) or careful (a stronger model, fewer requests per minute), with the model named. */
export function AiQuality({ai, value, onChange}: {ai: AiStatus; value: 'fast' | 'careful'; onChange: (v: 'fast' | 'careful') => void}) {
  const name = useId();
  if (!ai.enabled) return null;
  return (
    <fieldset className="ai-quality">
      <legend className="fine">AI quality</legend>
      <label className="check-row"><input type="radio" name={name} checked={value === 'fast'} onChange={() => onChange('fast')} /><span>Fast <span className="quiet">· {ai.model}</span></span></label>
      <label className="check-row"><input type="radio" name={name} checked={value === 'careful'} onChange={() => onChange('careful')} /><span>Careful <span className="quiet">· {ai.careful_model} · slower, fewer per minute</span></span></label>
      {ai.warning && <p className="fine warn-ink" role="note">{ai.warning}</p>}
    </fieldset>
  );
}

const verdicts: Record<RadarResult['verdict'], {text: string; tone: string}> = {
  in_scope: {text: 'Covered by the agreement', tone: 'approved'},
  revision: {text: 'Revision round', tone: 'pending'},
  out_of_scope: {text: 'Not covered', tone: 'changes_requested'},
  ambiguous: {text: 'Unclear', tone: 'pending'},
};

/**
 * Before approval: paste what the client asked for and see whether the version they have covers it, with
 * the clause it rests on. Once the scope is agreed the change desk (app/change-desk.tsx) does this and prices it.
 * Nothing is sent or recorded.
 */
export function ScopeCheck({projectId, busy, onRevise, ai: given}: {projectId: string; ai?: AiStatus; busy: boolean; onRevise: () => void}) {
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<RadarResult | null>(null);
  const [used, setUsed] = useState<{enabled: boolean; provider: string | null; model?: string | null} | null>(null);
  const [quality, setQuality] = useState<'fast' | 'careful'>('fast');
  const [loaded, setLoaded] = useState<AiStatus | null>(null);
  const ai = given ?? loaded;
  // Without a status from the parent, read it once (models and any retirement warning).
  useEffect(() => { if (given) return; let live = true; api('/api/me').then(me => { if (live && me.ai) setLoaded(me.ai); }, () => {}); return () => { live = false; }; }, [given]);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  // UX-C29: "Copied" resets after 2 s, and a failed copy says so.
  const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle');
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (copyTimer.current) clearTimeout(copyTimer.current); }, []);
  const flagCopy = (state: 'ok' | 'fail') => { setCopied(state); if (copyTimer.current) clearTimeout(copyTimer.current); copyTimer.current = setTimeout(() => setCopied('idle'), state === 'ok' ? 2000 : 4000); };
  const v = result && verdicts[result.verdict];
  async function check() {
    setError(''); setChecking(true); setResult(null);
    try { const r = await api(`/api/scopes/${projectId}/radar`, post({message, quality})); setResult(r.result); setUsed(r.ai); }
    catch (e) { setError((e as Error).message); } finally { setChecking(false); }
  }
  return (
    <details className="scope-check section-gap">
      <summary><Search size={15} /> Did they ask for something more? See if it is covered</summary>
      <p className="fine">Nothing is approved yet, so this checks the version you sent. If a request is not covered, revise the scope before the client signs rather than agreeing to it informally.</p>
      <label>Client’s request<textarea rows={3} maxLength={4000} value={message} placeholder="Paste the email or chat message" onChange={e => { setMessage(e.target.value); setResult(null); }} /></label>
      {ai?.enabled && <AiQuality ai={ai} value={quality} onChange={setQuality} />}
      <button type="button" className="secondary" disabled={checking || message.trim().length < 5} onClick={check}>{checking ? 'Checking…' : 'Check against this version'}</button>
      {error && <p className="error" role="alert">{error}</p>}
      {result && v && (
        <div className="check-result" role="status">
          <div className="small-title"><strong>{v.text}</strong><span className={'tag status-' + v.tone}>{result.engine === 'llm' ? 'AI check' : 'keyword check'} · {result.confidence} confidence</span></div>
          <ul>{result.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
          {result.citations.length > 0 && <ul className="citations" aria-label="Clauses cited">{result.citations.map(c => <li key={c.id}><span className="diff-badge diff-change">§{c.id}</span> <span className="quiet">{c.kind}</span> “{c.text}”</li>)}</ul>}
          {result.note && <p className="fine">{result.note}</p>}
          <p className="fine">{result.engine === 'llm' ? `An AI reading (${providerName(used?.provider)}${used?.model ? ', ' + used.model : ''}) checked against the numbered clauses; it must cite clauses that exist.` : `A keyword check against your deliverables and exclusions${used?.enabled ? '' : ' (the AI check is not set up on this server)'}.`} Read the request yourself before replying.</p>
          <label>Suggested reply<textarea rows={3} readOnly value={result.reply} onFocus={e => e.target.select()} /></label>
          <div className="actions">
            <button type="button" className="secondary" onClick={async () => { try { await navigator.clipboard.writeText(result.reply); flagCopy('ok'); } catch { flagCopy('fail'); } }}><Copy size={15} />{copied === 'ok' ? 'Copied' : 'Copy reply'}</button>{copied === 'fail' && <span className="error-text" role="status">Copy failed. Select the reply and copy it.</span>}
            {(result.verdict === 'out_of_scope' || result.verdict === 'ambiguous') && <button type="button" className="primary" disabled={busy} onClick={onRevise}>Revise the scope</button>}
          </div>
        </div>
      )}
    </details>
  );
}
