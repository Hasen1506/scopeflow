'use client';
import {LANGS,LANG_NAMES} from '@/lib/i18n/core';
import {usePlace} from '@/app/use-place';
import {useState} from 'react';
import Link from 'next/link';
import {ArrowUpRight,BookUser,MessageSquareText,ShieldCheck,Sparkles,X,Zap} from 'lucide-react';
import {toast} from '../toast';
import {Select,SelectTrigger,SelectValue,SelectContent,SelectItem} from '@/components/ui/select';
import {Scope,itemsOf,hasDepositScheduleConflict,DEPOSIT_SCHEDULE_CONFLICT} from '@/lib/scope';
import {ItemsEditor,ClientInputsEditor,badNumber} from '../items-editor';
import {MilestonesEditor,FxEditor,RevisionBankEditor} from '../terms-editor';
import {LintPanel} from '../lint-panel';
import {clampNumber,amountProblem,scopeFieldCopy,type ScopeFieldCopy} from '@/lib/editor';
import {currencyList} from '@/lib/currency';
import {amountStep} from '@/lib/money';
import {AiQuality} from '../scope-check';
import TdsField from '../components/slots/tds-field';
import ContactDirectoryPicker from '../components/contact-directory-picker';
import {openAdvisorDrawer, useAdvisorAvailable} from '../components/advisor';
import {summarizeScopeForAdvisor} from '@/lib/advisor-patch';
import {readContactsDirectory,upsertDirectoryContact,writeContactsDirectory} from '@/lib/contacts-directory';
import {buildUniversalScope, type VerticalId} from '@/lib/universal-verticals';
import {EMAIL} from './state';
import type {Ws} from './state';
import {stepState} from './step-state';
import {errorId,describedBy} from '@/lib/a11y';
import {SaveBarHeight} from '../save-bar-height';
import {providerName} from '@/lib/llm-names';
import {useAppLang} from '../components/app-lang-provider';
import {useWork} from '../use-work';
import type {WorkKey} from '@/lib/i18n/work';
import {localToday} from '@/lib/time';

const QUICK_UNIVERSAL_STARTERS: {id: VerticalId; label: WorkKey}[] = [
  {id: 'housing-rent', label: 'Rent & deposit'},
  {id: 'packers-movers', label: 'Packers & movers'},
  {id: 'weddings-events', label: 'Wedding vendor'},
  {id: 'interiors-trades', label: 'Home renovation'},
  {id: 'used-vehicles-resale', label: 'Used car / bike'},
  {id: 'personal-loans-iou', label: 'Personal loan / IOU'},
];

/** The field names and examples for this kind of deal, in the reader’s language. What goes into the agreement stays as it is. */
export function sayCopy(copy: ScopeFieldCopy, say: (x: string) => string): ScopeFieldCopy {
  return Object.fromEntries(Object.entries(copy).map(([k, v]) => [k, k === 'kind' || k.startsWith('default') ? v : say(v)])) as ScopeFieldCopy;
}

function focusScopeField(field: string, itemId?: string, subfield?: 'title' | 'acceptance') {
  if (typeof document === 'undefined') return;
  if (field === 'payment_terms' || field === 'tax_label') {
    const disc = document.getElementById('money-terms-disclosure') as HTMLDetailsElement | null;
    if (disc) disc.open = true;
  }
  requestAnimationFrame(() => {
    let target: HTMLElement | null = null;
    if (field === 'items' && itemId) {
      target =
        document.querySelector<HTMLElement>(
          subfield === 'title' ? `[data-item-title="${itemId}"]` : `[data-item-accept="${itemId}"]`,
        ) ?? document.querySelector<HTMLElement>(`[data-item-title="${itemId}"]`);
    }
    if (!target && field === 'items') {
      target =
        document.querySelector<HTMLElement>('[data-item-accept]') ??
        document.querySelector<HTMLElement>('[data-scope-field="items"] input');
    }
    if (!target && field === 'client_inputs') {
      target =
        document.querySelector<HTMLElement>('[data-scope-field="client_inputs"] input') ??
        document.querySelector<HTMLElement>('[data-add-client-input]');
    }
    if (!target) {
      target = document.querySelector<HTMLElement>(`[data-scope-field="${field}"]`);
    }
    if (!target) return;
    const folded = target.closest<HTMLDetailsElement>('details:not([open])');
    if (folded) folded.open = true;
    target.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center'});
    if ('focus' in target) target.focus();
    const wrap = target.closest('label, fieldset, .field-stack') ?? target;
    wrap.classList.add('field-highlight-pulse');
    window.setTimeout(() => wrap.classList.remove('field-highlight-pulse'), 1800);
  });
}

function EditorFieldsView({w}: {w: Ws}) {
  const advisorOn = useAdvisorAvailable();
  const {strings} = useAppLang(), {w: L, say, rich, currency} = useWork();
  const {emailTouched,setEmailTouched,fieldErrs,active,ai,aiQuality,applyTemplate,blockReason,brief,busy,clientEmail,deleteTemplate,draft,draftSync,draftWithAi,fees,field,fromTemplate,isSample,library,loading,moneySummary,optional,otpChannels,preview,problems,save,saveEmail,saveTemplate,savedEmail,setAiQuality,setBrief,setClientEmail,setDraft,setGuidedOpen,setImportError,setImportOpen,setIsSample,setItems,setNotice,setSendFallback,setSupersede,setTplName,setTplOpen,signedIn,startFromAgreement,supersede,tplName,tplOpen,trust}=w;
  const place = usePlace(), keeps = active ? trust?.currency_fixed : null; // MON-02
  const [dirOpen, setDirOpen] = useState(false);
  const [showMoreTemplates, setShowMoreTemplates] = useState(false);
  const own=scopeFieldCopy(draft), copy=sayCopy(own,say);
  // LT-07: the fee is kept as typed; negatives and values above the cap are explained, never coerced.
  const feeProblem=amountProblem(draft.fee,draft.currency,'The fee');
  // UX-C36: each field error has an id the input points at (aria-describedby), so screen readers say why the field
  // is invalid. Inline errors are plain text (no role=alert): only the post-save banner interrupts.
  const feeError=problems.fee||feeProblem||fieldErrs.fee;
  // B-2: deposit + milestones overlap, explained where it is set, with a one-click fix.
  const depositConflict=hasDepositScheduleConflict(draft);
  const emailBad=!!clientEmail.trim()&&!EMAIL.test(clientEmail.trim());
  // UX-C35: the email is checked once the field is left (or once it has an @), not from the first keystroke.
  const emailShown=emailBad&&(emailTouched||clientEmail.includes('@'));
  // #20/R3-01: the name and client typed above the templates survive picking one: they are merged into the staged
  // template in the same update, and a draft with only those two fields typed is not asked about.
  // X1: editing has started once there is a saved version or hand-written deliverables (a staged template keeps the strip open, so another can be picked).
  const needsAccount=!signedIn&&!loading&&!active;
  const startedEditing=!!active||(!w.isSample&&!fromTemplate&&itemsOf(draft).some(i=>i.title.trim()));
  const pickTemplate=(id:string)=>{void applyTemplate(id);};/* R4-05/06: applyTemplate keeps name, client and client email (templateKeep), same as /?template= */

  const saveCounterpartyToDirectory = () => {
    const cleanName = draft.client.trim();
    if (cleanName.length < 2) {
      toast.error(L('Type a name first: {who}.', {who: copy.counterparty}));
      return;
    }
    const existing = readContactsDirectory(typeof window !== 'undefined' ? window.localStorage : null);
    const cat = copy.kind === 'rental' ? 'landlord' : copy.kind === 'renovation' ? 'contractor' : copy.kind === 'event' ? 'other' : 'client';
    const next = upsertDirectoryContact(existing, {
      name: cleanName,
      email: clientEmail.trim(),
      category: cat,
      defaultTerms: draft.notes.slice(0, 180),
    });
    writeContactsDirectory(typeof window !== 'undefined' ? window.localStorage : null, next);
    toast.success(L('Saved “{name}” to your contacts.', {name: cleanName}));
  };

  const openAiDrafter = () => {
    const persona = copy.kind === 'event' ? 'wedding-planner' : copy.kind === 'rental' ? 'rights-shield' : 'scope-coach';
    openAdvisorDrawer({
      persona,
      mode: 'editor',
      contextSummary: summarizeScopeForAdvisor(preview),
      prompt: draft.title.trim() && !w.isSample
        ? `Help me improve or expand this "${draft.title}" agreement (deliverables, Done-when criteria, exclusions, and payment terms) and return a ready-to-apply patch.`
        : 'Draft a complete agreement for me — ask or use these details: ',
    });
  };

  return <>
     {/* X1: name, client and client email share one row (three-col stacks on phones). */}
     <div className="three-col identity-row">
       <div className="field-stack">
         <label>{copy.title}<input data-scope-field="title" minLength={3} maxLength={160} value={draft.title} onChange={e=>field('title',e.target.value)} aria-invalid={!!fieldErrs.title} aria-describedby={describedBy(fieldErrs.title?errorId('title'):'hint-title')}/>{fieldErrs.title&&<span id={errorId('title')} className="error-text">{say(fieldErrs.title)}</span>}</label>
         {!fieldErrs.title&&<span id="hint-title" className="field-hint">{copy.titleHint}</span>}
       </div>
       <div className="field-stack">
         <div className="label-inline-bar">
           <label htmlFor="scope-client-input">{copy.counterparty}</label>
           <span className="label-inline-actions">
             <button type="button" className="link-button" onClick={()=>setDirOpen(true)}><BookUser size={12} aria-hidden="true"/> {L('Directory')}</button>
             {draft.client.trim().length >= 2 && <button type="button" className="link-button" onClick={saveCounterpartyToDirectory}>{L('Save')}</button>}
           </span>
         </div>
         <input id="scope-client-input" data-scope-field="client" minLength={2} maxLength={120} value={draft.client} onChange={e=>field('client',e.target.value)} aria-invalid={!!fieldErrs.client} aria-describedby={describedBy(fieldErrs.client?errorId('client'):'hint-client')}/>
         {fieldErrs.client&&<span id={errorId('client')} className="error-text">{say(fieldErrs.client)}</span>}
         {!fieldErrs.client&&<span id="hint-client" className="field-hint">{copy.counterpartyHint}</span>}
       </div>
       <div className="field-stack">
         <label>{copy.email} <span className="quiet">· {L('optional')}</span><input type="email" maxLength={254} autoComplete="off" placeholder={copy.emailPlaceholder} value={clientEmail} aria-invalid={emailShown} aria-describedby={describedBy(emailShown&&errorId('client_email'),!emailShown&&'hint-client-email')} onBlur={()=>setEmailTouched(true)} onChange={e=>{setClientEmail(e.target.value);setSendFallback(null);}}/>{emailShown&&<span id={errorId('client_email')} className="error-text">{L('Enter a full address like name@example.com, or leave it empty.')}</span>}</label>
         {!emailShown&&<span id="hint-client-email" className="fine block flush">{copy.emailHint}{otpChannels.includes('email')?' '+L('They confirm their yes with a 6-digit code sent here, so the record shows it was them.'):''}</span>}
       </div>
     </div>
     {active&&clientEmail.trim().toLowerCase()!==savedEmail&&<p className="fine pull-up">{L('Not saved yet.')} <button type="button" className="help-link" disabled={busy} onClick={saveEmail}>{L('Save email')}</button> ({L('no new version needed')})</p>}
      {/* Compact Ways to start: 1-row quick actions + modern universal starters + expandable business templates */}
     <details className="disclosure section-gap start-options" open={!startedEditing||undefined}><summary>{L('Ways to start')} <span className="quiet">· {L('from a chat, a few questions or a template')}</span></summary>
      <div className="start-compact">
        <div className="start-quick-bar">
          {ai.enabled ? (
            <details className="ai-draft inline-ai-draft"><summary>{L('Draft from a brief with AI')}</summary><p className="fine">{L('Describe the project in a few sentences. {ai} drafts a scope into the editor; nothing is saved or sent.',{ai:providerName(ai.provider)})}</p><AiQuality ai={ai} value={aiQuality} onChange={setAiQuality}/><label>{L('Project brief')}<textarea rows={3} maxLength={4000} placeholder={L('e.g. Five-page website for a dental clinic, in two languages, with a booking form, live in six weeks')} value={brief} onChange={e=>setBrief(e.target.value)}/></label><button className="secondary" disabled={busy||brief.trim().length<20||!signedIn} onClick={draftWithAi}>{busy?L('Drafting…'):L('Draft with AI')}</button></details>
          ) : advisorOn && (
            <button type="button" className="secondary events-compact-btn" onClick={openAiDrafter}><Sparkles size={13} aria-hidden="true"/>{L('Draft with AI Advisor')}</button>
          )}
          <button type="button" className="primary events-compact-btn" onClick={()=>setGuidedOpen('chat')}><MessageSquareText size={13} aria-hidden="true"/>{strings.chat.button}</button>
          <button type="button" className="secondary events-compact-btn" onClick={()=>setGuidedOpen('form')}><Zap size={13} aria-hidden="true"/>{strings.editor.quickFillBtn}</button>
          <Link className="secondary events-compact-btn" href="/check"><ShieldCheck size={13} aria-hidden="true"/>{L('Scan a quote')}</Link>
          <button type="button" className="link-button start-import-btn" onClick={()=>{setImportOpen(true);setImportError('');}}>{L('Import JSON…')}</button>
        </div>
        <div className="start-templates-block">
          <div className="start-templates-head">
            <span className="eyebrow flush">{L('Everyday deals')}</span>
            <button type="button" className="link-button" onClick={()=>setShowMoreTemplates(v=>!v)}>
              {showMoreTemplates ? L('Hide business templates') : L('Business & saved templates ({n})', {n: library.length})}
            </button>
          </div>
          <div className="actions template-list">
            {QUICK_UNIVERSAL_STARTERS.map(st => (
              <button
                key={st.id}
                type="button"
                className="secondary start-chip-btn"
                disabled={busy}
                onClick={() => {
                  const next = buildUniversalScope({
                    verticalId: st.id,
                    rawText: '',
                    currency: draft.currency,
                    amount: Number(draft.fee) || 0,
                    advancePct: 0,
                    partyName: isSample ? '' : draft.client,
                    yourName: '',
                    subject: isSample ? '' : draft.title,
                    date: localToday(14),
                    enabledSafeguardIds: [],
                  });
                  const before = draft, wasSample = isSample;
                  setDraft(next);
                  setIsSample(false);
                  setNotice(L('{name} added. Fill in the names and the amount; the check below suggests terms worth adding.', {name: L(st.label)}));
                  toast.success(L('{name} added.', {name: L(st.label)}), {action: {label: L('Undo'), onClick: () => { setDraft(before); setIsSample(wasSample); setNotice(''); }}});
                }}
              >
                {L(st.label)}
              </button>
            ))}
          </div>
          {showMoreTemplates && (
            <div className="start-more-templates">
              <div className="actions template-list">
                {library.map(t=><span key={t.id} className="template-chip"><button className="secondary start-chip-btn" disabled={busy} onClick={()=>pickTemplate(t.id)}>{t.builtin?say(t.name):t.name}{!t.builtin&&<span className="quiet"> · {L('yours')}</span>}</button>{!t.builtin&&<button type="button" className="icon" aria-label={L('Delete template {name}',{name:t.name})} disabled={busy} onClick={()=>deleteTemplate(t)}><X size={14} aria-hidden="true"/></button>}</span>)}
              </div>
              {signedIn&&<div className="actions gap-top">{tplOpen?<><input aria-label={L('Template name')} autoFocus maxLength={80} placeholder={fromTemplate&&!fromTemplate.builtin?fromTemplate.name:L('Template name')} value={tplName} onChange={e=>setTplName(e.target.value)}/><button className="secondary" disabled={busy||tplName.trim().length<2} onClick={()=>saveTemplate(false)}>{L('Save as new template')}</button>{fromTemplate&&!fromTemplate.builtin&&<button className="secondary" disabled={busy} onClick={()=>saveTemplate(true)}>{L('Update “{name}”',{name:fromTemplate.name})}</button>}<button className="help-link" onClick={()=>{setTplOpen(false);requestAnimationFrame(()=>document.getElementById('tpl-open')?.focus());}}>{L('Cancel')}</button></>:<button id="tpl-open" className="help-link" onClick={()=>{setTplOpen(true);setTplName('');}}>{L('Save this draft as a template')}</button>}</div>}
            </div>
          )}
        </div>
      </div>
     </details>
     <ItemsEditor firstLine items={itemsOf(draft)} currency={draft.currency} onChange={setItems} errorRef={fieldErrs.deliverables?errorId('deliverables'):undefined} copy={own}/>{fieldErrs.deliverables&&<p id={errorId('deliverables')} className="error-text">{say(fieldErrs.deliverables)}</p>}
     <div className="two-col"><div className="field-stack"><label>{copy.fee}<input data-scope-field="fee" type="number" min={0} max={10000000000} step={amountStep(draft.currency)} inputMode="decimal" value={Number.isFinite(draft.fee)?draft.fee:''} onChange={e=>field('fee',badNumber(e.target)?Infinity:e.target.valueAsNumber)} aria-invalid={!!feeError} aria-describedby={describedBy(feeError&&errorId('fee'),!problems.fee&&!feeProblem&&fees.message&&'fee-note')}/></label>{/* B-3/#30: the error and the item-total note sit outside the label, so the field's name stays clean; they reach screen readers through aria-describedby. */}{feeError&&<span id={errorId('fee')} className="error-text">{say(feeError)}</span>}{!problems.fee&&!feeProblem&&fees.message&&<p className="warn-text fee-status"><span id="fee-note" role="status">{say(fees.message)}</span>{fees.status!=='partial'&&<> <button type="button" className="help-link" onClick={()=>field('fee',fees.item_total)}>{L('Use itemised total')}</button></>}</p>}</div><div className="field-stack"><label>{L('Currency')}</label><Select value={draft.currency} onValueChange={v=>field('currency',v as Scope['currency'])}><SelectTrigger aria-label={L('Currency')} className="w-full"><SelectValue/></SelectTrigger><SelectContent>{currencyList.map(x=><SelectItem key={x.code} value={x.code} disabled={!!keeps&&x.code!==keeps}>{x.code} · {currency(x)}</SelectItem>)}</SelectContent></Select>{keeps&&<p className={draft.currency===keeps?'fine':'error-text'} data-testid="currency-fixed">{L('Money is already recorded in {code}, so new versions stay in {code}.',{code:keeps})}</p>}</div></div>
     <div className="two-col"><label>{copy.revisions}<input data-scope-field="revisions" type="number" min={0} max={50} inputMode="numeric" value={Number.isNaN(draft.revisions)?'':draft.revisions} step={1} onChange={e=>field('revisions',clampNumber(Math.round(e.target.valueAsNumber),0,50))} aria-invalid={!!problems.revisions} aria-describedby={describedBy(problems.revisions&&errorId('revisions'))}/>{problems.revisions&&<span id={errorId('revisions')} className="error-text">{say(problems.revisions)}</span>}</label><label>{copy.due}<input data-scope-field="due" type="date" value={draft.due} onChange={e=>{const v=e.target.value;if(v===''||/^\d{4}-\d{2}-\d{2}$/.test(v))field('due',v);}}/></label></div>
     <details id="money-terms-disclosure" className="disclosure"><summary>{L('Tax, deposit, schedule & payment terms')} <span className="quiet">· {moneySummary?moneySummary.split(' · ').map(x=>say(x)).join(' · '):L('optional')}</span></summary>
      <label>{L('Who pays')}<select data-scope-field="payer" value={draft.payer??''} onChange={e=>optional('payer',e.target.value==='sender'?'sender':undefined)}><option value="">{L('They pay me (I do the work)')}</option><option value="sender">{L('I pay them (I am hiring, renting or buying)')}</option></select></label>
      <div className="two-col"><label>{L('Tax name')} <span className="quiet">· {L('e.g. {x}',{x:place.tax})}</span><input data-scope-field="tax_label" maxLength={24} placeholder={place.tax} value={draft.tax_label??''} onChange={e=>optional('tax_label',e.target.value)}/></label><label>{L('Tax rate (%)')} <span className="quiet">· {L('added to the fee')}</span><input type="number" min={0} max={100} step="0.01" inputMode="decimal" placeholder={L('none')} value={draft.tax_pct??''} onChange={e=>optional('tax_pct',e.target.value===''?undefined:clampNumber(e.target.valueAsNumber,0,100))}/></label></div>
      <div className="two-col"><label>{L('Deposit (%)')} <span className="quiet">· {draft.payer==='sender'?L('due on signature; you pay it'):L('due on signature; the client can pay it online when online payment is set up')}</span><input type="number" min={0} max={100} step="1" inputMode="numeric" placeholder={L('none')} value={draft.deposit_pct??''} aria-invalid={depositConflict||undefined} aria-describedby={depositConflict?'deposit-conflict':undefined} onChange={e=>optional('deposit_pct',e.target.value===''?undefined:clampNumber(e.target.valueAsNumber,0,100))}/></label><label>{L('Payment terms')}<input data-scope-field="payment_terms" maxLength={500} placeholder={L('e.g. Balance in 15 days')} value={draft.payment_terms??''} onChange={e=>optional('payment_terms',e.target.value)}/></label></div>
      {depositConflict&&<div id="deposit-conflict" className="muted-box warn-box" data-testid="deposit-conflict"><p className="error-text">{say(DEPOSIT_SCHEDULE_CONFLICT)}</p><div className="actions gap-top"><button type="button" className="secondary" onClick={()=>optional('deposit_pct',undefined)}>{L('Clear deposit')}</button></div></div>}
      <MilestonesEditor scope={draft} onChange={m=>optional('milestones',m)}/>{fieldErrs.milestones&&fieldErrs.milestones!==DEPOSIT_SCHEDULE_CONFLICT&&<p id={errorId('milestones')} className="error-text">{say(fieldErrs.milestones)}</p>}
      <FxEditor scope={draft} onChange={fx=>optional('fx',fx)}/>
      <RevisionBankEditor scope={draft} onChange={b=>optional('revision_bank',b)}/>
      {/* WS-09 mount (WS-03 slot): TDS the client will deduct, an explicit input, never defaulted. Renders nothing until WS-03 lands. */}
      {(place.india||draft.currency==='INR'||!!draft.tds)&&<TdsField value={draft.tds??null} disabled={busy} onChange={(v:{section_2025:string;legacy_label?:string|null;rate_pct:number}|null)=>{type T=NonNullable<Scope['tds']>;setDraft(x=>{const n={...x};if(v)n.tds={section_2025:v.section_2025 as T['section_2025'],legacy_label:(v.legacy_label??null) as T['legacy_label'],rate_pct:v.rate_pct,base:'taxable_value'};else delete n.tds;return n;});setIsSample(false);}}/>}
     </details>
     {/* X1: exclusions and working terms side by side (top-aligned so resizing one textarea never shifts the other). */}
     <div className="two-col terms-pair"><label>{copy.exclusions}<textarea data-scope-field="exclusions" maxLength={3000} rows={3} placeholder={copy.exclusionsPlaceholder} value={draft.exclusions} onChange={e=>field('exclusions',e.target.value)}/></label><label>{copy.notes}<textarea data-scope-field="notes" maxLength={3000} rows={3} placeholder={copy.notesPlaceholder} value={draft.notes} onChange={e=>field('notes',e.target.value)}/></label></div>
     <label className="section-gap">{L('Language of your client’s page')} <span className="quiet">· {L('buttons, labels and emails; your own words stay as you write them')}</span><select className="lang-names" data-scope-field="language" value={draft.language??''} onChange={e=>field('language',(e.target.value||undefined) as Scope['language'])}><option value="">{L('Your client’s browser decides')}</option>{LANGS.map(l=><option key={l} value={l} lang={l}>{LANG_NAMES[l]}</option>)}</select></label>
     <ClientInputsEditor inputs={draft.client_inputs??[]} onChange={client_inputs=>{setDraft(x=>({...x,client_inputs}));setIsSample(false);setNotice('');}} copy={own}/>
     <LintPanel
       scope={preview}
       onApply={(next, summary)=>{
         setDraft(x=>({
           ...x,
           items: next.items,
           deliverables: next.deliverables,
           notes: next.notes,
           exclusions: next.exclusions,
           fee: next.fee,
           client_inputs: next.client_inputs,
           ...(next.payment_terms !== undefined ? {payment_terms: next.payment_terms} : {}),
           ...(next.tax_label !== undefined ? {tax_label: next.tax_label} : {}),
         }));
         setIsSample(false);
         setNotice(summary ? L('{done} Read it once more before saving.', {done: say(summary)}) : L('Suggestion applied. Read the sentence once more before saving.'));
       }}
       onFocusField={focusScopeField}
     />
     {supersede&&<div className="muted-box warn-box" role="alert"><p><strong>{L('This replaces an approved agreement.')}</strong> {L('Version {v} has {n} on its record (approved change orders, revision rounds or delays). Once your client approves the new version, it becomes the agreement and those no longer apply.',{v:supersede.version??active?.version??'',n:supersede.count})}</p>{supersede.months&&<p data-testid="retainer-ends">{L('It ends the monthly retainer: the new price covers everything, including the months already started, and what was paid counts toward it. If months are still unpaid, add them to the new price, or start a new project instead.')}</p>}<div className="actions gap-top"><button className="secondary" disabled={busy} onClick={startFromAgreement}>{L('Start from the current agreement')}</button><button className="primary" disabled={busy} onClick={()=>save(true)}>{L('Save and replace the agreement')}</button><button className="secondary" disabled={busy} onClick={()=>setSupersede(null)}>{L('Cancel')}</button></div></div>}
     {active&&<p className="consequence">{L('Saving a revision creates a new link. Previous contents and decisions stay in history; the old link stops accepting decisions.')}</p>}
     <div className="save-bar"><SaveBarHeight/><div className="actions">{needsAccount?<Link className="primary" href="/auth/sign-up?return_to=%2F%3Fdraft%3D1">{L('Create a free account to get the link')}<ArrowUpRight size={17}/></Link>:<button className="primary" onClick={()=>save()} disabled={busy||!!blockReason} aria-describedby={blockReason?'save-reason':undefined} aria-keyshortcuts="Control+S Meta+S" title={blockReason?say(blockReason):'Ctrl+S / ⌘S'}>{busy?L('Saving…'):active?L('Save new version'):L('Save & create review link')}<ArrowUpRight size={17}/></button>}</div>{needsAccount?<p className="fine">{L('Your draft comes with you. Have an account?')} <Link className="help-link" href="/auth/sign-in?return_to=%2F%3Fdraft%3D1">{L('Sign in')}</Link></p>:blockReason?<p id="save-reason" className="fine" role="note">{say(blockReason)}</p>:<p className="fine kbd-hint">{rich('Press {keys} to save from anywhere in the form.',{keys:<><span className="kbd">Ctrl</span> <span className="kbd">S</span> / <span className="kbd">⌘</span> <span className="kbd">S</span></>})}</p>}{signedIn&&!active&&draftSync&&<p className="fine draft-sync" role="status">{draftSync==='saving'?L('Keeping this draft with your account…'):draftSync==='saved'?L('Draft kept with your account: it is here on any device until you save it.'):L('Could not reach your account. The draft is still on this page; retrying.')}</p>}</div>
     <ContactDirectoryPicker
       open={dirOpen}
       onOpenChange={setDirOpen}
       onSelect={c=>{
         field('client', c.name);
         if (c.email) setClientEmail(c.email);
         if (c.defaultTerms && !draft.notes.trim()) field('notes', c.defaultTerms);
         toast.success(L('Filled in “{name}” from your contacts.', {name: c.name}));
       }}
     />
  </>;
}

export function editorFields(w:Ws){
  return <EditorFieldsView w={w} />;
}

export function scopeStep(w:Ws){return <ScopeStep w={w}/>;}
function ScopeStep({w}:{w:Ws}){const {active,changed,isSample,reviseOpen,setReviseOpen}=w;const fields=editorFields(w),{w:L,rich}=useWork();
  return (<section id="step-scope" className={'editor flow-step'+(!active?' editing':'')} data-state={stepState(w,'scope')} aria-labelledby="h-scope">
      <div className="step-head"><span className="step-num" aria-hidden="true">1</span><h3 id="h-scope">{active?<>{L('Scope')} <span className="quiet">· {L('version {n} is locked',{n:active.version})}</span></>:rich('Set the {scope}',{scope:<em>{L('scope')}</em>})}</h3><span className="tag">{isSample?L('Example'):active?(changed?L('Unsaved edits'):L('Saved')):L('Draft')}</span></div>
      {isSample&&<p className="fine">{L('Example project. Replace these details or start a new scope.')}</p>}
      {active?<details className="disclosure revise" open={reviseOpen} onToggle={e=>setReviseOpen(e.currentTarget.open)}><summary>{changed?L('Continue your revision'):L('Revise the scope')} <span className="quiet">· {L('saves as version {n} with a new link',{n:active.version+1})}</span></summary>
      {fields}
      </details>:<>
      {fields}
      </>}
     </section>
  );
}
