'use client';

import {useMemo, useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileCheck2,
  FileText,
  Film,
  Image as ImageIcon,
  Lock,
  MessageCircle,
  Mic,
  Paperclip,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {toast} from 'sonner';
import {
  UNIVERSAL_VERTICALS,
  buildUniversalScope,
  classifyVertical,
  evaluateDeal,
  formatCurrencyAmount,
  verticalById,
  type VerticalCategory,
  type VerticalId,
} from '@/lib/universal-verticals';
import {
  VAULT_STORAGE_KEY,
  sealVaultEntry,
  sha256Hex,
  type EvidenceAttachment,
  type ProofChannelState,
  type VaultDeal,
} from '@/lib/evidence-vault';
import {classifyMediaKind, formatFileSize, saveMediaBlob} from '@/lib/media-store';
import {GUIDED_STASH_KEY} from '@/lib/protection-packs';
import {useAuth} from '@/lib/auth/client';
import {api} from '@/app/ui';
import {readPrivate, writePrivate} from '@/lib/private-storage';
import {useAppLang} from '@/app/components/app-lang-provider';
import {VoiceRecorderButton} from '@/app/components/voice-recorder-btn';
import {buildLocalizedRecap} from '@/lib/i18n/app-strings';
import type {Lang} from '@/lib/i18n/core';

type CurrencyCode = 'INR' | 'USD';

/** A JPEG small enough to upload (at most 1600 px on the long side), without its data-URL prefix. */
async function scaledPhoto(dataUrl: string) {
  const image = new Image();
  image.src = dataUrl;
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
}

type PendingMediaFile = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  sha256: string;
  kind: 'photo' | 'video' | 'audio' | 'document';
  file: File;
};

const QUICK_SAMPLE_QUOTES: Array<{label: string; vertical: VerticalId; quote: string}> = [
  {
    label: 'Packers ransom',
    vertical: 'packers-movers',
    quote:
      'Sir 2BHK shifting quote Rs 14,500 base charge. GST 18% extra, packing material & boxes billed by actuals after loading. Insurance 3% optional. Full balance before unloading.',
  },
  {
    label: 'Friend UPI IOU',
    vertical: 'personal-loans-iou',
    quote: 'Bro urgent Rs 75,000 needed today via UPI. Will return next month once bonus comes, no worries.',
  },
  {
    label: 'Used car RC',
    vertical: 'used-vehicles-resale',
    quote:
      '2021 Honda City VX 38,000 km single owner Rs 9,40,000 as-is where-is. Token 50,000 non-refundable. RC transfer we will do later.',
  },
  {
    label: 'Coaching EMI',
    vertical: 'education-coaching',
    quote: 'Data Science Bootcamp Rs 1,20,000 via no-cost EMI loan. Strictly non-refundable once enrolled. 100% job assistance.',
  },
  {
    label: 'Dental extras',
    vertical: 'healthcare-wellness',
    quote: 'Root canal + zirconia crown Rs 18,000 starting. Additional X-rays, scans and consumables billed separately.',
  },
];

function extractQuoteMoney(raw: string, fallbackCurrency: CurrencyCode): {currency: CurrencyCode; amount: number | null} {
  const usdMatch = raw.match(/\$\s*([0-9][0-9,]{1,9})/);
  if (usdMatch) {
    const n = Number(usdMatch[1].replace(/,/g, ''));
    if (Number.isFinite(n) && n > 0) return {currency: 'USD', amount: n};
  }
  const inrMatch = raw.match(/(?:rs\.?|inr|₹)\s*([0-9][0-9,]{1,10})/i);
  if (inrMatch) {
    const n = Number(inrMatch[1].replace(/,/g, ''));
    if (Number.isFinite(n) && n > 0) return {currency: 'INR', amount: n};
  }
  return {currency: fallbackCurrency, amount: null};
}

const CATEGORIES: Array<{id: 'ALL' | VerticalCategory; key: 'allCat' | 'catHome' | 'catMoney' | 'catWork' | 'catEvents'}> = [
  {id: 'ALL', key: 'allCat'},
  {id: 'Home & Life', key: 'catHome'},
  {id: 'Money & Assets', key: 'catMoney'},
  {id: 'Work & Business', key: 'catWork'},
  {id: 'Events & Travel', key: 'catEvents'},
];


export default function UniversalHubClient({initialId = 'housing-rent'}: {initialId?: VerticalId}) {
  const router = useRouter();
  const {user} = useAuth();
  const canUseAi = user?.advisor === true;
  const {lang, strings} = useAppLang();
  const H = strings.hub;

  const [category, setCategory] = useState<'ALL' | VerticalCategory>('ALL');
  const [search, setSearch] = useState('');
  const [activeId, setActiveId] = useState<VerticalId>(initialId);
  const [currency, setCurrency] = useState<CurrencyCode>('INR');

  // Quote scanner collapsible on mobile so users don't scroll endlessly
  const [scannerOpen, setScannerOpen] = useState(false);

  // Unified Proof Progression: smart fallback drawers (open only when needed!)
  const [waFallbackOpen, setWaFallbackOpen] = useState(false);
  const [smsFallbackOpen, setSmsFallbackOpen] = useState(false);
  const [recapLangOverride, setRecapLangOverride] = useState<Lang | null>(null);
  const effectiveRecapLang = recapLangOverride ?? lang;

  const activeVertical = useMemo(() => verticalById(activeId), [activeId]);

  // Quote & Photo Scanner state
  const [rawQuote, setRawQuote] = useState('');
  const [uploadedPreview, setUploadedPreview] = useState<string | null>(null);
  const [aiScanning, setAiScanning] = useState(false);
  const [aiNotes, setAiNotes] = useState<string | null>(null);

  // Live Deal Particulars — auto-synced across Link, WhatsApp/SMS, and Private Vault
  const [dealTitle, setDealTitle] = useState('');
  const [counterparty, setCounterparty] = useState('');
  const [yourName, setYourName] = useState('');
  const [totalAmount, setTotalAmount] = useState(0);
  const [advancePct, setAdvancePct] = useState(0);
  const [handoverDate, setHandoverDate] = useState('');
  const [utrRef, setUtrRef] = useState('');
  const [activeSafeguards, setActiveSafeguards] = useState<Record<string, boolean>>({});
  const [pendingMedia, setPendingMedia] = useState<PendingMediaFile[]>([]);
  const [hashingMedia, setHashingMedia] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [lastTrackedState, setLastTrackedState] = useState<ProofChannelState | null>(null);

  const filteredVerticals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return UNIVERSAL_VERTICALS.filter((v) => {
      if (category !== 'ALL' && v.category !== category) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.shortName.toLowerCase().includes(q) ||
        v.tagline.toLowerCase().includes(q) ||
        v.keywords.some((kw) => kw.includes(q))
      );
    });
  }, [category, search]);

  const enabledSafeguardIds = useMemo(
    () => Object.entries(activeSafeguards).filter(([, on]) => on).map(([id]) => id),
    [activeSafeguards],
  );

  const evaluation = useMemo(
    () =>
      evaluateDeal({
        verticalId: activeId,
        rawText: rawQuote,
        currency,
        amount: totalAmount,
        advancePct,
        partyName: counterparty,
        yourName,
        subject: dealTitle,
        date: handoverDate,
        enabledSafeguardIds,
      }),
    [activeId, rawQuote, currency, totalAmount, advancePct, counterparty, yourName, dealTitle, handoverDate, enabledSafeguardIds],
  );

  // PRD-01: nothing is scored or "detected" until there is a quote to read and an amount to weigh.
  const hasQuote = rawQuote.trim().length > 0;
  const scored = hasQuote && totalAmount > 0;
  const triggeredTrapIds = useMemo(() => new Set(hasQuote ? evaluation.triggered.map((t) => t.trap.id) : []), [evaluation, hasQuote]);

  const advanceAmount = evaluation.advanceAmount;
  const balanceAmount = evaluation.balanceAmount;

  const activeSafeguardLines = useMemo(
    () =>
      activeVertical.traps
        .filter((t) => enabledSafeguardIds.includes(t.safeguardId))
        .map((t) => `${t.title}: ${t.safeguardClause}`),
    [activeVertical, enabledSafeguardIds],
  );

  const localizedRecap = useMemo(
    () =>
      buildLocalizedRecap({
        lang: effectiveRecapLang,
        counterparty: counterparty || activeVertical.counterpartyRole,
        dealTitle: dealTitle || activeVertical.shortName,
        totalFormatted: formatCurrencyAmount(totalAmount, currency),
        advanceFormatted: formatCurrencyAmount(advanceAmount, currency),
        advancePct,
        balanceFormatted: formatCurrencyAmount(balanceAmount, currency),
        balancePct: Math.max(0, 100 - advancePct),
        date: handoverDate,
        utr: utrRef.trim() || undefined,
        safeguards: activeSafeguardLines,
      }),
    [
      effectiveRecapLang,
      counterparty,
      activeVertical.counterpartyRole,
      activeVertical.shortName,
      dealTitle,
      totalAmount,
      currency,
      advanceAmount,
      advancePct,
      balanceAmount,
      handoverDate,
      utrRef,
      activeSafeguardLines,
    ],
  );

  /** Another kind of deal keeps what was typed; only an example quote brings its own text and amount. */
  function selectVertical(nextId: VerticalId, sampleQuote?: string) {
    setActiveId(nextId);
    setActiveSafeguards({});
    setAiNotes(null);
    setLastTrackedState(null);
    if (sampleQuote) {
      setRawQuote(sampleQuote);
      const {currency: cur, amount} = extractQuoteMoney(sampleQuote, currency);
      setCurrency(cur);
      if (amount) setTotalAmount(amount);
    } else if (QUICK_SAMPLE_QUOTES.some((q) => q.quote === rawQuote)) {
      setRawQuote('');
      setTotalAmount(0);
    }
  }

  function handleCurrencySwitch(next: CurrencyCode) {
    setCurrency(next);
  }

  function runDeterministicScan() {
    if (!rawQuote.trim()) {
      toast.error('Paste the quote or message first.');
      return;
    }
    const detectedId = classifyVertical(rawQuote);
    const {currency: detectedCur, amount: detectedAmt} = extractQuoteMoney(rawQuote, currency);
    if (detectedId !== activeId) {
      setActiveId(detectedId);
    }
    if (detectedCur !== currency) setCurrency(detectedCur);
    if (detectedAmt && detectedAmt > 0) setTotalAmount(detectedAmt);
    const previewEval = evaluateDeal({
      verticalId: detectedId,
      rawText: rawQuote,
      currency: detectedCur,
      amount: detectedAmt ?? totalAmount,
      advancePct,
      partyName: counterparty,
      yourName,
      subject: dealTitle,
      date: handoverDate,
      enabledSafeguardIds: [],
    });
    toast.success(previewEval.triggered.length === 1 ? '1 thing to check, below.' : `${previewEval.triggered.length} things to check, below.`);
  }

  async function handleQuotePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setUploadedPreview(typeof reader.result === 'string' ? reader.result : null);
    reader.readAsDataURL(file);
    toast.success(`Quote image loaded (${file.name}). Tap Deep scan to read terms.`);
  }

  async function stageProofFiles(files: File[]) {
    if (files.length === 0) return;
    setHashingMedia(true);
    try {
      const added: PendingMediaFile[] = [];
      for (const file of files) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const hash = await sha256Hex(bytes);
        added.push({
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
          sha256: hash,
          kind: classifyMediaKind(file.type, file.name),
          file,
        });
      }
      setPendingMedia((prev) => [...prev, ...added]);
      toast.success(`Added ${added.length} proof file(s) privately on this device.`);
    } catch {
      toast.error('Could not read file.');
    } finally {
      setHashingMedia(false);
    }
  }

  async function handleAttachProofFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    await stageProofFiles(files);
    e.target.value = '';
  }

  function removePendingMedia(id: string) {
    setPendingMedia((prev) => prev.filter((item) => item.id !== id));
  }

  async function runAiScan() {
    if (!rawQuote.trim() && !uploadedPreview) {
      toast.error('Paste a quote or upload a screenshot first.');
      return;
    }
    setAiScanning(true);
    setAiNotes(null);
    try {
      const photo = uploadedPreview ? await scaledPhoto(uploadedPreview) : null;
      const {extracted: found} = await api('/api/ai/extract', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({text: rawQuote.slice(0, 12000), ...(photo ? {imageBase64: photo, imageMimeType: 'image/jpeg'} : {})}),
      });
      if (found.subject) setDealTitle(String(found.subject));
      if (found.partyName) setCounterparty(String(found.partyName));
      if (found.amount > 0) setTotalAmount(found.amount);
      if (found.currency === 'INR' || found.currency === 'USD') setCurrency(found.currency);
      if (found.aiSummary) setAiNotes(String(found.aiSummary));
      toast.success('Terms extracted and filled in below.');
    } catch (e) {
      // The rule scan reads text only; say why the photo or message was not read by AI.
      if (rawQuote.trim()) runDeterministicScan();
      setAiNotes((e as Error).message + (rawQuote.trim() ? ' A simple rule check of your text ran on this device instead.' : ''));
    } finally {
      setAiScanning(false);
    }
  }

  function toggleSafeguard(safeguardId: string) {
    setActiveSafeguards((prev) => ({...prev, [safeguardId]: !prev[safeguardId]}));
  }

  function enableAllSafeguards() {
    const next: Record<string, boolean> = {};
    for (const trap of activeVertical.traps) next[trap.safeguardId] = true;
    setActiveSafeguards(next);
    toast.success(`All ${activeVertical.traps.length} safeguards active.`);
  }

  /**
   * Unified persistence: saves/updates this deal in the local Private Vault with its exact
   * confirmation state (vault_only | link_sent | whatsapp_sent) plus real IndexedDB media blobs.
   */
  async function persistDealToVault(proofState: ProofChannelState, navigateAfter: boolean) {
    try {
      const existing = readPrivate<VaultDeal>(VAULT_STORAGE_KEY, user?.uid) ?? [];

      const savedAttachments: EvidenceAttachment[] = [];
      for (const item of pendingMedia) {
        await saveMediaBlob(item.sha256, item.file);
        savedAttachments.push({
          id: item.id,
          name: item.name,
          mimeType: item.mimeType,
          size: item.size,
          sha256: item.sha256,
          kind: item.kind,
        });
      }

      const kind = proofState === 'whatsapp_sent' ? 'whatsapp-confirm' : 'agreement-snapshot';
      const entryTitle =
        proofState === 'whatsapp_sent' ? `${activeVertical.shortName}: WhatsApp recap opened` : `${activeVertical.shortName}: terms saved`;

      const entry = await sealVaultEntry([], {
        kind,
        title: entryTitle,
        summary: `${dealTitle}. Agreed total ${formatCurrencyAmount(totalAmount, currency)} (${advancePct}% advance ${formatCurrencyAmount(advanceAmount, currency)}). Safeguards: ${activeSafeguardLines.join(' | ') || 'Standard baseline'}.`,
        utrOrRef: utrRef.trim() || undefined,
        amount: totalAmount,
        attachmentName: savedAttachments[0]?.name,
        attachmentHash: savedAttachments[0]?.sha256,
        attachments: savedAttachments.length > 0 ? savedAttachments : undefined,
      });

      const newDeal: VaultDeal = {
        id: `vault-${Date.now()}`,
        title: dealTitle || activeVertical.shortName,
        verticalId: activeId,
        counterparty: counterparty || activeVertical.counterpartyRole,
        yourName: yourName.trim() || 'You',
        currency,
        totalAmount,
        // TRU-01: an advance counts as paid only when there is a payment reference for it.
        paidAmount: utrRef.trim() ? advanceAmount : 0,
        status: 'active',
        proofState,
        createdAt: new Date().toISOString(),
        entries: [entry],
      };

      const nextDeals = [newDeal, ...existing];
      if (!writePrivate(VAULT_STORAGE_KEY, user?.uid, nextDeals)) throw new Error('storage');
      setLastTrackedState(proofState);
      if (navigateAfter) {
        toast.success(H.statusSavedMsg);
        router.push('/vault');
      }
      return true;
    } catch {
      toast.error('Could not save to Private Vault.');
      return false;
    }
  }

  async function handleBuildReviewLink() {
    // TRU-01: this only starts a draft. No link exists yet and nothing has been sent, so the Vault says "saved".
    const saved = await persistDealToVault('vault_only', false);
    const scope = buildUniversalScope({
      verticalId: activeId,
      rawText: rawQuote,
      currency,
      amount: totalAmount,
      advancePct,
      partyName: counterparty,
      yourName: yourName.trim() || activeVertical.userRole,
      subject: dealTitle,
      date: handoverDate,
      enabledSafeguardIds,
    });
    if (utrRef.trim()) {
      scope.payment_terms = `Advance reference: ${utrRef.trim()}. Balance ${formatCurrencyAmount(balanceAmount, currency)} payable on milestone completion.`;
    }
    scope.language = effectiveRecapLang;
    try {
      window.sessionStorage.setItem(GUIDED_STASH_KEY, JSON.stringify(scope));
    } catch {
      /* ignore storage blocked */
    }
    toast.success(saved ? 'Your draft is ready, and a copy is in the Vault on this device. Check it, then save it to get the link to send.' : 'Your draft is ready. Check it, then save it to get the link to send.');
    router.push('/?guided=1');
  }

  async function handleSendWhatsApp() {
    await persistDealToVault('whatsapp_sent', false);
    const url = `https://wa.me/?text=${encodeURIComponent(localizedRecap)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    toast.success('WhatsApp is open with your message. Send it there; the Vault now waits for their reply.');
  }

  async function handleCopyRecap(key: 'wa' | 'sms') {
    try {
      await navigator.clipboard.writeText(localizedRecap);
      setCopiedKey(key);
      const saved = await persistDealToVault('vault_only', false);
      toast.success(saved ? 'Copied. A copy of these terms is in the Vault on this device.' : 'Copied.');
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      toast.error('Copy failed — please copy manually.');
    }
  }

  return (
    <div className="mx-auto max-w-[1220px] overflow-x-clip px-4 py-5 md:px-6 md:py-10">
      {/* Compact Header */}
      <div className="flex flex-col gap-3 border-b border-[var(--rule)] pb-4 md:flex-row md:items-end md:justify-between md:pb-6">
        <div className="max-w-2xl">
          <p className="eyebrow ruled">{H.eyebrow}</p>
          <h1 className="mt-1.5 text-[28px] leading-[1.12] md:text-[42px]">
            {H.titlePre} <em>{H.titleEm}</em>
          </h1>
          <p className="mt-1.5 text-[14px] leading-relaxed text-[var(--ink-2)] md:text-[15px]">{H.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/vault" className="secondary !min-h-[40px] !px-3.5 text-[13px] whitespace-nowrap">
            <Lock size={14} aria-hidden="true" />
            {H.myVaultBtn}
          </Link>
        </div>
      </div>

      {/* Search + Category Filter + Horizontal Vertical Picker (1 compact row on mobile!) */}
      <section className="mt-4 space-y-3" aria-label="Choose a deal category">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-[380px]">
            <Search
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--ink-3)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={H.searchPlaceholder}
              aria-label="Search deal type"
              className="!h-[44px] !min-h-[44px] !w-full !rounded-[var(--r-sm)] !border !border-[var(--rule)] !bg-[var(--surface)] !pl-10 !pr-3.5 !text-[14px] !text-[var(--ink)] placeholder:!text-[var(--ink-3)] focus:!border-[var(--accent)]"
            />
          </div>
          <div className="flex gap-1 overflow-x-auto rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--surface)] p-1">
            {CATEGORIES.map((cat) => {
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`!min-h-[34px] !px-3 !py-1 shrink-0 whitespace-nowrap rounded-[4px] text-[13px] font-medium transition ${
                    active
                      ? 'bg-[var(--accent)] !text-[var(--on-accent)]'
                      : 'bg-transparent !text-[var(--ink-2)] hover:!text-[var(--ink)]'
                  }`}
                >
                  {H[cat.key]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Single horizontal swipeable rail on mobile, 7-col grid on desktop */}
        <div className="flex gap-2 overflow-x-auto pb-1.5 snap-x lg:grid lg:grid-cols-7 lg:overflow-visible lg:pb-0">
          {filteredVerticals.map((v) => {
            const isSelected = v.id === activeId;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => selectVertical(v.id)}
                className={`snap-start shrink-0 rounded-[var(--r-sm)] border px-3 py-2 text-left transition lg:shrink ${
                  isSelected
                    ? 'border-[var(--accent)] bg-[var(--surface-2)] ring-1 ring-[var(--accent)]'
                    : 'border-[var(--rule)] bg-[var(--surface)] hover:border-[var(--rule-strong)]'
                }`}
              >
                <div className="whitespace-nowrap text-[13px] font-semibold leading-tight !text-[var(--ink)]">
                  {v.shortName}
                </div>
                <div className="mt-0.5 whitespace-nowrap text-[11px] !text-[var(--ink-3)]">{v.category}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Live Workbench */}
      <section className="mt-5 space-y-4 md:mt-7 md:space-y-5" aria-label="Live deal protection workbench">
        {/* Active vertical header + Currency toggle */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1">
            <p className="eyebrow flush">{activeVertical.name}</p>
            <h2 className="mt-1 text-[21px] leading-snug md:text-[28px]">{activeVertical.tagline}</h2>
          </div>
          <div className="inline-flex self-start shrink-0 rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--surface)] p-1 sm:self-auto">
            {(['INR', 'USD'] as const).map((cur) => {
              const active = currency === cur;
              return (
                <button
                  key={cur}
                  type="button"
                  onClick={() => handleCurrencySwitch(cur)}
                  className={`!min-h-[34px] !px-3 !py-1 whitespace-nowrap rounded-[4px] text-[13px] font-medium transition ${
                    active
                      ? 'bg-[var(--accent)] !text-[var(--on-accent)]'
                      : 'bg-transparent !text-[var(--ink-2)] hover:!text-[var(--ink)]'
                  }`}
                >
                  {cur === 'INR' ? 'INR ₹' : 'USD $'}
                </button>
              );
            })}
          </div>
        </div>

        {/* Compact 4-Metric KPI Strip */}
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <div className="rounded-[var(--r)] border border-[var(--rule)] bg-[var(--surface)] px-3.5 py-3">
            <div className="text-[11px] uppercase tracking-wider text-[var(--ink-3)]">{H.riskLevel}</div>
            <div
              className={`mt-1 text-[18px] font-semibold tabular-nums md:text-[21px] ${
                !scored
                  ? 'text-[var(--ink-3)]'
                  : evaluation.riskScore >= 65
                  ? 'text-[var(--bad)]'
                  : evaluation.riskScore >= 30
                    ? 'text-[var(--warn)]'
                    : 'text-[var(--ok)]'
              }`}
            >
              {scored ? `${evaluation.riskBand} · ${evaluation.riskScore}/100` : '–'}
            </div>
          </div>

          <div className="rounded-[var(--r)] border border-[var(--rule)] bg-[var(--surface)] px-3.5 py-3">
            <div className="text-[11px] uppercase tracking-wider text-[var(--ink-3)]">{H.moneyExposed}</div>
            <div className="mt-1 text-[18px] font-semibold tabular-nums text-[var(--ink)] md:text-[21px]">
              {scored ? formatCurrencyAmount(evaluation.moneyAtRisk, currency) : '–'}
            </div>
          </div>

          <div className="rounded-[var(--r)] border border-[var(--rule)] bg-[var(--surface)] px-3.5 py-3">
            <div className="text-[11px] uppercase tracking-wider text-[var(--ink-3)]">{H.moneyShielded}</div>
            <div className="mt-1 text-[18px] font-semibold tabular-nums text-[var(--ok)] md:text-[21px]">
              {scored ? formatCurrencyAmount(evaluation.moneyProtected, currency) : '–'}
            </div>
          </div>

          <div className="rounded-[var(--r)] border border-[var(--rule)] bg-[var(--surface)] px-3.5 py-3">
            <div className="text-[11px] uppercase tracking-wider text-[var(--ink-3)]">{H.advanceBalance}</div>
            <div className="mt-1 text-[15px] font-semibold tabular-nums text-[var(--ink)] md:text-[18px]">
              {totalAmount > 0 ? `${formatCurrencyAmount(advanceAmount, currency)} / ${formatCurrencyAmount(balanceAmount, currency)}` : '–'}
            </div>
          </div>
        </div>

        {/* Collapsible Quote / Photo Auto-Fill Strip (compact on mobile, 1 tap to open) */}
        <div className="rounded-[var(--r)] border border-[var(--rule)] bg-[var(--surface)]">
          <button
            type="button"
            onClick={() => setScannerOpen((o) => !o)}
            aria-expanded={scannerOpen}
            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-[14px] font-medium !text-[var(--ink)]"
          >
            <span className="inline-flex items-center gap-2">
              <Sparkles size={15} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
              <span>{scannerOpen ? H.scannerToggleClose : H.scannerToggleOpen}</span>
            </span>
            {scannerOpen ? (
              <ChevronUp size={16} className="shrink-0 text-[var(--ink-3)]" aria-hidden="true" />
            ) : (
              <ChevronDown size={16} className="shrink-0 text-[var(--ink-3)]" aria-hidden="true" />
            )}
          </button>

          {scannerOpen && (
            <div className="border-t border-[var(--rule)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[12px] text-[var(--ink-3)]">{canUseAi ? H.scannerHint : H.scannerHintLocal}</p>
                {canUseAi && <label className="secondary !m-0 !inline-flex !min-h-[34px] cursor-pointer items-center gap-1.5 !px-3 text-[12px]">
                  <Upload size={13} aria-hidden="true" />
                  <span>{H.uploadQuotePhoto}</span>
                  <input type="file" accept="image/*" onChange={handleQuotePhotoUpload} className="sr-only" />
                </label>}
              </div>
              <textarea
                rows={3}
                value={rawQuote}
                onChange={(e) => setRawQuote(e.target.value)}
                placeholder="Paste WhatsApp message, quote, or verbal promise..."
                aria-label="Paste quote or WhatsApp message"
                className="w-full rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] p-3 text-[14px] leading-relaxed text-[var(--ink)]"
              />
              {uploadedPreview && (
                <div className="flex items-center gap-3 rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={uploadedPreview} alt="Uploaded quote" className="h-12 w-12 rounded object-cover" />
                  <div className="flex-1 text-[12px] text-[var(--ink-2)]">Photo added. Tap “Read with AI” to read it.</div>
                  <button
                    type="button"
                    onClick={() => setUploadedPreview(null)}
                    className="!min-h-[28px] !px-2 text-[12px] !text-[var(--ink-3)] hover:!text-[var(--ink)]"
                  >
                    Remove
                  </button>
                </div>
              )}
              <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                {QUICK_SAMPLE_QUOTES.map((sample) => (
                  <button
                    key={sample.label}
                    type="button"
                    onClick={() => {
                      selectVertical(sample.vertical, sample.quote);
                      toast.success(`Example loaded: ${sample.label}. Replace it with your own quote.`);
                    }}
                    className="!min-h-[30px] shrink-0 whitespace-nowrap rounded-[4px] border border-[var(--rule)] bg-[var(--bg)] !px-2.5 !py-1 text-[12px] !text-[var(--ink-2)] hover:border-[var(--rule-strong)] hover:!text-[var(--ink)]"
                  >
                    {sample.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={runDeterministicScan} className="primary !min-h-[38px] !px-4 text-[13px]">
                  <Sparkles size={14} aria-hidden="true" />
                  {H.scanQuoteNow}
                </button>
                {canUseAi && <button
                  type="button"
                  onClick={runAiScan}
                  disabled={aiScanning}
                  className="secondary !min-h-[38px] !px-4 text-[13px]"
                >
                  <FileCheck2 size={14} aria-hidden="true" />
                  {aiScanning ? 'Reading…' : H.deepScanBtn}
                </button>}
              </div>
              {aiNotes && (
                <p className="rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] px-3 py-2 text-[12px] text-[var(--ink-2)]">
                  {aiNotes}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Main 2-Column Unified Workspace */}
        <div className="grid gap-5 lg:grid-cols-12">
          {/* LEFT: Live Deal Details + Media Attachments + Traps */}
          <div className="min-w-0 space-y-4 lg:col-span-7">
            <div className="rounded-[var(--r)] border border-[var(--rule)] bg-[var(--surface)] p-4 md:p-5">
              <h3 className="text-[17px] font-semibold text-[var(--ink)]">{H.dealDetailsTitle}</h3>
              <p className="mt-0.5 text-[12px] text-[var(--ink-3)]">{H.dealDetailsSub}</p>

              <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
                <label className="!m-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
                  <span>{activeVertical.counterpartyRole}</span>
                  <input
                    type="text"
                    value={counterparty}
                    onChange={(e) => setCounterparty(e.target.value)}
                    placeholder={`e.g. ${activeVertical.defaultDeal.partyName}`}
                    className="!h-[42px] rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)]"
                  />
                </label>
                <label className="!m-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
                  <span>
                    {H.yourNameLabel} ({activeVertical.userRole})
                  </span>
                  <input
                    type="text"
                    value={yourName}
                    onChange={(e) => setYourName(e.target.value)}
                    placeholder="e.g. Aarav Nair"
                    className="!h-[42px] rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)]"
                  />
                </label>
                <label className="!m-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)] sm:col-span-2">
                  <span>{H.dealTitleLabel}</span>
                  <input
                    type="text"
                    value={dealTitle}
                    onChange={(e) => setDealTitle(e.target.value)}
                    placeholder={`e.g. ${activeVertical.defaultDeal.subject}`}
                    className="!h-[42px] rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)]"
                  />
                </label>
              </div>

              {/* Paired 2-column numeric/date row even on 390px mobile to save vertical space */}
              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <label className="!m-0 min-w-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
                  <span>
                    {H.agreedTotalLabel} ({currency})
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={totalAmount || ''}
                    placeholder={String(currency === 'INR' ? activeVertical.defaultDeal.amountINR : activeVertical.defaultDeal.amountUSD)}
                    onChange={(e) => setTotalAmount(Math.max(0, Number(e.target.value) || 0))}
                    className="!h-[42px] w-full min-w-0 rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] px-2.5 text-[14px] tabular-nums text-[var(--ink)]"
                  />
                </label>
                <label className="!m-0 min-w-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
                  <span>{H.advancePctLabel}</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={advancePct || ''}
                    placeholder="0"
                    onChange={(e) => setAdvancePct(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
                    className="!h-[42px] w-full min-w-0 rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] px-2.5 text-[14px] tabular-nums text-[var(--ink)]"
                  />
                </label>
                <label className="!m-0 min-w-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
                  <span>{H.handoverDateLabel}</span>
                  <input
                    type="date"
                    value={handoverDate}
                    onChange={(e) => setHandoverDate(e.target.value)}
                    className="!h-[42px] w-full min-w-0 rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] px-2.5 text-[14px] text-[var(--ink)]"
                  />
                </label>
                <label className="!m-0 min-w-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
                  <span>{H.utrLabel}</span>
                  <input
                    type="text"
                    value={utrRef}
                    onChange={(e) => setUtrRef(e.target.value)}
                    placeholder="UPI / UTR ref"
                    className="!h-[42px] w-full min-w-0 rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] px-2.5 text-[14px] text-[var(--ink)]"
                  />
                </label>
              </div>

              {/* Photo / Video / Call Recording / Voice Note Attachment Bar */}
              <div className="mt-3.5 rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[13px] font-medium text-[var(--ink)]">{H.attachMediaTitle}</div>
                    <p className="text-[11px] text-[var(--ink-3)]">{H.attachMediaSub}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <VoiceRecorderButton
                      onRecorded={(file) => stageProofFiles([file])}
                      label={strings.vault.recordVoiceBtn}
                      stopLabel={strings.vault.stopVoiceBtn}
                    />
                    <label className="secondary !m-0 !inline-flex !min-h-[36px] cursor-pointer items-center gap-1.5 !px-3 text-[12px]">
                      <Paperclip size={13} aria-hidden="true" />
                      <span>{hashingMedia ? 'Saving…' : H.attachMediaBtn}</span>
                      <input
                        type="file"
                        accept="image/*,video/*,audio/*,application/pdf,.m4a,.mp3,.wav,.ogg,.amr,.opus"
                        multiple
                        onChange={handleAttachProofFiles}
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>

                {pendingMedia.length > 0 && (
                  <ul className="mt-2.5 space-y-1.5 border-t border-[var(--rule)] pt-2.5">
                    {pendingMedia.map((m) => (
                      <li
                        key={m.id}
                        className="flex items-center justify-between gap-2 rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--surface)] px-2.5 py-1.5 text-[12px]"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {m.kind === 'video' ? (
                            <Film size={14} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
                          ) : m.kind === 'audio' ? (
                            <Mic size={14} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
                          ) : m.kind === 'photo' ? (
                            <ImageIcon size={14} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
                          ) : (
                            <FileText size={14} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
                          )}
                          <span className="truncate font-medium text-[var(--ink)]">{m.name}</span>
                          <span className="shrink-0 text-[11px] text-[var(--ink-3)]">{formatFileSize(m.size)}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => removePendingMedia(m.id)}
                          aria-label={`Remove ${m.name}`}
                          className="!min-h-[26px] !px-1.5 !text-[var(--ink-3)] hover:!text-[var(--bad)]"
                        >
                          <Trash2 size={13} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Detected Traps & Safeguards */}
            <div className="rounded-[var(--r)] border border-[var(--rule)] bg-[var(--surface)] p-4 md:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[17px] font-semibold text-[var(--ink)]">{H.trapsTitle}</h3>
                  <p className="text-[12px] text-[var(--ink-3)]">{H.trapsSub}</p>
                </div>
                <button type="button" onClick={enableAllSafeguards} className="primary !min-h-[36px] !px-3.5 text-[13px]">
                  <ShieldCheck size={14} aria-hidden="true" />
                  {H.activateAllBtn}
                </button>
              </div>

              <div className="mt-3 space-y-2.5">
                {activeVertical.traps.map((trap) => {
                  const triggered = triggeredTrapIds.has(trap.id);
                  const shielded = Boolean(activeSafeguards[trap.safeguardId]);
                  const exposure = Math.round(totalAmount * trap.exposurePct);
                  return (
                    <div
                      key={trap.id}
                      className={`rounded-[var(--r-sm)] border p-3.5 transition ${
                        shielded
                          ? 'border-[var(--ok)] bg-[var(--bg)]'
                          : triggered
                            ? 'border-[var(--warn)] bg-[var(--bg)]'
                            : 'border-[var(--rule)] bg-[var(--bg)]'
                      }`}
                    >
                      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            {shielded ? (
                              <span className="font-semibold text-[var(--ok)]">{H.safeguardOn}</span>
                            ) : triggered ? (
                              <span className="font-semibold text-[var(--bad)]">Check this</span>
                            ) : (
                              <span className="text-[var(--ink-3)]">Recommended safeguard</span>
                            )}
                            <span className="text-[var(--ink-3)] tabular-nums">
                              {exposure > 0 && <>· up to {formatCurrencyAmount(exposure, currency)}</>}
                            </span>
                          </div>
                          <h4 className="mt-0.5 text-[15px] font-semibold text-[var(--ink)]">{trap.title}</h4>
                          <p className="mt-0.5 text-[13px] leading-snug text-[var(--ink-2)]">{trap.whyItHurts}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleSafeguard(trap.safeguardId)}
                          className={`!min-h-[36px] !px-3 !py-1.5 inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[var(--r-sm)] border text-[13px] font-medium transition ${
                            shielded
                              ? 'border-[var(--ok)] bg-[var(--surface-2)] !text-[var(--ok)]'
                              : 'border-[var(--rule-strong)] bg-transparent !text-[var(--ink)] hover:border-[var(--accent)]'
                          }`}
                        >
                          {shielded ? <Check size={14} /> : <ShieldAlert size={14} />}
                          {shielded ? H.safeguardOn : H.safeguardOff}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* RIGHT: ONE UNIFIED SMART PROOF PROGRESSION (No cramped 3-tab guessing!) */}
          <div className="min-w-0 lg:col-span-5">
            <div className="rounded-[var(--r)] border border-[var(--rule)] bg-[var(--surface)] p-4 md:p-5 lg:sticky lg:top-6">
              <p className="eyebrow flush">{H.proofEyebrow}</p>
              <h3 className="mt-1 text-[20px] leading-snug text-[var(--ink)]">{H.proofTitle}</h3>
              <p className="mt-1 text-[12px] leading-relaxed text-[var(--ink-3)]">{H.proofSub}</p>

              {/* Unified Live Progression Tracker (Tracks all 3 layers cleanly) */}
              <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] p-2 text-center text-[11px]">
                <div className="rounded-[4px] bg-[var(--surface)] px-1.5 py-1.5">
                  <div className="font-semibold text-[var(--ink)]">1. {H.stepConfirm}</div>
                  <div className="mt-0.5 text-[var(--ink-3)]">
                    {lastTrackedState === 'whatsapp_sent'
                        ? 'Waiting for a reply'
                        : 'Not sent yet'}
                  </div>
                </div>
                <div className="rounded-[4px] bg-[var(--surface)] px-1.5 py-1.5">
                  <div className="font-semibold text-[var(--ink)]">2. {H.stepVault}</div>
                  <div className={`mt-0.5 ${lastTrackedState ? 'text-[var(--ok)] font-medium' : 'text-[var(--ink-3)]'}`}>
                    {lastTrackedState ? 'Saved on this device' : 'Not saved yet'}
                  </div>
                </div>
                <div className="rounded-[4px] bg-[var(--surface)] px-1.5 py-1.5">
                  <div className="font-semibold text-[var(--ink)]">3. {H.stepTrack}</div>
                  <div className="mt-0.5 text-[var(--ink-3)]">
                    {pendingMedia.length > 0 ? `${pendingMedia.length} ${pendingMedia.length === 1 ? 'file' : 'files'}` : 'No files yet'}
                  </div>
                </div>
              </div>

              {/* Deal Snapshot */}
              <dl className="mt-3 space-y-1.5 rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] p-3 text-[13px]">
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--ink-3)]">Deal</dt>
                  <dd className="truncate font-medium text-[var(--ink)]">{dealTitle || '–'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--ink-3)]">Counterparty</dt>
                  <dd className="truncate font-medium text-[var(--ink)]">{counterparty || '–'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--ink-3)]">{H.agreedTotalLabel}</dt>
                  <dd className="font-semibold tabular-nums text-[var(--ink)]">
                    {totalAmount > 0 ? formatCurrencyAmount(totalAmount, currency) : '–'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--ink-3)]">Safeguards</dt>
                  <dd className="font-medium text-[var(--ok)]">
                    {enabledSafeguardIds.length} / {activeVertical.traps.length}
                  </dd>
                </div>
              </dl>

              {/* PRIMARY RECOMMENDED ACTION: 1-Tap Review Link (auto-tracks in Vault!) */}
              <div className="mt-4 rounded-[var(--r-sm)] border border-[var(--accent)] bg-[var(--bg)] p-3.5">
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="font-semibold text-[var(--ink)]">{H.recLinkLabel}</span>
                  <FileCheck2 size={15} className="text-[var(--accent)]" aria-hidden="true" />
                </div>
                <p className="mt-1 text-[12px] leading-relaxed text-[var(--ink-3)]">{H.recLinkDesc}</p>
                <button
                  type="button"
                  onClick={handleBuildReviewLink}
                  className="primary mt-3 w-full justify-center !min-h-[42px] text-[14px]"
                >
                  {H.recLinkBtn}
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              </div>

              {/* SMART FALLBACK 1: WhatsApp Recap (Expandable — never forces upfront guessing!) */}
              <div className="mt-3 rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)]">
                <button
                  type="button"
                  onClick={() => setWaFallbackOpen((o) => !o)}
                  aria-expanded={waFallbackOpen}
                  className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-[13px] font-medium !text-[var(--ink)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <MessageCircle size={15} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
                    <span>{H.fallbackWaToggle}</span>
                  </span>
                  {waFallbackOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </button>

                {waFallbackOpen && (
                  <div className="border-t border-[var(--rule)] p-3.5 space-y-2.5">
                    <p className="text-[12px] leading-relaxed text-[var(--ink-3)]">{H.fallbackWaDesc}</p>

                    {/* Choose message language right here (EN / தமிழ் / हिन्दी) */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[var(--ink-3)]">{H.waLangLabel}</span>
                      <div className="inline-flex rounded-[4px] border border-[var(--rule)] bg-[var(--surface)] p-0.5 text-[11px]">
                        {(['en', 'ta', 'hi'] as const).map((code) => (
                          <button
                            key={code}
                            type="button"
                            onClick={() => setRecapLangOverride(code)}
                            className={`!min-h-[26px] !px-2 rounded-[3px] font-medium ${
                              effectiveRecapLang === code
                                ? 'bg-[var(--accent)] !text-[var(--on-accent)]'
                                : 'bg-transparent !text-[var(--ink-2)]'
                            }`}
                          >
                            {code === 'en' ? 'EN' : code === 'ta' ? 'தமிழ்' : 'हिन्दी'}
                          </button>
                        ))}
                      </div>
                    </div>

                    <pre className="max-h-[210px] overflow-auto whitespace-pre-wrap rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--surface)] p-3 font-sans text-[12px] leading-relaxed text-[var(--ink)]">
                      {localizedRecap}
                    </pre>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={handleSendWhatsApp}
                        className="primary justify-center !min-h-[40px] text-[13px]"
                      >
                        <Send size={13} aria-hidden="true" />
                        {H.openWaBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyRecap('wa')}
                        className="secondary justify-center !min-h-[40px] text-[13px]"
                      >
                        {copiedKey === 'wa' ? <Check size={13} /> : <Copy size={13} />}
                        {copiedKey === 'wa' ? H.copied : H.copyWaBtn}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* SMART FALLBACK 2: No WhatsApp / Refuses to Confirm -> SMS / Email Copy */}
              <div className="mt-2.5 rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)]">
                <button
                  type="button"
                  onClick={() => setSmsFallbackOpen((o) => !o)}
                  aria-expanded={smsFallbackOpen}
                  className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-[13px] font-medium !text-[var(--ink-2)] hover:!text-[var(--ink)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <AlertTriangle size={14} className="shrink-0 text-[var(--warn)]" aria-hidden="true" />
                    <span>{H.fallbackSmsToggle}</span>
                  </span>
                  {smsFallbackOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </button>
                {smsFallbackOpen && (
                  <div className="border-t border-[var(--rule)] p-3.5 space-y-2.5">
                    <p className="text-[12px] leading-relaxed text-[var(--ink-3)]">{H.fallbackSmsDesc}</p>
                    <button
                      type="button"
                      onClick={() => handleCopyRecap('sms')}
                      className="secondary w-full justify-center !min-h-[38px] text-[13px]"
                    >
                      {copiedKey === 'sms' ? <Check size={14} /> : <Copy size={14} />}
                      {copiedKey === 'sms' ? H.copied : H.copySmsBtn}
                    </button>
                  </div>
                )}
              </div>

              {/* ALWAYS-ON PRIVATE BACKUP (Only you see — never dependent on other party!) */}
              <div className="mt-4 border-t border-[var(--rule)] pt-3.5">
                <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--ink)]">
                  <Lock size={13} className="text-[var(--accent)]" aria-hidden="true" />
                  <span>{H.vaultAlwaysTitle}</span>
                </div>
                <p className="mt-1 text-[12px] leading-relaxed text-[var(--ink-3)]">{H.vaultAlwaysDesc}</p>
                <button
                  type="button"
                  onClick={() => persistDealToVault(lastTrackedState ?? 'vault_only', true)}
                  className="secondary mt-2.5 w-full justify-center !min-h-[40px] text-[13px]"
                >
                  <Lock size={14} aria-hidden="true" />
                  {H.saveVaultBtn}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
