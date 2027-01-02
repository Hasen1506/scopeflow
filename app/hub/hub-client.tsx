'use client';
// Check a deal: one page from the quote to the link. What is typed on the left builds the real agreement on the
// right; "Get the link" saves it and shows the link here. The full editor is optional, and the way back keeps everything.
import {useEffect, useMemo, useRef, useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {ArrowLeft, ArrowRight, Copy, MessageCircle, Paperclip, X} from 'lucide-react';
import {toast} from '../toast';
import {UNIVERSAL_VERTICALS, buildUniversalScope, classifyVertical, evaluateDeal, formatCurrencyAmount, verticalById, type VerticalId} from '@/lib/universal-verticals';
import {DEAL_DRAFT_KEY, dealStarted, emptyDeal, handToEditor, parseDeal, quoteMoney, serializeDeal, type DealDraft} from '@/lib/deal-draft';
import {VAULT_STORAGE_KEY, sealVaultEntry, sha256Hex, type EvidenceAttachment, type ProofChannelState, type VaultDeal} from '@/lib/evidence-vault';
import {classifyMediaKind, formatFileSize, saveMediaBlob} from '@/lib/media-store';
import {scopeSchema, type Scope} from '@/lib/scope';
import {newProjectZone} from '@/lib/time';
import {useAuth} from '@/lib/auth/client';
import {Paper, api} from '@/app/ui';
import {readPrivate, writePrivate} from '@/lib/private-storage';
import {useAppLang} from '@/app/components/app-lang-provider';
import {VoiceRecorderButton} from '@/app/components/voice-recorder-btn';
import WhatsAppShare from '@/app/components/slots/whatsapp-share';
import {buildLocalizedRecap} from '@/lib/i18n/recap';
import {useWork} from '@/app/use-work';
import {itemLine} from '@/lib/scope';
import {APP_LANGS, LANG_NAMES, type AppLang as Lang} from '@/lib/i18n/core';

const KINDS = UNIVERSAL_VERTICALS.map((v) => v.id);
type StagedFile = EvidenceAttachment & {file: File};
type Sent = {id: string; link: string; scope: Scope};
type Field = 'title' | 'party' | 'total';

/** A JPEG small enough to upload (at most 1600 px on the long side), without its data-URL prefix. */
async function scaledPhoto(file: File) {
  const image = new Image(), url = URL.createObjectURL(file);
  try {
    image.src = url;
    try { await image.decode(); } catch { throw new Error('This photo could not be read. Try a JPEG or PNG.'); }
    const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.naturalWidth * scale); canvas.height = Math.round(image.naturalHeight * scale);
    canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.8, 0.6, 0.4]) {
      const data = canvas.toDataURL('image/jpeg', quality).split(',')[1] ?? '';
      if (data.length < 900_000) return data;
    }
    throw new Error('This photo is too large to read. Crop it to the quote and try again.');
  } finally { URL.revokeObjectURL(url); }
}

export default function DealCheck({initialId}: {initialId?: VerticalId}) {
  const router = useRouter();
  const {user, loading: authLoading} = useAuth();
  const {lang, strings} = useAppLang();
  const H = strings.hub, {say, t, lang: saidIn} = useWork();

  const [deal, setDeal] = useState<DealDraft>(() => emptyDeal(initialId ?? 'freelance-creators', !!initialId));
  const set = (patch: Partial<DealDraft>) => setDeal((d) => ({...d, ...patch}));
  const [messageLang, setMessageLang] = useState<Lang | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [reading, setReading] = useState(false);
  const [aiNote, setAiNote] = useState('');
  const [files, setFiles] = useState<StagedFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState('');
  const [sent, setSent] = useState<Sent | null>(null);
  const request = useRef<{text: string; key: string} | null>(null);
  const form = useRef<HTMLDivElement>(null), done = useRef<HTMLHeadingElement>(null);

  // Bring back what was typed before a reload, a sign-in or a trip to the full editor; then keep it up to date.
  const restored = useRef(false);
  const owner = user?.uid ?? null;
  useEffect(() => {
    if (authLoading || restored.current) return;
    restored.current = true;
    let kept: DealDraft | null = null;
    try { kept = parseDeal(sessionStorage.getItem(DEAL_DRAFT_KEY), owner, KINDS); } catch { /* storage unavailable */ }
    if (!kept) return;
    const found = kept;
    queueMicrotask(() => setDeal((typed) => (dealStarted(typed) ? typed : initialId && initialId !== found.kind ? {...found, kind: initialId, picked: true, terms: []} : found)));
  }, [authLoading, initialId, owner]);
  useEffect(() => {
    if (!restored.current) return;
    try {
      if (dealStarted(deal)) sessionStorage.setItem(DEAL_DRAFT_KEY, serializeDeal(deal, owner));
      else sessionStorage.removeItem(DEAL_DRAFT_KEY);
    } catch { /* storage unavailable */ }
  }, [deal, owner]);

  const kind = verticalById(deal.kind);
  const canUseAi = user?.advisor === true;
  const result = useMemo(() => evaluateDeal({
    verticalId: deal.kind, rawText: deal.quote, currency: deal.currency, amount: deal.total, advancePct: deal.advance,
    partyName: deal.party, yourName: deal.you, subject: deal.title, date: deal.date, enabledSafeguardIds: deal.terms,
  }), [deal]);
  // PRD-01: nothing counts as found until there is a quote to read.
  const found = new Map(deal.quote.trim() ? result.triggered.map((t) => [t.trap.id, t.reason]) : []);
  const problems = [...found.values()].filter((r) => r === 'clause-detected').length;
  const traps = [...kind.traps].sort((a, b) => Number(found.get(b.id) === 'clause-detected') - Number(found.get(a.id) === 'clause-detected'));

  const scope = useMemo(() => {
    const s = buildUniversalScope({
      verticalId: deal.kind, rawText: deal.quote, currency: deal.currency, amount: deal.total, advancePct: deal.advance,
      partyName: deal.party, yourName: deal.you, subject: deal.title, date: deal.date, enabledSafeguardIds: deal.terms,
    });
    s.language = messageLang ?? lang;
    if (deal.utr.trim()) s.payment_terms = `Advance reference: ${deal.utr.trim()}. Balance ${formatCurrencyAmount(result.balanceAmount, deal.currency)} payable on completion.`;
    if (saidIn === 'en' || s.language !== saidIn) return s;
    // The sentences we put in are written in the language the agreement is in; what was typed stays as it was typed.
    const items = (s.items ?? []).map((i, n) => ({...i, title: n || !deal.title.trim() ? say(i.title) : i.title, acceptance: say(i.acceptance)}));
    return {...s, items, deliverables: items.map(itemLine).join('\n'), exclusions: say(s.exclusions), ...(s.payment_terms ? {payment_terms: say(s.payment_terms)} : {}), ...(s.milestones ? {milestones: s.milestones.map((m) => ({...m, title: say(m.title)}))} : {})};
  }, [deal, lang, messageLang, result.balanceAmount, say, saidIn]);

  const chosenTerms = kind.traps.filter((t) => deal.terms.includes(t.safeguardId));
  const said = (text: string) => say(text, messageLang ?? lang);
  const message = buildLocalizedRecap({
    lang: messageLang ?? lang, counterparty: deal.party || said(kind.counterpartyRole), dealTitle: deal.title || said(kind.shortName),
    totalFormatted: formatCurrencyAmount(deal.total, deal.currency), advanceFormatted: formatCurrencyAmount(result.advanceAmount, deal.currency), advancePct: deal.advance,
    balanceFormatted: formatCurrencyAmount(result.balanceAmount, deal.currency), balancePct: Math.max(0, 100 - deal.advance),
    date: deal.date, utr: deal.utr.trim() || undefined, safeguards: chosenTerms.map((t) => `${said(t.title)}: ${said(t.safeguardClause)}`),
  });

  /** A quote suggests the kind and the amount, but never replaces what the person chose or typed. */
  function readQuote(quote: string) {
    setDeal((d) => {
      const money = quoteMoney(quote, d.currency), kindNow = d.picked || quote.trim().length < 12 ? d.kind : classifyVertical(quote);
      const next: DealDraft = {...d, quote, kind: kindNow, terms: kindNow === d.kind ? d.terms : []};
      const typedTotal = d.total > 0 && d.total !== quoteMoney(d.quote, d.currency).amount;
      return money.amount && !typedTotal ? {...next, total: money.amount, currency: money.currency} : next;
    });
  }
  const toggle = (id: string) => set({terms: deal.terms.includes(id) ? deal.terms.filter((t) => t !== id) : [...deal.terms, id]});

  async function readWithAi() {
    if (!deal.quote.trim() && !photo) return;
    setReading(true); setAiNote('');
    try {
      const image = photo ? await scaledPhoto(photo) : null;
      const {extracted: got} = await api('/api/ai/extract', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({text: deal.quote.slice(0, 12000), ...(image ? {imageBase64: image, imageMimeType: 'image/jpeg'} : {})}),
      });
      set({
        ...(got.subject ? {title: String(got.subject)} : {}), ...(got.partyName ? {party: String(got.partyName)} : {}),
        ...(got.amount > 0 ? {total: got.amount} : {}), ...(got.currency === 'INR' || got.currency === 'USD' ? {currency: got.currency} : {}),
      });
      setAiNote(String(got.aiSummary ?? ''));
    } catch (e) { setAiNote((e as Error).message); } finally { setReading(false); }
  }

  async function addFiles(list: File[]) {
    try {
      const added: StagedFile[] = [];
      for (const file of list) added.push({id: crypto.randomUUID(), name: file.name, mimeType: file.type || 'application/octet-stream', size: file.size, sha256: await sha256Hex(new Uint8Array(await file.arrayBuffer())), kind: classifyMediaKind(file.type, file.name), file});
      setFiles((now) => [...now, ...added]);
    } catch { toast.error('That file could not be read.'); }
  }

  /** Keeps the terms and files in the Vault on this device. The state says only what is known to have happened. */
  async function keepInVault(proofState: ProofChannelState) {
    try {
      const attachments: EvidenceAttachment[] = [];
      for (const {file, ...f} of files) { await saveMediaBlob(f.sha256, file); attachments.push(f); }
      const advanceAmount = result.advanceAmount;
      const utrRef = deal.utr;
      const entry = await sealVaultEntry([], {
        kind: proofState === 'whatsapp_sent' ? 'whatsapp-confirm' : 'agreement-snapshot',
        title: `${kind.shortName}: ${proofState === 'whatsapp_sent' ? 'WhatsApp message opened' : 'terms saved'}`,
        summary: `${deal.title || kind.shortName}. Agreed total ${formatCurrencyAmount(deal.total, deal.currency)} (${deal.advance}% advance ${formatCurrencyAmount(advanceAmount, deal.currency)}). Terms: ${chosenTerms.map((t) => t.title).join(' | ') || 'none added'}.`,
        utrOrRef: utrRef.trim() || undefined, amount: deal.total,
        attachmentName: attachments[0]?.name, attachmentHash: attachments[0]?.sha256, attachments: attachments.length ? attachments : undefined,
      });
      const kept: VaultDeal = {
        id: `vault-${crypto.randomUUID()}`, title: deal.title || kind.shortName, verticalId: deal.kind, counterparty: deal.party || kind.counterpartyRole, yourName: deal.you.trim() || 'You',
        currency: deal.currency, totalAmount: deal.total,
        // TRU-01: an advance counts as paid only when there is a payment reference for it.
        paidAmount: utrRef.trim() ? advanceAmount : 0,
        status: 'active', proofState, createdAt: new Date().toISOString(), entries: [entry],
      };
      if (!writePrivate(VAULT_STORAGE_KEY, owner, [kept, ...(readPrivate<VaultDeal>(VAULT_STORAGE_KEY, owner) ?? [])])) throw new Error('storage');
      return true;
    } catch { toast.error('This could not be saved on this device.'); return false; }
  }

  function check(): Scope | null {
    const need: Partial<Record<Field, string>> = {};
    if (deal.title.trim().length < 3) need.title = H.needTitle;
    if (deal.party.trim().length < 2) need.party = H.needParty;
    if (!(deal.total > 0)) need.total = H.needTotal;
    setMissing(need); setError('');
    if (Object.keys(need).length) {
      requestAnimationFrame(() => { const el = form.current?.querySelector<HTMLElement>('[aria-invalid=true]'); el?.focus(); el?.scrollIntoView({block: 'center'}); });
      return null;
    }
    const parsed = scopeSchema.safeParse(scope);
    if (parsed.success) return parsed.data;
    setError(`${H.needOther} ${parsed.error.issues[0]?.message ?? ''}`);
    return null;
  }

  async function getLink() {
    const content = check();
    if (!content) return;
    if (!user) { router.push('/auth/sign-up?return_to=%2Fhub'); return; }
    setBusy(true);
    try {
      const me = await api('/api/me'), timezone = newProjectZone(me.defaults?.timezone, Intl.DateTimeFormat().resolvedOptions().timeZone);
      const text = JSON.stringify(content);
      if (request.current?.text !== text) request.current = {text, key: crypto.randomUUID()};
      const saved = await api('/api/scopes', {method: 'POST', headers: {'Content-Type': 'application/json', 'Idempotency-Key': request.current.key}, body: JSON.stringify({...content, ...(timezone ? {timezone} : {})})});
      if (files.length) await keepInVault('vault_only');
      try { sessionStorage.removeItem(DEAL_DRAFT_KEY); } catch { /* storage unavailable */ }
      setSent({id: saved.scope.project_id, link: location.origin + saved.review_path, scope: content});
      requestAnimationFrame(() => { window.scrollTo({top: 0}); done.current?.focus({preventScroll: true}); });
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  function openEditor() {
    if (handToEditor(scope, '/hub')) router.push('/?guided=1'); else setError('This browser does not allow the draft to be passed to the editor.');
  }
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); toast.success(H.copied); } catch { toast.error('Copying is blocked here. Select the text and copy it.'); }
  }
  function startOver() { setSent(null); setDeal(emptyDeal('freelance-creators')); setFiles([]); setPhoto(null); setAiNote(''); request.current = null; window.scrollTo({top: 0}); }

  if (sent) return (
    <div className="deal">
      <button type="button" className="back-link" onClick={startOver}><ArrowLeft size={15} aria-hidden="true" />{H.another}</button>
      <div className="deal-grid">
        <section className="deal-done" aria-labelledby="deal-done">
          <h1 id="deal-done" ref={done} tabIndex={-1}>{H.readyTitle}</h1>
          <p className="lead">{H.readyBody.replace('{who}', sent.scope.client)}</p>
          <label className="section-gap">{H.linkLabel}<input readOnly value={sent.link} onFocus={(e) => e.target.select()} /></label>
          <div className="actions">
            <button type="button" className="primary" onClick={() => void copy(sent.link)}><Copy size={15} aria-hidden="true" />{H.copyLink}</button>
            <WhatsAppShare kind="scope" values={{client: sent.scope.client, title: sent.scope.title, link: sent.link}} lang={sent.scope.language} projectId={sent.id} label="WhatsApp" />
            <Link className="secondary" href={`/?project=${sent.id}`}>{H.openProject}<ArrowRight size={15} aria-hidden="true" /></Link>
          </div>
        </section>
        <aside className="deal-side"><Paper scope={sent.scope} status="pending" t={t} /></aside>
      </div>
    </div>
  );

  /** Typing in a field takes its error away. */
  const fill = (name: Field, patch: Partial<DealDraft>) => { set(patch); if (missing[name]) setMissing((m) => ({...m, [name]: undefined})); };
  const field = (name: Field) => ({'aria-invalid': missing[name] ? true : undefined, 'aria-describedby': missing[name] ? `deal-${name}-error` : undefined});
  const fieldError = (name: Field) => missing[name] && <span id={`deal-${name}-error`} className="error-text">{missing[name]}</span>;
  return (
    <div className="deal">
      <header className="page-top">
        <h1>{H.titlePre} <em>{H.titleEm}</em></h1>
        <p className="lead">{H.subtitle}</p>
      </header>
      <div className="deal-grid">
        <div className="deal-form" ref={form}>
          <section>
            <label htmlFor="deal-quote">{H.quoteLabel}</label>
            <textarea id="deal-quote" rows={4} value={deal.quote} placeholder={H.quotePlaceholder} aria-describedby="deal-quote-note" onChange={(e) => readQuote(e.target.value)} />
            <p id="deal-quote-note" className="fine">{canUseAi ? H.hintAi : H.hintLocal}{!deal.quote && <> <button type="button" className="help-link" onClick={() => readQuote(kind.defaultDeal.sampleMessyQuote)}>{H.tryExample}</button></>}</p>
            {canUseAi && <div className="actions">
              <button type="button" className="secondary" disabled={reading || (!deal.quote.trim() && !photo)} onClick={() => void readWithAi()}>{reading ? H.readingAi : H.readAi}</button>
              {photo
                ? <span className="fine flush">{H.photoAdded}: {photo.name} <button type="button" className="help-link" onClick={() => setPhoto(null)}>{H.remove}</button></span>
                : <label className="secondary file-button">{H.uploadPhoto}<input type="file" accept="image/*" className="sr-only" onChange={(e) => { setPhoto(e.target.files?.[0] ?? null); e.target.value = ''; }} /></label>}
            </div>}
            {aiNote && <p className="fine" role="status">{aiNote}</p>}
          </section>

          <fieldset>
            <legend>{H.kindLabel}</legend>
            <div className="chips">
              {UNIVERSAL_VERTICALS.map((v) => <label key={v.id} className="chip"><input type="radio" name="deal-kind" checked={v.id === deal.kind} onChange={() => set({kind: v.id, picked: true, terms: []})} />{say(v.shortName)}</label>)}
            </div>
          </fieldset>

          <section aria-labelledby="deal-terms">
            <div className="row-head">
              <h2 id="deal-terms">{H.watchTitle}</h2>
              {chosenTerms.length < kind.traps.length && <button type="button" className="help-link" onClick={() => set({terms: kind.traps.map((t) => t.safeguardId)})}>{H.addAll}</button>}
            </div>
            <p className="warn-ink" role="status">{problems === 1 ? H.foundOne : problems > 1 ? H.foundMany.replace('{n}', String(problems)) : ''}</p>
            <ul className="pick-list">
              {traps.map((t) => (
                <li key={t.id}>
                  <label className="pick-row">
                    <input type="checkbox" checked={deal.terms.includes(t.safeguardId)} onChange={() => toggle(t.safeguardId)} />
                    <span>
                      <b>{say(t.safeguardLabel)}</b>
                      {found.get(t.id) === 'clause-detected' && <span className="pick-note warn-ink">{H.inQuote}: {say(t.title)}</span>}
                      <span className="pick-note">{say(t.whyItHurts)}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="deal-details">
            <h2 id="deal-details">{H.dealTitle}</h2>
            <div className="deal-fields">
              <label className="wide">{H.titleLabel}<input value={deal.title} maxLength={160} placeholder={say(kind.defaultDeal.subject)} {...field('title')} onChange={(e) => fill('title', {title: e.target.value})} />{fieldError('title')}</label>
              <label className="wide">{say(kind.counterpartyRole)}<input value={deal.party} maxLength={120} autoComplete="off" {...field('party')} onChange={(e) => fill('party', {party: e.target.value})} />{fieldError('party')}</label>
              <label>{H.totalLabel}<span className="money-field"><select aria-label="Currency" value={deal.currency} onChange={(e) => set({currency: e.target.value === 'USD' ? 'USD' : 'INR'})}><option value="INR">₹</option><option value="USD">$</option></select><input type="number" inputMode="decimal" min={0} value={deal.total || ''} {...field('total')} onChange={(e) => fill('total', {total: Math.max(0, Number(e.target.value) || 0)})} /></span>{fieldError('total')}</label>
              <label>{H.advanceLabel}<input type="number" inputMode="decimal" min={0} max={100} value={deal.advance || ''} onChange={(e) => set({advance: Math.min(100, Math.max(0, Number(e.target.value) || 0))})} /></label>
              <label>{H.dateLabel}<input type="date" value={deal.date} onChange={(e) => set({date: e.target.value})} /></label>
            </div>
            <details className="more">
              <summary>{H.more}</summary>
              <div className="deal-fields">
                <label>{H.yourNameLabel}<input value={deal.you} maxLength={120} autoComplete="name" onChange={(e) => set({you: e.target.value})} /></label>
                <label>{H.utrLabel}<input value={deal.utr} maxLength={120} autoComplete="off" onChange={(e) => set({utr: e.target.value})} /></label>
              </div>
              <p className="label-line">{H.filesTitle}</p>
              <p className="fine flush">{H.filesNote}</p>
              <div className="actions">
                <VoiceRecorderButton onRecorded={(file) => addFiles([file])} label={strings.vault.recordVoiceBtn} stopLabel={strings.vault.stopVoiceBtn} />
                <label className="secondary file-button"><Paperclip size={14} aria-hidden="true" />{H.attach}<input type="file" multiple accept="image/*,video/*,audio/*,application/pdf,.m4a,.mp3,.wav,.ogg,.amr,.opus" className="sr-only" onChange={(e) => { void addFiles(Array.from(e.target.files ?? [])); e.target.value = ''; }} /></label>
              </div>
              {files.length > 0 && <ul className="file-list">{files.map((f) => <li key={f.id}><span>{f.name}</span><span className="quiet">{formatFileSize(f.size)}</span><button type="button" className="dismiss" aria-label={`${H.remove} ${f.name}`} onClick={() => setFiles((now) => now.filter((x) => x.id !== f.id))}><X size={14} /></button></li>)}</ul>}
            </details>
          </section>
        </div>

        <aside className="deal-side">
          <div className="deal-sheet" tabIndex={0} role="region" aria-label={H.sheetTitle}><Paper scope={scope} t={t} /></div>
          <button type="button" className="primary block" disabled={busy || authLoading} onClick={() => void getLink()}>{busy ? H.saving : user || authLoading ? H.getLink : H.getLinkSignedOut}<ArrowRight size={16} aria-hidden="true" /></button>
          {!user && !authLoading && <p className="fine flush center"><Link className="help-link" href="/auth/sign-in?return_to=%2Fhub">{H.signInInstead}</Link></p>}
          {error && <p className="error" role="alert">{error}</p>}
          <div className="quiet-actions">
            <button type="button" className="help-link" onClick={openEditor}>{H.fullEditor}</button>
            <button type="button" className="help-link" onClick={() => void keepInVault('vault_only').then((ok) => { if (ok) toast.success(H.savedPrivate, {action: {label: strings.nav.vault, onClick: () => router.push('/vault')}}); })}>{H.keepPrivate}</button>
          </div>
          <details className="more">
            <summary>{H.messageInstead}</summary>
            <p className="fine">{H.messageNote}</p>
            <label>{H.messageLang}<select className="lang-names" value={messageLang ?? lang} onChange={(e) => setMessageLang(e.target.value as Lang)}>{APP_LANGS.map(l => <option key={l} value={l} lang={l}>{LANG_NAMES[l]}</option>)}</select></label>
            <pre className="message-text">{message}</pre>
            <div className="actions">
              <a className="secondary" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer" onClick={() => void keepInVault('whatsapp_sent')}><MessageCircle size={14} aria-hidden="true" />{H.openWa}</a>
              <button type="button" className="secondary" onClick={() => void copy(message)}><Copy size={14} aria-hidden="true" />{H.copy}</button>
            </div>
          </details>
        </aside>
      </div>
    </div>
  );
}
