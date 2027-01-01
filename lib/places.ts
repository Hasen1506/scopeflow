// Where the owner works: the one table behind country defaults (currency, time zone, phone code, and
// what the local sales tax and business tax number are called). Pure data, no server imports.
// Names only: ContractLock never picks a tax rate for a country, and nothing here is tax advice.
// Never remove a code: accounts store it (account_settings.country).

export type Place = {
  code: string; name: string; currency: string; timezone: string; locale: string;
  /** What a sales tax is called on an invoice there. */
  tax: string;
  /** What the business number printed on an invoice is called there. */
  tax_id: string;
  /** International phone prefix, for the example shown in phone fields. */
  dial: string;
  /** Other IANA zones that point to this country. */
  zones?: readonly string[];
};
type Row = [code: string, name: string, currency: string, timezone: string, locale: string, tax: string, tax_id: string, dial: string, zones?: string[]];
const rows: Row[] = [
  ['IN', 'India', 'INR', 'Asia/Kolkata', 'en-IN', 'GST', 'GSTIN', '+91', ['Asia/Calcutta']],
  ['AR', 'Argentina', 'ARS', 'America/Argentina/Buenos_Aires', 'es-AR', 'IVA', 'CUIT', '+54', ['America/Buenos_Aires', 'America/Argentina/Cordoba']],
  ['AU', 'Australia', 'AUD', 'Australia/Sydney', 'en-AU', 'GST', 'ABN', '+61', ['Australia/Melbourne', 'Australia/Brisbane', 'Australia/Perth', 'Australia/Adelaide', 'Australia/Hobart', 'Australia/Darwin']],
  ['AT', 'Austria', 'EUR', 'Europe/Vienna', 'de-AT', 'USt', 'UID number', '+43'],
  ['BH', 'Bahrain', 'BHD', 'Asia/Bahrain', 'en-BH', 'VAT', 'VAT number', '+973'],
  ['BD', 'Bangladesh', 'BDT', 'Asia/Dhaka', 'en-BD', 'VAT', 'BIN', '+880'],
  ['BE', 'Belgium', 'EUR', 'Europe/Brussels', 'nl-BE', 'VAT', 'VAT number', '+32'],
  ['BR', 'Brazil', 'BRL', 'America/Sao_Paulo', 'pt-BR', 'ISS', 'CNPJ or CPF', '+55', ['America/Bahia', 'America/Fortaleza', 'America/Recife', 'America/Manaus', 'America/Belem', 'America/Cuiaba']],
  ['CA', 'Canada', 'CAD', 'America/Toronto', 'en-CA', 'GST/HST', 'GST/HST number', '+1', ['America/Vancouver', 'America/Edmonton', 'America/Winnipeg', 'America/Halifax', 'America/Regina', 'America/St_Johns', 'America/Montreal']],
  ['CL', 'Chile', 'CLP', 'America/Santiago', 'es-CL', 'IVA', 'RUT', '+56'],
  ['CN', 'China', 'CNY', 'Asia/Shanghai', 'zh-CN', 'VAT', 'Tax number', '+86'],
  ['CO', 'Colombia', 'COP', 'America/Bogota', 'es-CO', 'IVA', 'NIT', '+57'],
  ['CZ', 'Czechia', 'CZK', 'Europe/Prague', 'cs-CZ', 'DPH', 'DIČ', '+420'],
  ['DK', 'Denmark', 'DKK', 'Europe/Copenhagen', 'da-DK', 'Moms', 'CVR number', '+45'],
  ['EG', 'Egypt', 'EGP', 'Africa/Cairo', 'en-EG', 'VAT', 'Tax number', '+20'],
  ['FI', 'Finland', 'EUR', 'Europe/Helsinki', 'fi-FI', 'ALV', 'Business ID', '+358'],
  ['FR', 'France', 'EUR', 'Europe/Paris', 'fr-FR', 'TVA', 'SIRET or VAT number', '+33'],
  ['DE', 'Germany', 'EUR', 'Europe/Berlin', 'de-DE', 'USt', 'Tax or VAT number', '+49'],
  ['GH', 'Ghana', 'GHS', 'Africa/Accra', 'en-GH', 'VAT', 'TIN', '+233'],
  ['GR', 'Greece', 'EUR', 'Europe/Athens', 'el-GR', 'VAT', 'AFM', '+30'],
  ['HK', 'Hong Kong', 'HKD', 'Asia/Hong_Kong', 'en-HK', 'Tax', 'BR number', '+852'],
  ['HU', 'Hungary', 'HUF', 'Europe/Budapest', 'hu-HU', 'ÁFA', 'Tax number', '+36'],
  ['ID', 'Indonesia', 'IDR', 'Asia/Jakarta', 'id-ID', 'PPN', 'NPWP', '+62', ['Asia/Makassar', 'Asia/Jayapura']],
  ['IE', 'Ireland', 'EUR', 'Europe/Dublin', 'en-IE', 'VAT', 'VAT number', '+353'],
  ['IL', 'Israel', 'ILS', 'Asia/Jerusalem', 'en-IL', 'VAT', 'Business number', '+972', ['Asia/Tel_Aviv']],
  ['IT', 'Italy', 'EUR', 'Europe/Rome', 'it-IT', 'IVA', 'Partita IVA', '+39'],
  ['JP', 'Japan', 'JPY', 'Asia/Tokyo', 'ja-JP', 'Consumption tax', 'Registration number', '+81'],
  ['KE', 'Kenya', 'KES', 'Africa/Nairobi', 'en-KE', 'VAT', 'KRA PIN', '+254'],
  ['KW', 'Kuwait', 'KWD', 'Asia/Kuwait', 'en-KW', 'Tax', 'Licence number', '+965'],
  ['MY', 'Malaysia', 'MYR', 'Asia/Kuala_Lumpur', 'en-MY', 'SST', 'SST number', '+60'],
  ['MX', 'Mexico', 'MXN', 'America/Mexico_City', 'es-MX', 'IVA', 'RFC', '+52', ['America/Monterrey', 'America/Tijuana', 'America/Cancun', 'America/Merida']],
  ['MA', 'Morocco', 'MAD', 'Africa/Casablanca', 'fr-MA', 'TVA', 'ICE', '+212'],
  ['NP', 'Nepal', 'NPR', 'Asia/Kathmandu', 'en-NP', 'VAT', 'PAN', '+977', ['Asia/Katmandu']],
  ['NL', 'Netherlands', 'EUR', 'Europe/Amsterdam', 'nl-NL', 'BTW', 'BTW number', '+31'],
  ['NZ', 'New Zealand', 'NZD', 'Pacific/Auckland', 'en-NZ', 'GST', 'GST number', '+64'],
  ['NG', 'Nigeria', 'NGN', 'Africa/Lagos', 'en-NG', 'VAT', 'TIN', '+234'],
  ['NO', 'Norway', 'NOK', 'Europe/Oslo', 'nb-NO', 'MVA', 'Org. number', '+47'],
  ['OM', 'Oman', 'OMR', 'Asia/Muscat', 'en-OM', 'VAT', 'VATIN', '+968'],
  ['PK', 'Pakistan', 'PKR', 'Asia/Karachi', 'en-PK', 'Sales tax', 'NTN', '+92'],
  ['PE', 'Peru', 'PEN', 'America/Lima', 'es-PE', 'IGV', 'RUC', '+51'],
  ['PH', 'Philippines', 'PHP', 'Asia/Manila', 'en-PH', 'VAT', 'TIN', '+63'],
  ['PL', 'Poland', 'PLN', 'Europe/Warsaw', 'pl-PL', 'VAT', 'NIP', '+48'],
  ['PT', 'Portugal', 'EUR', 'Europe/Lisbon', 'pt-PT', 'IVA', 'NIF', '+351'],
  ['QA', 'Qatar', 'QAR', 'Asia/Qatar', 'en-QA', 'Tax', 'TIN', '+974'],
  ['RO', 'Romania', 'RON', 'Europe/Bucharest', 'ro-RO', 'TVA', 'CUI', '+40'],
  ['SA', 'Saudi Arabia', 'SAR', 'Asia/Riyadh', 'en-SA', 'VAT', 'VAT number', '+966'],
  ['SG', 'Singapore', 'SGD', 'Asia/Singapore', 'en-SG', 'GST', 'GST reg. number', '+65'],
  ['ZA', 'South Africa', 'ZAR', 'Africa/Johannesburg', 'en-ZA', 'VAT', 'VAT number', '+27'],
  ['KR', 'South Korea', 'KRW', 'Asia/Seoul', 'ko-KR', 'VAT', 'Business number', '+82'],
  ['ES', 'Spain', 'EUR', 'Europe/Madrid', 'es-ES', 'IVA', 'NIF', '+34', ['Atlantic/Canary']],
  ['LK', 'Sri Lanka', 'LKR', 'Asia/Colombo', 'en-LK', 'VAT', 'TIN', '+94'],
  ['SE', 'Sweden', 'SEK', 'Europe/Stockholm', 'sv-SE', 'Moms', 'VAT number', '+46'],
  ['CH', 'Switzerland', 'CHF', 'Europe/Zurich', 'de-CH', 'MWST', 'UID', '+41'],
  ['TW', 'Taiwan', 'TWD', 'Asia/Taipei', 'zh-TW', 'VAT', 'Tax ID', '+886'],
  ['TZ', 'Tanzania', 'TZS', 'Africa/Dar_es_Salaam', 'en-TZ', 'VAT', 'TIN', '+255'],
  ['TH', 'Thailand', 'THB', 'Asia/Bangkok', 'th-TH', 'VAT', 'Tax ID', '+66'],
  ['TR', 'Türkiye', 'TRY', 'Europe/Istanbul', 'tr-TR', 'KDV', 'VKN', '+90'],
  ['UG', 'Uganda', 'UGX', 'Africa/Kampala', 'en-UG', 'VAT', 'TIN', '+256'],
  ['AE', 'United Arab Emirates', 'AED', 'Asia/Dubai', 'en-AE', 'VAT', 'TRN', '+971'],
  ['GB', 'United Kingdom', 'GBP', 'Europe/London', 'en-GB', 'VAT', 'VAT number', '+44', ['Europe/Belfast']],
  ['US', 'United States', 'USD', 'America/New_York', 'en-US', 'Sales tax', 'EIN', '+1', ['America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Phoenix', 'America/Anchorage', 'America/Detroit', 'Pacific/Honolulu', 'America/Boise', 'America/Indiana/Indianapolis', 'America/Indianapolis']],
  ['VN', 'Vietnam', 'VND', 'Asia/Ho_Chi_Minh', 'vi-VN', 'VAT', 'Tax code', '+84', ['Asia/Saigon']],
  ['OTHER', 'Somewhere else', 'USD', 'UTC', 'en', 'Tax', 'Tax ID', '+'],
];
export const PLACES: readonly Place[] = rows.map(([code, name, currency, timezone, locale, tax, tax_id, dial, zones]) => ({code, name, currency, timezone, locale, tax, tax_id, dial, ...(zones ? {zones} : {})}));
const byCode = new Map(PLACES.map(p => [p.code, p]));
const byZone = new Map(PLACES.filter(p => p.code !== 'OTHER').flatMap(p => [p.timezone, ...(p.zones ?? [])].map(z => [z, p.code] as const)));

export const placeOf = (code: string | null | undefined): Place => byCode.get(code ?? '') ?? PLACES[PLACES.length - 1];

/**
 * The country a browser points to; OTHER when unknown. The time zone wins: it is where the device is,
 * while the locale is often just "en-US" from Kochi to Berlin. The locale's region is the fallback.
 */
export function placeFromBrowser(locale: string | undefined, timeZone?: string): string {
  const zone = timeZone && byZone.get(timeZone);
  if (zone) return zone;
  const region = locale?.split(/[-_]/).find((part, i) => i > 0 && /^[A-Za-z]{2}$/.test(part))?.toUpperCase();
  return region && byCode.has(region) ? region : 'OTHER';
}

/** An example phone number for a field's placeholder, in the country's own prefix. */
export const phoneExample = (code: string | null | undefined) => { const p = placeOf(code); return p.code === 'IN' ? '+919876543210' : p.dial === '+' ? '+15550102030' : p.dial + '5550102030'; };
/** The usual tax name for an amount in `currency` (used only to suggest a name, never a rate). */
export function taxNameFor(currency: string, country?: string | null): string {
  if (country && country !== 'OTHER') return placeOf(country).tax;
  if (currency === 'EUR') return 'VAT';
  if (currency === 'USD') return 'Sales tax';
  return PLACES.find(p => p.currency === currency)?.tax ?? 'Tax';
}

/** What someone in this country usually writes so a client can pay them. */
export const payPlaceholder=(code:string)=>code==='IN'?'Account name, account number, IFSC':code==='US'?'Account name, routing number, account number\nor https://paypal.me/yourname':code==='GB'?'Account name, sort code, account number\nor https://wise.com/pay/me/yourname':'Account name, IBAN or account number, SWIFT/BIC\nor https://wise.com/pay/me/yourname';
/** A country's name in the reader's language (the list itself stays in English). */
export const placeName = (p: Pick<Place, 'code' | 'name'>, lang: string) => { try { return (lang !== 'en' && p.code !== 'OTHER' && new Intl.DisplayNames(lang, {type: 'region'}).of(p.code)) || p.name; } catch { return p.name; } };
