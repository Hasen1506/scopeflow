'use client';
import {usePages} from '@/app/use-work';
import {PLACES,placeName,placeOf,payPlaceholder} from '@/lib/places';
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
export default function Account(){ const {w, rich, say, currency, lang} = usePages();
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
    setSettingsNote((isAuto?'Saved automatically.':'Settings saved.')+(n?` Network details on older records were redacted: ${n}.`:'')+(x?` Archived drafts were deleted: ${x}.`:''));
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
 const projects=(n:number)=>w(n===1?'{n} project':'{n} projects',{n}),versions=(n:number)=>w(n===1?'{n} version':'{n} versions',{n});
 return <><Header/><main id="content" tabIndex={-1} className="review-shell policy"><section className="editor">
  <h1>{w('Settings')}</h1>
  {loadError && <p className="error" role="alert">{w('Couldn’t load your account: {loaderror}', {loaderror: say(loadError)})}</p>}
  {/* UX-C24: one placeholder while sign-in and settings load, then the sections arrive together (no jumps). */}
  {checking ? <div className="account-loading"><Skeleton cards={3} lines={4} label={w('Loading your settings…')}/></div> : <>
  {signedOut && <EmptyState title={w('Sign in to see your settings')} action={<Link className="primary" href="/auth/sign-in?return_to=%2Faccount">{w('Sign in')}</Link>}/>}
  {me&&!me.onboarded && <p className="muted-box">{rich('Your business details are not filled in yet. {link}', {link: <Link className="help-link" href="/onboarding">{w('Fill them in')}</Link>})}</p>}
  {me && <p className="fine" aria-label={w('Plan and mode')}>{rich('{link} · Mode: {b} · {link2}', {link: <Link className="help-link" href="/plans">{rich('Plan: {b}', {b: <strong data-testid="plan-badge">{say(me.plan.name)}</strong>})}</Link>, b: <strong>{say(MODE_LABEL[mode])}</strong>, link2: <Link className="help-link" href="/account/features">{w('All features')}</Link>})}</p>}
  {me && <SectionNav refreshKey={`${mode}|${!!settings}|${signedOut}`}/>}
  {me && <section aria-labelledby="h-mode"><h2 id="h-mode">{w('Workspace mode')}</h2><p className="fine">{rich('A mode changes the defaults, the order of sections and the wording. It never hides a feature: everything stays under {link}. A project can keep its own mode.', {link: <Link className="help-link" href="/account/features">{w('All features')}</Link>})}</p>
   <fieldset><legend className="sr-only">{w('Workspace mode')}</legend>{MODES.map(m=><label key={m} className="radio-row"><input type="radio" name="mode" value={m} checked={mode===m} disabled={busy} onChange={()=>void saveMode(m)}/> <strong>{say(MODE_LABEL[m])}</strong> <span className="quiet">· {say(MODE_BLURB[m])}</span></label>)}</fieldset>
   {modeNote && <p role="status" className="fine">{say(modeNote)}</p>}{modeError && <p role="alert" className="error-text">{w('Couldn’t change the mode: {modeerror}', {modeerror: say(modeError)})}</p>}
   {mode==='enterprise' && <div className="muted-box section-gap"><strong>{w('Enterprise policies')}</strong><ul className="bullets"><li>{w('A retention policy is required (30 to 3650 days).')}</li><li>{w('Legal hold is set by the account admin; deletion is blocked while any hold is on.')}</li><li>{w('Countersign roles are on by default, and one-time codes are required for new projects.')}</li><li>{rich('The signed {link} is first in your list.', {link: <a className="help-link" href="#h-audit">{w('audit export')}</a>})}</li></ul><p className="fine">{say(rules.data_residency_note??'')}</p></div>}
  </section>}
  {me && <section aria-labelledby="h-timezone"><h2 id="h-timezone">{w('Where you work')}</h2><label>{w('Country')}<select value={place.code} onChange={e=>void savePlace(e.target.value)}>{PLACES.map(p=><option key={p.code} value={p.code}>{say(placeName(p,lang))}</option>)}</select></label><p className="fine">{w('Your country sets the names of taxes and tax numbers you see here, and hides tools that only apply elsewhere. It never sets a tax rate.')}</p><p className="fine">{w('New projects start in this time zone; each project can change it. Receipts show times in it.')}</p><TimezoneSelect value={zone} onChange={z=>void saveZone(z)} label={w('Account time zone')} accountZone={me.timezone}/>{zoneNote && <p role="status" className="fine">{say(zoneNote)}</p>}{zoneError && <p role="alert" className="error-text">{w('Couldn’t save that: {zoneerror}', {zoneerror: say(zoneError)})}</p>}</section>}
  {settings && <section ref={wordingRef} aria-labelledby="h-wording"><h2 id="h-wording">{w('Your wording')}</h2><p className="fine">{w('Used instead of ContractLock’s defaults. In the email you can use {client}, {title}, {version} and {link}; the body must include {link}.')}</p><label>{w('“Send for signature” subject')}<input maxLength={200} placeholder={w('Please review and approve: {title} (version {version})')} value={settings.email_subject} onChange={e=>set('email_subject',e.target.value)}/></label><label>{w('“Send for signature” message')}<textarea rows={5} maxLength={4000} placeholder={w('Hi {client},\n\nThe scope for {title} is ready: {link}')} value={settings.email_body} onChange={e=>set('email_body',e.target.value)}/></label><label>{w('Default “Outside this scope” text for new drafts')}<textarea rows={2} maxLength={3000} value={settings.default_exclusions} onChange={e=>set('default_exclusions',e.target.value)}/></label><label>{w('Default working terms for new drafts')}<textarea rows={3} maxLength={3000} value={settings.default_terms} onChange={e=>set('default_terms',e.target.value)}/></label>
  <h2 id="h-retention">{w('Client data retention')}</h2><p>{w('When a client decides, ContractLock records the network address and browser it came from. Choose how long to keep them; afterwards they are replaced with “redacted”. The signed decision, its fingerprint and signature are never changed. Clients see this period on their review page.')}</p><label>{w('Keep client network details')}<select value={settings.context_retention_days??''} onChange={e=>set('context_retention_days',e.target.value===''?null:Number(e.target.value))}>{!rules.retention_required && <option value="">{serverDefault ? w('Server default ({serverdefault} days)', {serverdefault: serverDefault}) : w('Until I delete the project')}</option>}{settings.context_retention_days!==null&&!retentionChoices.includes(settings.context_retention_days) && <option value={settings.context_retention_days}>{w('{v} days', {v: settings.context_retention_days})}</option>}{retentionChoices.map(d=><option key={d} value={d}>{w('{d} days', {d})}</option>)}</select></label>{rules.retention_required && <p className="fine">{w('Enterprise mode requires a retention policy.')}</p>}<p className="fine">{rich('A project can keep its own period, or be put on legal hold so nothing on it is redacted or deleted: open the project, then {b}.', {b: <strong>{w('Project settings → Retention')}</strong>})}</p>
  <label>{w('Delete archived drafts')}<select value={settings.draft_expiry_days??''} onChange={e=>set('draft_expiry_days',e.target.value===''?null:Number(e.target.value))}><option value="">{w('Never: keep them until I delete them')}</option>{[30,90,180,365].map(d=><option key={d} value={d}>{w('{d} days after archiving', {d})}</option>)}</select></label><p className="fine">{w('Only archived projects that never got a client decision or ledger entry are deleted, and never one on legal hold. Anything a client signed is kept.')}</p>
   <div className="actions section-gap"><button className="primary" disabled={busy||savingSettings} aria-keyshortcuts="Control+S Meta+S" title="Ctrl+S / ⌘S" onClick={()=>void saveSettings(false)}>{savingSettings ? w('Saving…') : w('Save settings')}</button><span className="fine flush kbd-hint">{w('auto-saves 2s after typing · or')} <span className="kbd">Ctrl</span> <span className="kbd">S</span></span>{settingsAuto==='pending'&&!savingSettings && <p role="status" className="fine flush">{w('Auto-saving in 2s…')}</p>}{settingsAuto==='saving' && <p role="status" className="fine flush">{w('Auto-saving…')}</p>}{settingsNote&&settingsAuto!=='pending'&&settingsAuto!=='saving' && <p role="status" className="fine flush">{say(settingsNote)}</p>}</div>{settingsError && <p className="error" role="alert">{w('Couldn’t save settings: {settingserror}', {settingserror: say(settingsError)})}</p>}
  <h2 id="h-legal-hold">{w('Legal hold')}</h2><p className="fine">{rich('For a dispute or a legal request, put a project on hold from {b}. While a hold is on, nothing on it is redacted or deleted, and this account cannot be deleted.', {b: <><strong>{w('Project settings → Retention')}</strong>{mode==='enterprise'&&<> {w('(account admin)')}</>}</>})}</p></section>}
  {profile && <section ref={businessRef} aria-labelledby="h-business"><h2 id="h-business">{w('Business details')}</h2><p className="fine">{w('Printed as the seller on your invoices. Only you and the clients you send invoices to see them.')}</p>
   <div className="two-col"><label>{w('Business or trading name')}<input maxLength={120} placeholder={w('e.g. Ada Studio')} value={profile.business_name} onChange={e=>setP('business_name',e.target.value)}/></label><div><label htmlFor="tax-id" className="label-for">{w('Tax ID')}{' '}<span className="quiet">{place.code==='OTHER'?w('· optional'):w('· optional, e.g. {x}',{x:place.tax_id})}</span></label><input id="tax-id" maxLength={40} value={profile.tax_id} aria-invalid={gstinCheck&&!gstinCheck.ok?true:undefined} aria-describedby={gstinCheck&&!gstinCheck.ok?'tax-id-error':undefined} onChange={e=>setP('tax_id',e.target.value.toUpperCase())}/>{gstinCheck&&!gstinCheck.ok && <span id="tax-id-error" className="error-text">{say(gstinCheck.message)}</span>}{gstinCheck?.ok && <span className="fine block">{w('Valid GSTIN · {statename}', {statename: stateName(gstinCheck.state)})}</span>}</div></div>
   <label>{w('Address')}{' '}<span className="quiet">{w('· optional')}</span><textarea rows={2} maxLength={500} value={profile.business_address} onChange={e=>setP('business_address',e.target.value)}/></label>
   {(india||!!vpa) && <div className="two-col"><div><label htmlFor="upi-vpa">{w('UPI ID')}{' '}<span className="quiet">{w('· clients can pay you directly')}</span></label><input id="upi-vpa" maxLength={320} placeholder="yourname@okbank" value={profile.upi_vpa} aria-invalid={vpa&&!link?true:undefined} aria-describedby="upi-hint" onChange={e=>setP('upi_vpa',e.target.value.trim())}/><span id="upi-hint" className={vpa&&!link?'error-text':'fine block'}>{vpa&&!link ? say(VPA_MESSAGE) : w('Shown to clients as a UPI QR code and a pay link.')}</span></div>{qr && <figure><img src={qr} width={168} height={168} alt={w('UPI QR code to pay {vpa}', {vpa})}/><figcaption className="fine">{w('Preview: scans as {vpa}', {vpa})}</figcaption></figure>}</div>}
   <label>{w('How clients pay you')}{' '}<span className="quiet">{w('· shown to clients who owe you, and printed on invoices')}</span><textarea rows={3} maxLength={500} aria-describedby="pay-hint" placeholder={say(payPlaceholder(place.code))} value={profile.payment_details} onChange={e=>setP('payment_details',e.target.value)}/></label><p id="pay-hint" className="fine">{payLinks(profile.payment_details).length>0 ? w('Your {paylinks} link becomes a pay button on your client’s page.', {paylinks: payLinks(profile.payment_details).map(l=>l.site).join(', ')}) : w('Bank details, or a payment link such as PayPal, Wise, Revolut or Stripe. A link becomes a pay button on your client’s page.')}</p>
   {(india||!!(profile.gst_state||profile.sac_code||profile.lut_arn)) && <details className="disclosure" open={!!(profile.gst_state||profile.sac_code||profile.lut_arn)||undefined}><summary>{w('GST tax invoices (India)')}{' '}<span className="quiet">· {profile.gst_state ? w('registered in {statename}', {statename: stateName(profile.gst_state)}) : w('optional')}</span></summary>
    <p className="fine">{w('With your GSTIN as the tax ID and a tax named GST on the scope, invoices are issued as tax invoices: SAC, place of supply and CGST + SGST within your state or IGST across states. Needs CA review.')}</p>
    <div className="three-col"><label>{w('Registered in')}<select value={profile.gst_state||(gstinCheck?.ok?gstinCheck.state:'')} onChange={e=>setP('gst_state',e.target.value)}><option value="">{w('Not registered')}</option>{stateCodes.filter(c=>c!=='96').map(c=><option key={c} value={c}>{c} · {stateName(c)}</option>)}</select></label><label>{w('SAC code')}{' '}<span className="quiet">{w('· e.g. {x}',{x:'998391'})}</span><input maxLength={8} inputMode="numeric" value={profile.sac_code} onChange={e=>setP('sac_code',e.target.value)}/></label><label>{w('Export LUT ARN')}{' '}<span className="quiet">{w('· optional')}</span><input maxLength={40} value={profile.lut_arn} onChange={e=>setP('lut_arn',e.target.value)}/></label></div>
   </details>}
   {(india||!!profile.udyam_number) && <details className="disclosure" open={!!profile.udyam_number||undefined}><summary>{w('Udyam (MSME) registration')}{' '}<span className="quiet">· {profile.udyam_number ? profile.udyam_number : w('optional')}</span></summary>
    <p className="fine">{w('Micro and small enterprises registered on Udyam can put MSMED Act payment terms (45 days, interest at three times the RBI bank rate) on scopes for business clients. Needs CA review.')}{msmedEligible(profile)&&<> {w('Your registration qualifies.')}</>}</p>
    <div className="three-col"><label>{w('Udyam number')}<input maxLength={19} placeholder="UDYAM-TN-02-0012345" value={profile.udyam_number} onChange={e=>setP('udyam_number',e.target.value.toUpperCase())}/></label><label>{w('Registration date')}<input type="date" value={profile.udyam_date} onChange={e=>setP('udyam_date',e.target.value)}/></label><label>{w('Category')}<select value={profile.udyam_category} onChange={e=>setP('udyam_category',e.target.value as Profile['udyam_category'])}><option value="">{w('Not registered')}</option>{UDYAM_CATEGORIES.map(c=><option key={c} value={c}>{say(c[0].toUpperCase()+c.slice(1))}</option>)}</select></label></div>
   </details>}
   <label>{w('Invoice number prefix')}<input maxLength={12} placeholder="INV-" value={profile.invoice_prefix} onChange={e=>setP('invoice_prefix',e.target.value)}/><span className="fine block">{w('Invoices are numbered in order with no gaps: {a}, {b}…',{a:(profile.invoice_prefix||'INV-')+'0001',b:(profile.invoice_prefix||'INV-')+'0002'})}{' '}{w('Letters, digits, - and / only.')}</span></label>
   <h2 id="h-defaults">{w('Defaults for new scopes')}</h2><p className="fine">{w('Pre-filled when you start a new scope; you can change them on each scope. Templates and existing scopes are not changed.')}</p>
   <div className="two-col"><label>{w('Currency')}<select value={profile.default_currency} onChange={e=>setP('default_currency',e.target.value as Profile['default_currency'])}><option value="">{w('Your country’s ({currency})', {currency: place.currency})}</option>{currencyList.map(c=><option key={c.code} value={c.code}>{c.code} · {currency(c)}</option>)}</select></label><label>{w('Deposit on signature (%)')}<input type="number" min={0} max={100} step="any" inputMode="decimal" value={pctValue(profile.default_deposit_pct)} onChange={e=>setP('default_deposit_pct',pctInput(e.target.value))}/></label></div>
   <div className="two-col"><label>{w('Tax name')}<input maxLength={24} placeholder={w('e.g. {x}',{x:place.tax})} value={profile.default_tax_label} onChange={e=>setP('default_tax_label',e.target.value)}/></label><label>{w('Tax rate (%)')}<input type="number" min={0} max={100} step="any" inputMode="decimal" value={pctValue(profile.default_tax_pct)} onChange={e=>setP('default_tax_pct',pctInput(e.target.value))}/></label></div>
   <label>{w('Payment terms')}<input maxLength={500} placeholder={w('e.g. Balance within 15 days of delivery')} value={profile.default_payment_terms} onChange={e=>setP('default_payment_terms',e.target.value)}/></label>
   <h2 id="h-reminders">{w('Automatic reminders')}</h2><p className="fine">{w('ContractLock can email your client a short reminder when a scope has waited this long without a decision. It uses the same rules as the Send a reminder button: at most one email a day and three reminders per version. Only projects with a client email get them.')}{!mailOn&&<> {w('Email delivery is not set up on this server yet, so nothing is sent until it is.')}</>}</p>
   <label>{w('Remind clients automatically')}<select value={profile.auto_remind_days??''} onChange={e=>setP('auto_remind_days',e.target.value===''?null:Number(e.target.value) as Profile['auto_remind_days'])}><option value="">{w('Off: I send reminders myself')}</option>{[3,5,7,14].map(d=><option key={d} value={d}>{w('After {d} days without a decision', {d})}</option>)}</select></label>
   <div className="actions section-gap"><button className="primary" disabled={busy||savingProfile||!!profileBlock} aria-describedby={profileBlock?'profile-block':undefined} aria-keyshortcuts="Control+S Meta+S" title="Ctrl+S / ⌘S" onClick={()=>void saveProfile(false)}>{savingProfile ? w('Saving…') : w('Save business details')}</button><span className="fine flush kbd-hint">{w('auto-saves 2s after typing · or')} <span className="kbd">Ctrl</span> <span className="kbd">S</span></span>{profileAuto==='pending'&&!savingProfile&&!profileBlock && <p role="status" className="fine flush">{w('Auto-saving in 2s…')}</p>}{profileAuto==='saving' && <p role="status" className="fine flush">{w('Auto-saving…')}</p>}{profileNote&&profileAuto!=='pending'&&profileAuto!=='saving' && <p role="status" className="fine flush">{say(profileNote)}</p>}{profileBlock && <p id="profile-block" className="fine save-reason">{say(profileBlock)}</p>}</div>{profileError && <p className="error" role="alert">{w('Couldn’t save business details: {profileerror}', {profileerror: say(profileError)})}</p>}</section>}
  {profile && <section aria-labelledby="h-payments"><h2 id="h-payments">{w('Payments')}</h2><PaymentSettings/></section>}
  {profile && <BrandSettings/>}
  {me && <AnalyticsToggle/>}
  {me && <section aria-labelledby="h-audit"><h2 id="h-audit">{w('Audit export')}</h2><p className="fine">{w('A signed file (JSONL, CSV, or PDF report) with every decision, ledger entry, countersignature, contact change, review-link open and admin event in a date range, with each project’s head hash, retention and legal-hold state. Each decision links to its public check. Only the account admin can download it.')}</p>
   <div className="three-col"><label>{w('From')}<input type="date" value={audit.from} onChange={e=>setAudit(a=>({...a,from:e.target.value}))}/></label><label>{w('To')}<input type="date" value={audit.to} onChange={e=>setAudit(a=>({...a,to:e.target.value}))}/></label><label>{w('Format')}<select value={audit.format} onChange={e=>setAudit(a=>({...a,format:e.target.value}))}><option value="jsonl">{w('Signed JSONL')}</option><option value="csv">CSV</option><option value="pdf">{w('PDF report')}</option></select></label></div>
   <div className="actions section-gap"><a className="secondary" href={auditHref} download>{w('Download audit export')}</a></div></section>}
  </>}
  <h2 id="h-data">{w('Your records')}</h2>
  <p>{rich('Export any project with every version and ledger entry from its page ({b}). The export includes private scope content and review links; store it securely.', {b: <strong>{w('Project settings → Export project JSON')}</strong>})}</p>
  <p>{rich('Review links are revoked or replaced from the project’s {b} step. Revoking blocks access and new decisions; earlier decisions stay in your private history.', {b: <strong>{w('Approval')}</strong>})}</p>
  <h2 id="h-api">{w('API access')}</h2><p>{rich('Tokens expire after 30 days. Revoking your token disconnects every integration using it. Create one from {link}.', {link: <Link className="help-link" href="/connect">{w('Connect')}</Link>})}</p>
  <button className="secondary section-gap" disabled={busy||!summary} aria-describedby={gate?'gate-key':undefined} onClick={async()=>{setBusy(true);setKeyError('');setKeyNote('');try{await api('/api/key',{method:'DELETE'});setKeyNote('API token revoked.');}catch(e){setKeyError((e as Error).message);}finally{setBusy(false);}}}>{w('Revoke API token')}</button>{gate && <p id="gate-key" className="fine">{say(gate)} {signedOut && <Link className="help-link" href="/auth/sign-in?return_to=%2Faccount">{w('Sign in')}</Link>}</p>}{keyNote && <p role="status" className="fine">{say(keyNote)}</p>}{keyError && <p className="error" role="alert">{w('Couldn’t revoke the token: {keyerror}', {keyerror: say(keyError)})}</p>}
  <div className="danger-zone section-gap"><h2 id="h-delete">{w('Delete your ContractLock data')}</h2>
  <p>{w('Removes your business details, settings, templates, drafts, unsent versions, API tokens and every project that never got a client decision, payment or invoice.')}</p>
  <p>{rich('{b} Projects your clients approved, paid or were invoiced for stay readable through their review links, read-only, for 8 years (the GST record period; it can change after CA review), with a notice that you closed your account. Then they are deleted. Nothing new can be recorded on them.', {b: <strong>{w('Your clients keep their records.')}</strong>})}</p>
  {summary && <p className="quiet">{projects(summary.projects)} · {w(summary.versions===1?'{n} saved version':'{n} saved versions',{n:summary.versions})}</p>}
  <p>{w('We also try to delete your login. If the sign-in service does not allow it, your login stays and you can sign in to start fresh; we tell you which happened.')}</p>
  <button className="secondary danger section-gap" disabled={busy||!summary} aria-describedby={gate?'gate-delete':undefined} onClick={()=>{setConfirmation('');setError('');setConfirmOpen(true);}}>{w('Delete all ContractLock data')}</button>{gate && <p id="gate-delete" className="fine">{say(gate)} {signedOut && <Link className="help-link" href="/auth/sign-in?return_to=%2Faccount">{w('Sign in')}</Link>}</p>}
  {message && <p role="status">{say(message)}</p>}{error&&!confirmOpen && <p className="error" role="alert">{say(error)}</p>}
  </div>
  <h2 id="h-help">{w('Corrections and help')}</h2><p>{rich('For a correction to a recorded reviewer name or help with access, contact ContractLock support through {mail}.', {mail: <ContactLink/>})}</p>
 </section></main>
 <Dialog open={confirmOpen} onOpenChange={open=>{if(!busy){setConfirmOpen(open);setConfirmation('');}}}>
  <DialogContent showCloseButton={!busy} onEscapeKeyDown={e=>{if(busy)e.preventDefault();}} onPointerDownOutside={e=>{if(busy)e.preventDefault();}}>
   <DialogTitle>{w('Delete all your ContractLock data?')}</DialogTitle>
   <DialogDescription>{w('This deletes your {projects} and {versions} from your workspace. Records your clients approved, paid or were invoiced for are kept read-only for them for the retention period; everything else is deleted. Unsent review links and API tokens stop working. You cannot undo this.', {projects: projects(summary?.projects??0), versions: versions(summary?.versions??0)})}</DialogDescription>
   <p className="fine">{rich('Export your projects first. Provider backups and logs follow the retention practices described in our {link}.', {link: <a href="/privacy">{w('privacy policy')}</a>})}</p>
   <label>{w('Type DELETE to confirm')}<input value={confirmation} onChange={e=>setConfirmation(e.target.value)} autoComplete="off" spellCheck={false} disabled={busy} autoFocus/></label>
   {error && <p className="error" role="alert">{say(error)}</p>}
   <div className="actions"><button className="secondary" disabled={busy} onClick={()=>setConfirmOpen(false)}>{w('Cancel')}</button><button className="primary danger" disabled={confirmation!=='DELETE'||busy} onClick={removeData}>{busy ? w('Deleting…') : w('Permanently delete my data')}</button></div>
  </DialogContent>
 </Dialog></>;
}
