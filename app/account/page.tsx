'use client';
import {PLACES,placeOf,payPlaceholder} from '@/lib/places';
import {payLinks} from '@/lib/pay-links';
import {rememberPlace,usePlace} from '@/app/use-place';
import Link from 'next/link';
import {useEffect,useRef,useState} from 'react';
import QRCode from 'qrcode';
import {EmptyState,Header,Skeleton,api} from '../ui';
import {resolveAccountSaveTarget} from '@/lib/account-shortcut';
import {ContactLink} from '../contact';
import {SectionNav} from '../components/section-nav';
import {stateCodes, stateName} from '@/lib/gst';
import {checkGstin, looksLikeGstin} from '@/lib/gstin';
import {isValidVpa, upiLink, VPA_MESSAGE} from '@/lib/vpa';
import {currencyList} from '@/lib/currency';
import {UDYAM_CATEGORIES, msmedEligible, type Profile} from '@/lib/profile';
import {MODES, MODE_BLURB, MODE_LABEL, modeDefaults, type Mode} from '@/lib/mode-core';
import {BrandSettings} from '@/app/brand-settings';
import TimezoneSelect from '@/app/components/slots/timezone-select';
import PaymentSettings from '@/app/components/slots/payment-settings';
import AnalyticsToggle from './analytics-toggle';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {clearOnlyInThisBrowser,forgetOnSignOut} from '@/lib/private-storage';
import {ACCOUNT_AUTOSAVE_DEBOUNCE_MS, oneSaveAtATime, shouldScheduleAutoSave, type AutoSaveStatus} from '@/lib/account-autosave';
import {useAuth} from '@/lib/auth/client';
type Summary={projects:number;versions:number};
type Settings={context_retention_days:number|null;email_subject:string;email_body:string;default_exclusions:string;default_terms:string;draft_expiry_days:number|null};
/** What bank details usually look like where the owner works. */
type Me={defaults?:{mode:Mode;country?:string|null;timezone:string|null;onboarded:boolean;plan:{id:string;name:string;status:string|null}}};
// LT-20: plain links and buttons only; this page never rewrites history, so Back always leaves it.
export default function Account(){
 const {user:fbUser,loading:authLoading}=useAuth();
 const [summary,setSummary]=useState<Summary|null>(null),[signedOut,setSignedOut]=useState(false),[checking,setChecking]=useState(true);
 const [message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [savingSettings,setSavingSettings]=useState(false),[savingProfile,setSavingProfile]=useState(false);
 const [settingsAuto,setSettingsAuto]=useState<AutoSaveStatus>('idle'),[profileAuto,setProfileAuto]=useState<AutoSaveStatus>('idle');
 // UX-C62: each section keeps its own error, shown next to the control that failed (error is the delete dialog's).
 const [loadError,setLoadError]=useState(''),[modeError,setModeError]=useState(''),[settingsError,setSettingsError]=useState(''),[profileError,setProfileError]=useState(''),[keyError,setKeyError]=useState(''),[keyNote,setKeyNote]=useState('');
 const [confirmOpen,setConfirmOpen]=useState(false),[confirmation,setConfirmation]=useState('');
 const [settings,setSettings]=useState<Settings|null>(null),[serverDefault,setServerDefault]=useState<number|null>(null),[settingsNote,setSettingsNote]=useState('');
 const [profile,setProfile]=useState<Profile|null>(null),[mailOn,setMailOn]=useState(false),[profileNote,setProfileNote]=useState('');
 const [me,setMe]=useState<Me['defaults']|null>(null),[mode,setMode]=useState<Mode>('freelancer'),[modeNote,setModeNote]=useState('');
 const [zone,setZone]=useState(''),[zoneNote,setZoneNote]=useState(''),[zoneError,setZoneError]=useState('');
 const [qr,setQr]=useState<string|null>(null);
 const [audit,setAudit]=useState({from:'',to:'',format:'jsonl'});
 const [wordingDirty,setWordingDirty]=useState(false),[businessDirty,setBusinessDirty]=useState(false);
 const wordingRef=useRef<HTMLElement>(null),businessRef=useRef<HTMLElement>(null);
 const settingsTimerRef=useRef<ReturnType<typeof setTimeout>|null>(null),profileTimerRef=useRef<ReturnType<typeof setTimeout>|null>(null);
 const settingsSeqRef=useRef(0),profileSeqRef=useRef(0);
 const settingsRef=useRef<Settings|null>(null),profileRef=useRef<Profile|null>(null);
 useEffect(()=>{settingsRef.current=settings;},[settings]);
 useEffect(()=>{profileRef.current=profile;},[profile]);
 const fbUid=fbUser?.uid??'';
 useEffect(()=>{
  if(authLoading)return;
  let live=true;
  const load=async()=>{
   if(!live)return;
   setChecking(true);
   setSignedOut(false);
   setLoadError('');
   try{
    const m=await api('/api/me');
    if(!live)return;
    if(!m.signedIn){setSignedOut(true);return;}
    setMe(m.defaults??null);
    if(m.defaults){rememberPlace(m.defaults.country);setMode(m.defaults.mode);setZone(m.defaults.timezone??Intl.DateTimeFormat().resolvedOptions().timeZone??'UTC');}
    const [accRes,stRes,prRes]=await Promise.allSettled([api('/api/account'),api('/api/settings'),api('/api/profile')]);
    if(!live)return;
    if(accRes.status==='fulfilled')setSummary(accRes.value);
    if(stRes.status==='fulfilled'){setSettings(stRes.value.settings);setServerDefault(stRes.value.server_default_retention_days);}
    if(prRes.status==='fulfilled'){setProfile(prRes.value.profile);setMailOn(!!prRes.value.mail_configured);}
   }catch(e){if(live)setLoadError((e as Error).message);}
   finally{if(live)setChecking(false);}
  };
  queueMicrotask(()=>{void load();});
  return()=>{live=false;};
 },[authLoading,fbUid]);
 // LT-17: a live UPI QR preview of the VPA clients will pay.
 const vpa=profile?.upi_vpa??'',link=vpa&&isValidVpa(vpa)?upiLink({vpa,name:profile?.business_name}):null;
 useEffect(()=>{let live=true;if(!link){queueMicrotask(()=>setQr(null));return;}QRCode.toDataURL(link,{margin:1,width:168}).then(u=>{if(live)setQr(u);}).catch(()=>{if(live)setQr(null);});return()=>{live=false;};},[link]);
 const place=usePlace(),india=place.india;
 const rules=modeDefaults(mode);
 const gstinCheck=profile&&profile.tax_id&&(profile.gst_state||looksLikeGstin(profile.tax_id))?checkGstin(profile.tax_id,{state:profile.gst_state&&profile.gst_state!=='96'?profile.gst_state:undefined}):null;
 // UX-C39: say why Save business details is unavailable, next to the button.
 const profileBlock=gstinCheck&&!gstinCheck.ok?'Fix the tax ID above to save.':vpa&&!link?'Fix the UPI ID above to save.':null;
 const clearSettingsTimer=()=>{if(settingsTimerRef.current!==null){clearTimeout(settingsTimerRef.current);settingsTimerRef.current=null;}};
 const clearProfileTimer=()=>{if(profileTimerRef.current!==null){clearTimeout(profileTimerRef.current);profileTimerRef.current=null;}};
 async function putProfile(isAuto:boolean){
  const payload=profileRef.current;
  if(!payload)return;
  clearProfileTimer();
  const seq=++profileSeqRef.current;
  setSavingProfile(true);setProfileAuto('saving');setProfileError('');if(!isAuto)setProfileNote('');
  try{
   const r=await api('/api/profile',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   if(seq===profileSeqRef.current){setProfile(r.profile);setBusinessDirty(false);setProfileAuto('saved');setProfileNote(isAuto?'Business details saved automatically.':'Business details saved. New scopes start with these defaults.');}
  }catch(e){
   if(seq===profileSeqRef.current){setProfileAuto('error');setProfileError((e as Error).message);}
  }finally{setSavingProfile(false);}
 }
 const profileSaves=useRef(oneSaveAtATime());const saveProfile=(isAuto=false)=>profileSaves.current(putProfile,isAuto);
 const setP=<K extends keyof Profile>(k:K,v:Profile[K])=>{profileSeqRef.current++;setBusinessDirty(true);setProfileAuto('pending');setProfileNote('');setProfile(x=>x?{...x,[k]:v}:x);};
 const pctValue=(v:number|null)=>v===null?'':String(v),pctInput=(raw:string)=>raw===''?null:Math.min(100,Math.max(0,Number(raw)));
 // BUG-9: say why the controls are unavailable, right next to them.
 const gate=checking?'Checking your sign-in…':signedOut?'Sign in to use this control.':null;
 async function removeData(){
  if(confirmation!=='DELETE'||busy)return;
  setBusy(true);setError('');
  try{const r=await api('/api/account',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirmation})});clearSettingsTimer();clearProfileTimer();setWordingDirty(false);setBusinessDirty(false);forgetOnSignOut(fbUid||null);await clearOnlyInThisBrowser(fbUid||null);setSummary({projects:0,versions:0});setConfirmation('');setConfirmOpen(false);setMessage('Your ContractLock data has been deleted. Unsent review links and API tokens no longer work. '+(r.message??''));}
  catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 async function putSettings(isAuto:boolean){
  const payload=settingsRef.current;
  if(!payload)return;
  clearSettingsTimer();
  const seq=++settingsSeqRef.current;
  setSavingSettings(true);setSettingsAuto('saving');setSettingsError('');if(!isAuto)setSettingsNote('');
  try{
   const r=await api('/api/settings',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   if(seq===settingsSeqRef.current){
    setSettings(r.settings);setWordingDirty(false);setSettingsAuto('saved');
    const n=r.redacted.versions+r.redacted.entries,x=r.expired_drafts??0;
    setSettingsNote((isAuto?'Saved automatically.':'Settings saved.')+(n?` Network details on ${n} older ${n===1?'record were':'records were'} redacted.`:'')+(x?` ${x} archived draft${x===1?' was':'s were'} deleted.`:''));
   }
  }catch(e){
   if(seq===settingsSeqRef.current){setSettingsAuto('error');setSettingsError((e as Error).message);}
  }finally{setSavingSettings(false);}
 }
 const settingsSaves=useRef(oneSaveAtATime());const saveSettings=(isAuto=false)=>settingsSaves.current(putSettings,isAuto);
 async function saveBoth(){
  if(busy)return;
  clearSettingsTimer();clearProfileTimer();
  await Promise.all([
   settingsRef.current?saveSettings(false):Promise.resolve(),
   profileRef.current&&!profileBlock?saveProfile(false):Promise.resolve(),
  ]);
 }
 // UX-05: wording typed a moment ago is saved first and stays on the page; a new mode only changes how long details are kept.
 async function saveMode(next:Mode){if(busy)return;setBusy(true);setModeError('');setModeNote('');try{if(wordingDirty)await saveSettings(true);const r=await api('/api/workspace/mode',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:next})});setMode(r.mode);setModeNote(`${MODE_LABEL[r.mode as Mode]} mode is on. Every feature is still available under All features.`);const st=await api('/api/settings');setSettings(x=>x?{...x,context_retention_days:st.settings.context_retention_days}:st.settings);}catch(e){setModeError((e as Error).message);}finally{setBusy(false);}}
 // UX-C61: the select goes back to the saved zone if the save fails, and the error shows next to it.
 async function savePlace(code:string){const before=place.code;rememberPlace(code);setZoneError('');try{await api('/api/workspace/account',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({country:code})});setZoneNote(`Country saved: ${placeOf(code).name}.`);}catch(e){rememberPlace(before);setZoneError((e as Error).message);}}
 async function saveZone(z:string){const prev=zone;setZone(z);setZoneNote('');setZoneError('');try{await api('/api/workspace/account',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({timezone:z})});setZoneNote(`New projects start in ${z.replace(/_/g,' ')}.`);}catch(e){setZone(prev);setZoneError((e as Error).message);}}
 const set=<K extends keyof Settings>(k:K,v:Settings[K])=>{settingsSeqRef.current++;setWordingDirty(true);setSettingsAuto('pending');setSettingsNote('');setSettings(x=>x?{...x,[k]:v}:x);};
 const retentionChoices=[30,90,180,365,730,1825,3650].filter(d=>d>=rules.retention_range[0]&&d<=rules.retention_range[1]);
 // Debounced 2-second auto-save for 'Your wording' (settings)
 const saveSettingsRef=useRef(saveSettings);
 useEffect(()=>{saveSettingsRef.current=saveSettings;});
 useEffect(()=>{
  clearSettingsTimer();
  if(!shouldScheduleAutoSave({dirty:wordingDirty,hasData:!!settings,signedOut,checking}))return;
  settingsTimerRef.current=setTimeout(()=>{
   settingsTimerRef.current=null;
   void saveSettingsRef.current(true);
  },ACCOUNT_AUTOSAVE_DEBOUNCE_MS);
  return clearSettingsTimer;
 },[wordingDirty,settings,signedOut,checking]);
 // Debounced 2-second auto-save for 'Business details' (profile)
 const saveProfileRef=useRef(saveProfile);
 useEffect(()=>{saveProfileRef.current=saveProfile;});
 useEffect(()=>{
  clearProfileTimer();
  if(!shouldScheduleAutoSave({dirty:businessDirty,hasData:!!profile,signedOut,checking,blocked:!!profileBlock}))return;
  profileTimerRef.current=setTimeout(()=>{
   profileTimerRef.current=null;
   void saveProfileRef.current(true);
  },ACCOUNT_AUTOSAVE_DEBOUNCE_MS);
  return clearProfileTimer;
 },[businessDirty,profile,signedOut,checking,profileBlock]);
 // UX-05: leaving within those 2 seconds still saves; what cannot be saved (an ID to fix, a failed save) is asked about first.
 const unsavedRef=useRef({wording:false,business:false,ask:false});
 useEffect(()=>{unsavedRef.current={wording:wordingDirty&&!signedOut,business:businessDirty&&!signedOut&&!profileBlock,ask:!signedOut&&(businessDirty&&(!!profileBlock||profileAuto==='error')||wordingDirty&&settingsAuto==='error')};});
 useEffect(()=>{
  const put=(path:string,body:unknown)=>{api(path,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),keepalive:true}).catch(()=>{/* the page is gone */});};
  const flush=()=>{const u=unsavedRef.current;if(u.wording&&settingsRef.current)put('/api/settings',settingsRef.current);if(u.business&&profileRef.current)put('/api/profile',profileRef.current);};
  const ask=(e:BeforeUnloadEvent)=>{if(unsavedRef.current.ask)e.preventDefault();};
  window.addEventListener('pagehide',flush);window.addEventListener('beforeunload',ask);
  return()=>{window.removeEventListener('pagehide',flush);window.removeEventListener('beforeunload',ask);flush();};
 },[]);
 const shortcutRef=useRef<()=>void>(() => {});
 useEffect(()=>{
  shortcutRef.current=()=>{
   if(confirmOpen||checking||signedOut||busy)return;
   const active=document.activeElement;
   const target=resolveAccountSaveTarget({
    inWording:!!(active&&wordingRef.current?.contains(active)),
    inBusiness:!!(active&&businessRef.current?.contains(active)),
    wordingDirty,
    businessDirty,
    hasSettings:!!settings,
    hasProfile:!!profile,
    profileBlocked:!!profileBlock,
   });
   if(target==='settings')void saveSettings();
   else if(target==='profile')void saveProfile();
   else if(target==='both')void saveBoth();
  };
 });
 useEffect(()=>{
  const onKey=(e:KeyboardEvent)=>{
   if(!(e.metaKey||e.ctrlKey)||e.altKey||e.key.toLowerCase()!=='s')return;
   if(!wordingRef.current&&!businessRef.current)return;
   e.preventDefault();
   shortcutRef.current();
  };
  window.addEventListener('keydown',onKey);
  return()=>window.removeEventListener('keydown',onKey);
 },[]);
 const auditHref=`/api/audit/export?format=${audit.format}${audit.from?`&from=${audit.from}`:''}${audit.to?`&to=${audit.to}`:''}`;
 return <><Header/><main id="content" tabIndex={-1} className="review-shell policy"><section className="editor">
  <h1>Settings</h1>
  {loadError&&<p className="error" role="alert">Couldn’t load your account: {loadError}</p>}
  {/* UX-C24: one placeholder while sign-in and settings load, then the sections arrive together (no jumps). */}
  {checking?<div className="account-loading"><Skeleton cards={3} lines={4} label="Loading your settings…"/></div>:<>
  {signedOut&&<EmptyState title="Sign in to see your settings" action={<Link className="primary" href="/auth/sign-in?return_to=%2Faccount">Sign in</Link>}/>}
  {me&&!me.onboarded&&<p className="muted-box">Your business details are not filled in yet. <Link className="help-link" href="/onboarding">Fill them in</Link></p>}
  {me&&<p className="fine" aria-label="Plan and mode"><Link className="help-link" href="/plans">Plan: <strong data-testid="plan-badge">{me.plan.name}</strong></Link> · Mode: <strong>{MODE_LABEL[mode]}</strong> · <Link className="help-link" href="/account/features">All features</Link></p>}
  {me&&<SectionNav refreshKey={`${mode}|${!!settings}|${signedOut}`}/>}
  {me&&<section aria-labelledby="h-mode"><h2 id="h-mode">Workspace mode</h2><p className="fine">A mode changes the defaults, the order of sections and the wording. It never hides a feature: everything stays under <Link className="help-link" href="/account/features">All features</Link>. A project can keep its own mode.</p>
   <fieldset><legend className="sr-only">Workspace mode</legend>{MODES.map(m=><label key={m} className="radio-row"><input type="radio" name="mode" value={m} checked={mode===m} disabled={busy} onChange={()=>void saveMode(m)}/> <strong>{MODE_LABEL[m]}</strong> <span className="quiet">· {MODE_BLURB[m]}</span></label>)}</fieldset>
   {modeNote&&<p role="status" className="fine">{modeNote}</p>}{modeError&&<p role="alert" className="error-text">Couldn’t change the mode: {modeError}</p>}
   {mode==='enterprise'&&<div className="muted-box section-gap"><strong>Enterprise policies</strong><ul className="bullets"><li>A retention policy is required (30 to 3650 days).</li><li>Legal hold is set by the account admin; deletion is blocked while any hold is on.</li><li>Countersign roles are on by default, and one-time codes are required for new projects.</li><li>The signed <a className="help-link" href="#h-audit">audit export</a> is first in your list.</li></ul><p className="fine">{rules.data_residency_note}</p></div>}
  </section>}
  {me&&<section aria-labelledby="h-timezone"><h2 id="h-timezone">Where you work</h2><label>Country<select value={place.code} onChange={e=>void savePlace(e.target.value)}>{PLACES.map(p=><option key={p.code} value={p.code}>{p.name}</option>)}</select></label><p className="fine">Your country sets the names of taxes and tax numbers you see here, and hides tools that only apply elsewhere. It never sets a tax rate.</p><p className="fine">New projects start in this time zone; each project can change it. Receipts show times in it.</p><TimezoneSelect value={zone} onChange={z=>void saveZone(z)} label="Account time zone" accountZone={me.timezone}/>{zoneNote&&<p role="status" className="fine">{zoneNote}</p>}{zoneError&&<p role="alert" className="error-text">Couldn’t save that: {zoneError}</p>}</section>}
  {settings&&<section ref={wordingRef} aria-labelledby="h-wording"><h2 id="h-wording">Your wording</h2><p className="fine">Used instead of ContractLock’s defaults. In the email you can use {'{client}'}, {'{title}'}, {'{version}'} and {'{link}'}; the body must include {'{link}'}.</p><label>“Send for signature” subject<input maxLength={200} placeholder="Please review and approve: {title} (version {version})" value={settings.email_subject} onChange={e=>set('email_subject',e.target.value)}/></label><label>“Send for signature” message<textarea rows={5} maxLength={4000} placeholder={'Hi {client},\n\nThe scope for {title} is ready: {link}'} value={settings.email_body} onChange={e=>set('email_body',e.target.value)}/></label><label>Default “Outside this scope” text for new drafts<textarea rows={2} maxLength={3000} value={settings.default_exclusions} onChange={e=>set('default_exclusions',e.target.value)}/></label><label>Default working terms for new drafts<textarea rows={3} maxLength={3000} value={settings.default_terms} onChange={e=>set('default_terms',e.target.value)}/></label>
  <h2 id="h-retention">Client data retention</h2><p>When a client decides, ContractLock records the network address and browser it came from. Choose how long to keep them; afterwards they are replaced with “redacted”. The signed decision, its fingerprint and signature are never changed. Clients see this period on their review page.</p><label>Keep client network details<select value={settings.context_retention_days??''} onChange={e=>set('context_retention_days',e.target.value===''?null:Number(e.target.value))}>{!rules.retention_required&&<option value="">{serverDefault?`Server default (${serverDefault} days)`:'Until I delete the project'}</option>}{settings.context_retention_days!==null&&!retentionChoices.includes(settings.context_retention_days)&&<option value={settings.context_retention_days}>{settings.context_retention_days} days</option>}{retentionChoices.map(d=><option key={d} value={d}>{d} days</option>)}</select></label>{rules.retention_required&&<p className="fine">Enterprise mode requires a retention policy.</p>}<p className="fine">A project can keep its own period, or be put on legal hold so nothing on it is redacted or deleted: open the project, then <strong>Project settings → Retention</strong>.</p>
  <label>Delete archived drafts<select value={settings.draft_expiry_days??''} onChange={e=>set('draft_expiry_days',e.target.value===''?null:Number(e.target.value))}><option value="">Never: keep them until I delete them</option>{[30,90,180,365].map(d=><option key={d} value={d}>{d} days after archiving</option>)}</select></label><p className="fine">Only archived projects that never got a client decision or ledger entry are deleted, and never one on legal hold. Anything a client signed is kept.</p>
   <div className="actions section-gap"><button className="primary" disabled={busy||savingSettings} aria-keyshortcuts="Control+S Meta+S" title="Ctrl+S / ⌘S" onClick={()=>void saveSettings(false)}>{savingSettings?'Saving…':'Save settings'}</button><span className="fine flush kbd-hint">auto-saves 2s after typing · or <span className="kbd">Ctrl</span> <span className="kbd">S</span></span>{settingsAuto==='pending'&&!savingSettings&&<p role="status" className="fine flush">Auto-saving in 2s…</p>}{settingsAuto==='saving'&&<p role="status" className="fine flush">Auto-saving…</p>}{settingsNote&&settingsAuto!=='pending'&&settingsAuto!=='saving'&&<p role="status" className="fine flush">{settingsNote}</p>}</div>{settingsError&&<p className="error" role="alert">Couldn’t save settings: {settingsError}</p>}
  <h2 id="h-legal-hold">Legal hold</h2><p className="fine">For a dispute or a legal request, put a project on hold from <strong>Project settings → Retention</strong>{mode==='enterprise'?' (account admin)':''}. While a hold is on, nothing on it is redacted or deleted, and this account cannot be deleted.</p></section>}
  {profile&&<section ref={businessRef} aria-labelledby="h-business"><h2 id="h-business">Business details</h2><p className="fine">Printed as the seller on your invoices. Only you and the clients you send invoices to see them.</p>
   <div className="two-col"><label>Business or trading name<input maxLength={120} placeholder="e.g. Ada Studio" value={profile.business_name} onChange={e=>setP('business_name',e.target.value)}/></label><div><label htmlFor="tax-id" className="label-for">Tax ID <span className="quiet">· optional{place.code==='OTHER'?'':`, e.g. ${place.tax_id}`}</span></label><input id="tax-id" maxLength={40} value={profile.tax_id} aria-invalid={gstinCheck&&!gstinCheck.ok?true:undefined} aria-describedby={gstinCheck&&!gstinCheck.ok?'tax-id-error':undefined} onChange={e=>setP('tax_id',e.target.value.toUpperCase())}/>{gstinCheck&&!gstinCheck.ok&&<span id="tax-id-error" className="error-text">{gstinCheck.message}</span>}{gstinCheck?.ok&&<span className="fine block">Valid GSTIN · {stateName(gstinCheck.state)}</span>}</div></div>
   <label>Address <span className="quiet">· optional</span><textarea rows={2} maxLength={500} value={profile.business_address} onChange={e=>setP('business_address',e.target.value)}/></label>
   {(india||!!vpa)&&<div className="two-col"><div><label htmlFor="upi-vpa">UPI ID <span className="quiet">· clients can pay you directly</span></label><input id="upi-vpa" maxLength={320} placeholder="yourname@okbank" value={profile.upi_vpa} aria-invalid={vpa&&!link?true:undefined} aria-describedby="upi-hint" onChange={e=>setP('upi_vpa',e.target.value.trim())}/><span id="upi-hint" className={vpa&&!link?'error-text':'fine block'}>{vpa&&!link?VPA_MESSAGE:'Shown to clients as a UPI QR code and a pay link.'}</span></div>{qr&&<figure><img src={qr} width={168} height={168} alt={`UPI QR code to pay ${vpa}`}/><figcaption className="fine">Preview: scans as {vpa}</figcaption></figure>}</div>}
   <label>How clients pay you <span className="quiet">· shown to clients who owe you, and printed on invoices</span><textarea rows={3} maxLength={500} aria-describedby="pay-hint" placeholder={payPlaceholder(place.code)} value={profile.payment_details} onChange={e=>setP('payment_details',e.target.value)}/></label><p id="pay-hint" className="fine">{payLinks(profile.payment_details).length>0?`Your ${payLinks(profile.payment_details).map(l=>l.site).join(' and ')} link becomes a pay button on your client’s page.`:'Bank details, or a payment link such as PayPal, Wise, Revolut or Stripe. A link becomes a pay button on your client’s page.'}</p>
   {(india||!!(profile.gst_state||profile.sac_code||profile.lut_arn))&&<details className="disclosure" open={!!(profile.gst_state||profile.sac_code||profile.lut_arn)||undefined}><summary>GST tax invoices (India) <span className="quiet">· {profile.gst_state?`registered in ${stateName(profile.gst_state)}`:'optional'}</span></summary>
    <p className="fine">With your GSTIN as the tax ID and a tax named GST on the scope, invoices are issued as tax invoices: SAC, place of supply and CGST + SGST within your state or IGST across states. Needs CA review.</p>
    <div className="three-col"><label>Registered in<select value={profile.gst_state||(gstinCheck?.ok?gstinCheck.state:'')} onChange={e=>setP('gst_state',e.target.value)}><option value="">Not registered</option>{stateCodes.filter(c=>c!=='96').map(c=><option key={c} value={c}>{c} · {stateName(c)}</option>)}</select></label><label>SAC code <span className="quiet">· e.g. 998391</span><input maxLength={8} inputMode="numeric" value={profile.sac_code} onChange={e=>setP('sac_code',e.target.value)}/></label><label>Export LUT ARN <span className="quiet">· optional</span><input maxLength={40} value={profile.lut_arn} onChange={e=>setP('lut_arn',e.target.value)}/></label></div>
   </details>}
   {(india||!!profile.udyam_number)&&<details className="disclosure" open={!!profile.udyam_number||undefined}><summary>Udyam (MSME) registration <span className="quiet">· {profile.udyam_number?profile.udyam_number:'optional'}</span></summary>
    <p className="fine">Micro and small enterprises registered on Udyam can put MSMED Act payment terms (45 days, interest at three times the RBI bank rate) on scopes for business clients.{msmedEligible(profile)?' Your registration qualifies.':''} Needs CA review.</p>
    <div className="three-col"><label>Udyam number<input maxLength={19} placeholder="UDYAM-TN-02-0012345" value={profile.udyam_number} onChange={e=>setP('udyam_number',e.target.value.toUpperCase())}/></label><label>Registration date<input type="date" value={profile.udyam_date} onChange={e=>setP('udyam_date',e.target.value)}/></label><label>Category<select value={profile.udyam_category} onChange={e=>setP('udyam_category',e.target.value as Profile['udyam_category'])}><option value="">Not registered</option>{UDYAM_CATEGORIES.map(c=><option key={c} value={c}>{c[0].toUpperCase()+c.slice(1)}</option>)}</select></label></div>
   </details>}
   <label>Invoice number prefix<input maxLength={12} placeholder="INV-" value={profile.invoice_prefix} onChange={e=>setP('invoice_prefix',e.target.value)}/><span className="fine block">Invoices are numbered in order with no gaps: {(profile.invoice_prefix||'INV-')}0001, {(profile.invoice_prefix||'INV-')}0002…</span></label>
   <h2 id="h-defaults">Defaults for new scopes</h2><p className="fine">Pre-filled when you start a new scope; you can change them on each scope. Templates and existing scopes are not changed.</p>
   <div className="two-col"><label>Currency<select value={profile.default_currency} onChange={e=>setP('default_currency',e.target.value as Profile['default_currency'])}><option value="">Your country’s ({place.currency})</option>{currencyList.map(c=><option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}</select></label><label>Deposit on signature (%)<input type="number" min={0} max={100} step="any" inputMode="decimal" value={pctValue(profile.default_deposit_pct)} onChange={e=>setP('default_deposit_pct',pctInput(e.target.value))}/></label></div>
   <div className="two-col"><label>Tax name<input maxLength={24} placeholder={`e.g. ${place.tax}`} value={profile.default_tax_label} onChange={e=>setP('default_tax_label',e.target.value)}/></label><label>Tax rate (%)<input type="number" min={0} max={100} step="any" inputMode="decimal" value={pctValue(profile.default_tax_pct)} onChange={e=>setP('default_tax_pct',pctInput(e.target.value))}/></label></div>
   <label>Payment terms<input maxLength={500} placeholder="e.g. Balance within 15 days of delivery" value={profile.default_payment_terms} onChange={e=>setP('default_payment_terms',e.target.value)}/></label>
   <h2 id="h-reminders">Automatic reminders</h2><p className="fine">ContractLock can email your client a short reminder when a scope has waited this long without a decision. It uses the same rules as the Send a reminder button: at most one email a day and three reminders per version. Only projects with a client email get them.{!mailOn&&' Email delivery is not set up on this server yet, so nothing is sent until it is.'}</p>
   <label>Remind clients automatically<select value={profile.auto_remind_days??''} onChange={e=>setP('auto_remind_days',e.target.value===''?null:Number(e.target.value) as Profile['auto_remind_days'])}><option value="">Off: I send reminders myself</option>{[3,5,7,14].map(d=><option key={d} value={d}>After {d} days without a decision</option>)}</select></label>
   <div className="actions section-gap"><button className="primary" disabled={busy||savingProfile||!!profileBlock} aria-describedby={profileBlock?'profile-block':undefined} aria-keyshortcuts="Control+S Meta+S" title="Ctrl+S / ⌘S" onClick={()=>void saveProfile(false)}>{savingProfile?'Saving…':'Save business details'}</button><span className="fine flush kbd-hint">auto-saves 2s after typing · or <span className="kbd">Ctrl</span> <span className="kbd">S</span></span>{profileAuto==='pending'&&!savingProfile&&!profileBlock&&<p role="status" className="fine flush">Auto-saving in 2s…</p>}{profileAuto==='saving'&&<p role="status" className="fine flush">Auto-saving…</p>}{profileNote&&profileAuto!=='pending'&&profileAuto!=='saving'&&<p role="status" className="fine flush">{profileNote}</p>}{profileBlock&&<p id="profile-block" className="fine save-reason">{profileBlock}</p>}</div>{profileError&&<p className="error" role="alert">Couldn’t save business details: {profileError}</p>}</section>}
  {profile&&<section aria-labelledby="h-payments"><h2 id="h-payments">Payments</h2><PaymentSettings/></section>}
  {profile&&<BrandSettings/>}
  {me&&<AnalyticsToggle/>}
  {me&&<section aria-labelledby="h-audit"><h2 id="h-audit">Audit export</h2><p className="fine">A signed file (JSONL, CSV, or PDF report) with every decision, ledger entry, countersignature, contact change, review-link open and admin event in a date range, with each project’s head hash, retention and legal-hold state. Each decision links to its public check. Only the account admin can download it.</p>
   <div className="three-col"><label>From<input type="date" value={audit.from} onChange={e=>setAudit(a=>({...a,from:e.target.value}))}/></label><label>To<input type="date" value={audit.to} onChange={e=>setAudit(a=>({...a,to:e.target.value}))}/></label><label>Format<select value={audit.format} onChange={e=>setAudit(a=>({...a,format:e.target.value}))}><option value="jsonl">Signed JSONL</option><option value="csv">CSV</option><option value="pdf">PDF report</option></select></label></div>
   <div className="actions section-gap"><a className="secondary" href={auditHref} download>Download audit export</a></div></section>}
  </>}
  <h2 id="h-data">Your records</h2>
  <p>Export any project with every version and ledger entry from its page (<strong>Project settings → Export project JSON</strong>). The export includes private scope content and review links; store it securely.</p>
  <p>Review links are revoked or replaced from the project’s <strong>Approval</strong> step. Revoking blocks access and new decisions; earlier decisions stay in your private history.</p>
  <h2 id="h-api">API access</h2><p>Tokens expire after 30 days. Revoking your token disconnects every integration using it. Create one from <Link className="help-link" href="/connect">Connect</Link>.</p>
  <button className="secondary section-gap" disabled={busy||!summary} aria-describedby={gate?'gate-key':undefined} onClick={async()=>{setBusy(true);setKeyError('');setKeyNote('');try{await api('/api/key',{method:'DELETE'});setKeyNote('API token revoked.');}catch(e){setKeyError((e as Error).message);}finally{setBusy(false);}}}>Revoke API token</button>{gate&&<p id="gate-key" className="fine">{gate} {signedOut&&<Link className="help-link" href="/auth/sign-in?return_to=%2Faccount">Sign in</Link>}</p>}{keyNote&&<p role="status" className="fine">{keyNote}</p>}{keyError&&<p className="error" role="alert">Couldn’t revoke the token: {keyError}</p>}
  <div className="danger-zone section-gap"><h2 id="h-delete">Delete your ContractLock data</h2>
  <p>Removes your business details, settings, templates, drafts, unsent versions, API tokens and every project that never got a client decision, payment or invoice.</p>
  <p><strong>Your clients keep their records.</strong> Projects your clients approved, paid or were invoiced for stay readable through their review links, read-only, for 8 years (the GST record period; it can change after CA review), with a notice that you closed your account. Then they are deleted. Nothing new can be recorded on them.</p>
  {summary&&<p className="quiet">{summary.projects} {summary.projects===1?'project':'projects'} · {summary.versions} saved {summary.versions===1?'version':'versions'}</p>}
  <p>We also try to delete your login. If the sign-in service does not allow it, your login stays and you can sign in to start fresh; we tell you which happened.</p>
  <button className="secondary danger section-gap" disabled={busy||!summary} aria-describedby={gate?'gate-delete':undefined} onClick={()=>{setConfirmation('');setError('');setConfirmOpen(true);}}>Delete all ContractLock data</button>{gate&&<p id="gate-delete" className="fine">{gate} {signedOut&&<Link className="help-link" href="/auth/sign-in?return_to=%2Faccount">Sign in</Link>}</p>}
  {message&&<p role="status">{message}</p>}{error&&!confirmOpen&&<p className="error" role="alert">{error}</p>}
  </div>
  <h2 id="h-help">Corrections and help</h2><p>For a correction to a recorded reviewer name or help with access, contact ContractLock support through <ContactLink/>.</p>
 </section></main>
 <Dialog open={confirmOpen} onOpenChange={open=>{if(!busy){setConfirmOpen(open);setConfirmation('');}}}>
  <DialogContent showCloseButton={!busy} onEscapeKeyDown={e=>{if(busy)e.preventDefault();}} onPointerDownOutside={e=>{if(busy)e.preventDefault();}}>
   <DialogTitle>Delete all your ContractLock data?</DialogTitle>
   <DialogDescription>This deletes your {summary?.projects??0} {summary?.projects===1?'project':'projects'} and {summary?.versions??0} {summary?.versions===1?'version':'versions'} from your workspace. Records your clients approved, paid or were invoiced for are kept read-only for them for the retention period; everything else is deleted. Unsent review links and API tokens stop working. You cannot undo this.</DialogDescription>
   <p className="fine">Export your projects first. Provider backups and logs follow the retention practices described in our <a href="/privacy">privacy policy</a>.</p>
   <label>Type DELETE to confirm<input value={confirmation} onChange={e=>setConfirmation(e.target.value)} autoComplete="off" spellCheck={false} disabled={busy} autoFocus/></label>
   {error&&<p className="error" role="alert">{error}</p>}
   <div className="actions"><button className="secondary" disabled={busy} onClick={()=>setConfirmOpen(false)}>Cancel</button><button className="primary danger" disabled={confirmation!=='DELETE'||busy} onClick={removeData}>{busy?'Deleting…':'Permanently delete my data'}</button></div>
  </DialogContent>
 </Dialog></>;
}
