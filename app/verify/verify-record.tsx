'use client';
import {usePages} from '@/app/use-work';
import {useEffect, useState} from 'react';
import {useSearchParams} from 'next/navigation';
import {Fingerprint, ShieldAlert, ShieldCheck} from 'lucide-react';
import {label} from '@/lib/scope';
import {chipWording, parseReceiptInput, sealHolds, sealStatus} from '@/lib/evidence';
import {verifySealedEvidenceRecord, type VerifySealResult} from '@/lib/evidence-seal';
import {api} from '@/app/ui';
import {CheckSavedCopy} from './check-saved-copy';

type Result = {
  record: 'match' | 'mismatch' | 'not_found';
  signature: 'valid' | 'legacy_key' | 'unknown_key' | 'invalid' | 'unsigned' | null;
  covers?: 'decision' | 'text' | null;
  ledger?: null | {state: 'valid' | 'invalid' | 'unknown_key' | 'unsigned'; reason: string | null; count: number; head: string; published: null | {date: string; seq: number; state: 'included' | 'missing' | 'digest_invalid'}};
  anchor?: string;
  evidence?: {chip: string; line: string};
  details: null | {title: string; client: string; version: number; status: string; signer: string | null; decided: string | null; content_sha256: string; kid: string | null; signature: string | null; code_to?: string | null; owner_session?: boolean};
};
const FINGERPRINT = /^([a-f0-9]{64}|[a-f0-9]{16})$/;

/** Why the Verify button is disabled, in words (LT-09), or '' when it can run. */
function missing(p: string, v: string, a: string) {
  if (!p.trim()) return 'Enter the project id printed on the receipt.';
  if (!/^\d{1,6}$/.test(v.trim())) return 'Enter the version number (a whole number).';
  if (!FINGERPRINT.test(a.trim().toLowerCase())) return 'Enter the record fingerprint: all 64 characters, or the first 16 shown on the review page.';
  return '';
}

/** Public receipt check: the stored record must still hash to the printed fingerprint and carry a valid seal. */
export function VerifyRecord() { const {w, rich, say, at} = usePages();
  const q = useSearchParams();
  const [p, setP] = useState(q.get('p') ?? ''), [v, setV] = useState(q.get('v') ?? ''), [a, setA] = useState(q.get('a') ?? '');
  const [result, setResult] = useState<Result | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState(''), [receiptError, setReceiptError] = useState('');
  const [evidenceText, setEvidenceText] = useState('');
  const [evidenceVerdict, setEvidenceVerdict] = useState<VerifySealResult | null>(null);
  const [checkingEvidence, setCheckingEvidence] = useState(false);

  async function checkSealedEvidence() {
    setCheckingEvidence(true);
    try {
      setEvidenceVerdict(await verifySealedEvidenceRecord(evidenceText));
    } finally {
      setCheckingEvidence(false);
    }
  }
  async function check(project = p, version = v, anchor = a) {
    setError(''); setResult(null); setBusy(true);
    try { setResult(await api(`/api/verify?p=${encodeURIComponent(project.trim())}&v=${encodeURIComponent(version.trim())}&a=${encodeURIComponent(anchor.trim().toLowerCase())}`)); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  useEffect(() => { const project = q.get('p'), version = q.get('v'), anchor = q.get('a'); if (project && version && anchor) queueMicrotask(() => { void check(project, version, anchor); }); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  // QA-02: a pasted receipt (JSON, verify link or fingerprint) is checked here, inline; anything else is refused without navigating.
  function checkReceipt() {
    const r = parseReceiptInput(receipt);
    if (r.kind === 'invalid') { setReceiptError(r.error); return; }
    setReceiptError('');
    if (r.kind === 'fingerprint') { setA(r.a); if (!p.trim() || !v.trim()) { setReceiptError('Fingerprint added below. Now enter the project id and version printed on the receipt.'); return; } void check(p, v, r.a); return; }
    setP(r.p); setV(String(r.v)); setA(r.a); void check(r.p, String(r.v), r.a);
  }
  // A version 1 seal verifies, but it does not cover the answer: the page says which it is.
  const status = result?.record !== 'match' ? null : sealHolds(sealStatus(result.signature)) && result.covers === 'text' ? 'text_only' : sealStatus(result.signature);
  const ledger = result?.ledger ?? null, ledgerBad = ledger?.state === 'invalid' || ledger?.state === 'unknown_key';
  const good = sealHolds(status) && !ledgerBad;
  const d = result?.details;
  const why = missing(p, v, a);
  return (<>
    <section className="editor">
      <h1>{w('Verify a ContractLock receipt')}</h1>
      <p className="quiet section-gap">{w('Scan the QR code on a PDF receipt, use “Verify this record” on the review page, or enter the project id, version and record fingerprint printed on it.')}</p>
      {result && (<div className="muted-box" role="status" data-verdict={good ? 'valid' : 'invalid'} data-seal={status ?? 'none'}>
          {good ? <p className="chain ok"><ShieldCheck size={16} />{' '}{w('{status}: the stored record matches this fingerprint.', {status: say(result.evidence?.chip ?? chipWording(status!))})}</p> : result.record === 'mismatch' ? <p className="chain bad"><ShieldAlert size={16} />{' '}{w('Not verified: the stored record no longer matches this fingerprint, or the fingerprint was mistyped.')}</p> : result.record === 'not_found' ? <p className="chain bad"><ShieldAlert size={16} />{' '}{w('No decided record exists for this project and version. If you hold a receipt for it, the record was removed: check your saved copy below.')}</p> : sealHolds(status) ? <p className="chain bad"><ShieldAlert size={16} />{' '}{w('The approval matches, but the changes and payments recorded after it do not verify. Do not rely on them.')}</p> : status === 'unsigned' ? <p className="chain unsigned"><ShieldAlert size={16} />{' '}{`${say(chipWording('unsigned'))}. ${w('The stored record matches this fingerprint.')}`}</p> : status === 'unknown_key' ? <p className="chain bad"><ShieldAlert size={16} />{' '}{`${say(chipWording('unknown_key'))}. ${w('The stored record matches this fingerprint.')}`}</p> : <p className="chain bad"><ShieldAlert size={16} />{' '}{w('The record matches its fingerprint but its seal does not verify. Treat this record as altered.')}</p>}
          {result.evidence && result.record === 'match' && <p className="fine">{say(result.evidence.line)}</p>}
          {d && <dl className="verify-details">
            <dt>{w('Scope')}</dt><dd><bdi>{d.title}</bdi> · <bdi>{d.client}</bdi></dd>
            <dt>{w('Version')}</dt><dd>{d.version} · {say(label(d.status))}</dd>
            <dt>{w('Name typed by the person deciding')}</dt><dd><bdi>{d.signer ?? '—'}</bdi></dd>
            {d.code_to && <><dt>{w('Identity check')}</dt><dd>{w('Code verified to {code_to}', {code_to: d.code_to})}</dd></>}
            {d.owner_session && <><dt>{w('Note')}</dt><dd>{w('⚠ Submitted from a browser signed in to the creator’s account.')}</dd></>}
            <dt>{w('Decided')}</dt><dd>{d.decided ? `${d.decided.replace('T', ' ').replace(/\.\d+Z$/, ' UTC')} (${at(d.decided, Intl.DateTimeFormat().resolvedOptions().timeZone)})` : '—'}</dd>
            {result.anchor && <><dt>{w('Record fingerprint')}</dt><dd className="mono">{result.anchor}</dd></>}
            <dt>{w('Content SHA-256')}</dt><dd className="mono">{d.content_sha256}</dd>
            <dt>{w('Seal')}</dt><dd className="mono">{d.signature ?? w('none')}</dd>
            {ledger && <><dt>{w('Changes and payments since')}</dt><dd data-ledger-state={ledger.state}>{ledger.count === 0 && !ledgerBad ? w('None recorded.') : <>{w(ledger.count === 1 ? '{n} recorded entry.' : '{n} recorded entries.', {n: ledger.count})} {ledger.state === 'valid' ? w('The chain is unbroken and every entry is sealed.') : say(ledger.reason ?? '')}</>}{ledger.published?.state === 'included' && ' ' + w('Includes everything published on {date}.', {date: ledger.published.date})}</dd></>}
          </dl>}
          <p className="fine">{w('Compare these details with the printed receipt. This check looks at the record ContractLock holds now. It does not confirm who approved it.')}</p>
        </div>)}
      {error && <p className="error" role="alert">{error}</p>}
      <label>{w('Paste a receipt')}<textarea rows={2} value={receipt} onChange={e => { setReceipt(e.target.value); setReceiptError(''); }} aria-invalid={receiptError ? true : undefined} aria-describedby={receiptError ? 'receipt-error' : undefined} placeholder={w('Receipt JSON, verify link or fingerprint')} /></label>
      {receiptError && <p className="error" role="alert" id="receipt-error">{say(receiptError)}</p>}
      <div className="actions"><button className="secondary" onClick={checkReceipt} disabled={!receipt.trim()}>{w('Check receipt')}</button></div>
      <label>{w('Project id')}<input value={p} onChange={e => setP(e.target.value)} maxLength={80} /></label>
      <label>{w('Version')}<input value={v} onChange={e => setV(e.target.value)} inputMode="numeric" maxLength={6} /></label>
      <label>{w('Record fingerprint')}<input className="mono" value={a} onChange={e => setA(e.target.value)} maxLength={64} /></label>
      <div className="actions"><button className="primary" disabled={busy || !!why} aria-describedby={why ? 'verify-why' : undefined} onClick={() => check()}>{busy ? w('Checking…') : w('Verify')}</button></div>
      {why && <p className="fine" id="verify-why">{say(why)}</p>}
    </section>

    <CheckSavedCopy />

    <section id="evidence-check" className="editor section-gap" aria-labelledby="evidence-check-heading">
      <p className="eyebrow">{w('Private notes · checked on this device')}</p>
      <h2 id="evidence-check-heading" className="h-sub">{w('Check a private record you exported')}</h2>
      <p className="quiet">{rich('Paste a record made on the Rights Check page, with its {span} line. This shows whether the text still matches its fingerprint. It doesn’t show who wrote it or when: anyone can make a new fingerprint for changed text. Only agreements sent by link are signed.', {span: <span className="mono">SHA-256 Fingerprint:</span>})}</p>
      <label>{w('Record text')}<textarea
          rows={6}
          value={evidenceText}
          onChange={e => {
            setEvidenceText(e.target.value);
            setEvidenceVerdict(null);
          }}
          placeholder={w('Paste the whole record, including the Timestamp and SHA-256 Fingerprint lines')}
        /></label>
      <div className="actions">
        <button
          type="button"
          className="primary"
          disabled={checkingEvidence || !evidenceText.trim()}
          onClick={() => void checkSealedEvidence()}
        >
          <Fingerprint size={15} aria-hidden="true" />
          {checkingEvidence ? w('Verifying…') : w('Check the text')}
        </button>
        {evidenceText && (<button
            type="button"
            className="help-link"
            onClick={() => {
              setEvidenceText('');
              setEvidenceVerdict(null);
            }}
          >{w('Clear')}</button>)}
      </div>
      {evidenceVerdict && (<div
          className={`muted-box section-gap seal-verdict is-${evidenceVerdict.status}`}
          role="status"
          data-evidence-verdict={evidenceVerdict.status}
        >
          {evidenceVerdict.status === 'valid' ? (<>
              <p className="chain ok"><ShieldCheck size={16} aria-hidden="true" />{' '}{w('The text matches its fingerprint.')}</p>
              <p className="fine mono flush">{w('SHA-256: {computedhash}', {computedhash: evidenceVerdict.computedHash})}</p>
            </>) : evidenceVerdict.status === 'tampered' ? (<>
              <p className="chain bad"><ShieldAlert size={16} aria-hidden="true" />{' '}{w('Record modified — fingerprint mismatch detected.')}</p>
              <p className="fine flush">{w('The text or its fingerprint was changed after it was made.')}</p>
              <dl className="verify-details">
                <dt>{w('Fingerprint in the record')}</dt>
                <dd className="mono">{evidenceVerdict.expectedHash}</dd>
                <dt>{w('Recomputed hash')}</dt>
                <dd className="mono">{evidenceVerdict.computedHash}</dd>
              </dl>
            </>) : (<p className="chain bad">
              <ShieldAlert size={16} aria-hidden="true" /> {say(evidenceVerdict.reason)}
            </p>)}
        </div>)}
    </section>
  </>
  );
}
