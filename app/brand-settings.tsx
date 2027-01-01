'use client';
import {usePages} from '@/app/use-work';
import {useEffect, useState} from 'react';
import {toast} from './toast';
import {api} from './ui';
import {hexColorProblem} from '@/lib/editor';
import {shadeNote} from '@/lib/theme';
import {useNewLook} from './components/slots/theme-switcher';

type Brand = {brand_color: string; reply_to: string; logo: string; logo_url: string | null};
const MAX_LOGO = 150 * 1024;

/** Branding for the client review page, PDFs and emails: accent colour, logo and reply-to address. */
export function BrandSettings() { const {w, say} = usePages();
  const newLook = useNewLook();
  const [brand, setBrand] = useState<Brand | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [logoChanged, setLogoChanged] = useState(false);
  useEffect(() => { api('/api/profile').then(r => setBrand(r.brand ?? {brand_color: '', reply_to: '', logo: '', logo_url: null}), () => {}); }, []);
  if (!brand) return null;
  function pick(file: File | undefined) {
    setError('');
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) { setError(w('Choose a PNG or JPEG image.')); return; }
    if (file.size > MAX_LOGO) { setError(w('The logo is {math} KB; use an image under 150 KB.', {math: Math.ceil(file.size / 1024)})); return; }
    const reader = new FileReader();
    reader.onload = () => { setBrand(b => b && {...b, logo: String(reader.result)}); setLogoChanged(true); };
    reader.readAsDataURL(file);
  }
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!brand) return;
    const bad = hexColorProblem(brand.brand_color); if (bad) { setError(w('Accent colour') + ': ' + say(bad)); return; }
    setBusy(true); setError('');
    try {
      const r = await api('/api/profile/brand', {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({brand_color: brand.brand_color, reply_to: brand.reply_to, ...(logoChanged ? {logo: brand.logo} : {})})});
      setBrand(r.brand); setLogoChanged(false); toast.success(w('Branding saved. Your review pages, PDFs and emails use it from now on.'));
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  return (
    <section aria-labelledby="h-brand">
      <h2 id="h-brand">{w('Branding')}</h2>
      <p className="fine">{w('Shown to your clients on the review page, on receipts, invoices and statements, and in the emails ContractLock sends for you. Your business name comes from Business details above.')}</p>
      <form className="ledger-form" aria-label={w('Branding')} onSubmit={save}>
        <div className="two-col">
          <label>{w('Accent colour')}<span className="color-row"><input type="color" aria-label={w('Pick the accent colour')} className={brand.brand_color ? undefined : 'unset'} value={hexColorProblem(brand.brand_color) || !brand.brand_color ? '#888888' : brand.brand_color} onChange={e => setBrand({...brand, brand_color: e.target.value})} /><input maxLength={7} placeholder={w('Not set')} aria-label={w('Accent colour (hex)')} aria-invalid={!!hexColorProblem(brand.brand_color)} aria-describedby={hexColorProblem(brand.brand_color) ? 'brand-hex-err' : undefined} value={brand.brand_color} onChange={e => setBrand({...brand, brand_color: e.target.value.trim()})} />{!brand.brand_color && <span className="quiet">{w('Not set')}</span>}</span>{hexColorProblem(brand.brand_color) ? <span id="brand-hex-err" className="error-text">{say(hexColorProblem(brand.brand_color)??'')}</span> : shadeNote(brand.brand_color, newLook) && <span className="fine block" role="status">{say(shadeNote(brand.brand_color, newLook))}</span>}</label>
          <label>{w('Reply-to address')}{' '}<span className="quiet">{w('· optional')}</span><input type="email" autoComplete="email" maxLength={254} placeholder="you@yourstudio.com" value={brand.reply_to} onChange={e => setBrand({...brand, reply_to: e.target.value})} /><span className="fine block">{w('Client replies to ContractLock emails go here. Emails are sent as “Your business via ContractLock”.')}</span></label>
        </div>
        <label>{w('Logo')}{' '}<span className="quiet">{w('· PNG or JPEG, under 150 KB')}</span><input type="file" accept="image/png,image/jpeg" onChange={e => pick(e.target.files?.[0])} /></label>
        {/* eslint-disable-next-line @next/next/no-img-element -- a data: URL preview of the file being uploaded */}
        {brand.logo && <div className="client-brand"><img src={brand.logo} alt={w('Your logo preview')} height={40} /><button type="button" className="secondary" onClick={() => { setBrand({...brand, logo: ''}); setLogoChanged(true); }}>{w('Remove logo')}</button></div>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions"><button type="submit" className="primary" disabled={busy}>{busy ? w('Saving…') : w('Save branding')}</button></div>
      </form>
    </section>
  );
}
