'use client';

import {useEffect, useMemo, useState} from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Film,
  Image as ImageIcon,
  Link2,
  Lock,
  MessageCircle,
  Mic,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Scale,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {toast} from 'sonner';
import {
  VAULT_STORAGE_KEY,
  buildDisputeEscalationPack,
  createSeedVaultDeals,
  sealVaultEntry,
  sha256Hex,
  verifyVaultChain,
  type ChainVerificationResult,
  type DisputeBreachType,
  type EvidenceAttachment,
  type EvidenceKind,
  type ProofChannelState,
  type VaultDeal,
} from '@/lib/evidence-vault';
import {
  UNIVERSAL_VERTICALS,
  formatCurrencyAmount,
  verticalById,
  type VerticalId,
} from '@/lib/universal-verticals';
import {classifyMediaKind, formatFileSize, loadMediaBlob, saveMediaBlob} from '@/lib/media-store';
import {useAuth} from '@/lib/auth/client';
import {readPrivate, writePrivate} from '@/lib/private-storage';
import {useAppLang} from '@/app/components/app-lang-provider';
import {VoiceRecorderButton} from '@/app/components/voice-recorder-btn';
import {buildLocalizedRecap} from '@/lib/i18n/app-strings';

const EVIDENCE_KIND_LABELS: Record<EvidenceKind, string> = {
  'agreement-snapshot': 'Agreed terms',
  'whatsapp-confirm': 'WhatsApp reply',
  'payment-utr': 'Payment receipt / UTR',
  'photo-baseline': 'Photo / video / recording',
  'delivery-inspection': 'Handover / inspection',
  'dispute-notice': 'Dispute notice',
};

const BREACH_LABELS: Record<DisputeBreachType, string> = {
  'deposit-withheld': 'Deposit unfairly withheld',
  'ransom-price-hike': 'Sudden price hike / goods held hostage',
  'vendor-no-show': 'Vendor no-show / missed deadline',
  'unpaid-invoice-iou': 'Unpaid invoice / unreturned loan',
  'defective-delivery': 'Defective work / incomplete handover',
};

type StagedFile = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  sha256: string;
  kind: 'photo' | 'video' | 'audio' | 'document';
  file: File;
};

function inferProofState(deal: VaultDeal): ProofChannelState {
  if (deal.proofState) return deal.proofState;
  if (deal.status === 'disputed') return 'unresponsive';
  if (deal.entries.some((e) => e.kind === 'whatsapp-confirm')) return 'confirmed';
  return 'vault_only';
}

function VaultAttachmentTile({att}: {att: EvidenceAttachment}) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    loadMediaBlob(att.sha256)
      .then((blob) => {
        if (!active) return;
        if (blob) {
          createdUrl = URL.createObjectURL(blob);
          setObjectUrl(createdUrl);
        }
        setLoaded(true);
      })
      .catch(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [att.sha256]);

  return (
    <div className="overflow-hidden rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--surface)]">
      {objectUrl && att.kind === 'photo' && (
        <a href={objectUrl} target="_blank" rel="noopener noreferrer" className="block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={objectUrl} alt={att.name} className="max-h-48 w-full object-cover" />
        </a>
      )}
      {objectUrl && att.kind === 'video' && (
        <video src={objectUrl} controls playsInline preload="metadata" className="max-h-56 w-full bg-black" />
      )}
      {objectUrl && att.kind === 'audio' && (
        <div className="bg-[var(--bg)] px-2.5 pt-2.5">
          <audio src={objectUrl} controls preload="metadata" className="h-9 w-full" />
        </div>
      )}
      <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-[12px]">
        <div className="flex min-w-0 items-center gap-1.5">
          {att.kind === 'video' ? (
            <Film size={13} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
          ) : att.kind === 'audio' ? (
            <Mic size={13} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
          ) : att.kind === 'photo' ? (
            <ImageIcon size={13} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
          ) : (
            <FileText size={13} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
          )}
          <span className="truncate font-medium text-[var(--ink)]">{att.name}</span>
          <span className="shrink-0 text-[11px] text-[var(--ink-3)]">{formatFileSize(att.size)}</span>
        </div>
        {objectUrl ? (
          <a
            href={objectUrl}
            download={att.name}
            className="shrink-0 text-[11px] font-medium text-[var(--accent)] hover:underline"
          >
            Open
          </a>
        ) : loaded ? (
          <span className="shrink-0 text-[10px] text-[var(--ink-3)]">Saved on original device</span>
        ) : null}
      </div>
    </div>
  );
}

export default function EvidenceVaultClient() {
  const {user, loading: authLoading} = useAuth();
  const account = user?.uid ?? null;
  const {lang, strings} = useAppLang();
  const V = strings.vault;

  const [deals, setDeals] = useState<VaultDeal[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'timeline' | 'add' | 'dispute'>('timeline');
  const [verification, setVerification] = useState<ChainVerificationResult | null>(null);
  const [editingDeal, setEditingDeal] = useState(false);

  // Add Evidence form state
  const [entryKind, setEntryKind] = useState<EvidenceKind>('photo-baseline');
  const [entryTitle, setEntryTitle] = useState('');
  const [entrySummary, setEntrySummary] = useState('');
  const [entryUtr, setEntryUtr] = useState('');
  const [entryAmount, setEntryAmount] = useState<string>('');
  const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);
  const [sealing, setSealing] = useState(false);

  // New Deal Vault modal/inline state
  const [showNewDeal, setShowNewDeal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newVertical, setNewVertical] = useState<VerticalId>('housing-rent');
  const [newCounterparty, setNewCounterparty] = useState('');
  const [newYourName, setNewYourName] = useState('');
  const [newTotal, setNewTotal] = useState<number>(50000);
  const [newCurrency, setNewCurrency] = useState<'INR' | 'USD'>('INR');

  // Dispute escalator state
  const [breachType, setBreachType] = useState<DisputeBreachType>('deposit-withheld');
  const [disputeAmount, setDisputeAmount] = useState<number>(0);
  const [breachSummary, setBreachSummary] = useState('');
  const [activeStageNum, setActiveStageNum] = useState<number>(1);
  const [copiedStage, setCopiedStage] = useState<number | null>(null);

  useEffect(() => {
    if (authLoading) return;
    let mounted = true;
    async function init() {
      try {
        const parsed = readPrivate<VaultDeal>(VAULT_STORAGE_KEY, account);
        if (parsed) {
          if (parsed.length > 0) {
            const normalized = parsed.map((d) => ({
              ...d,
              title: d.title.replace(/Apoorva/g, 'Apurva'),
              yourName: d.yourName.replace(/Apoorva/g, 'Apurva'),
            }));
            if (mounted) {
              setDeals(normalized);
              setSelectedId(normalized[0].id);
              setDisputeAmount(normalized[0].paidAmount || normalized[0].totalAmount);
              setLoading(false);
            }
            return;
          }
        }
      } catch {
        /* fall back to seed */
      }
      const seeded = (await createSeedVaultDeals()).map((d, idx) => ({
        ...d,
        proofState: (idx === 0 ? 'confirmed' : idx === 1 ? 'whatsapp_sent' : 'link_sent') as ProofChannelState,
      }));
      if (mounted) {
        setDeals(seeded);
        setSelectedId(seeded[0].id);
        setDisputeAmount(seeded[0].paidAmount || seeded[0].totalAmount);
        try {
          writePrivate(VAULT_STORAGE_KEY, account, seeded);
        } catch {
          /* ignore */
        }
        setLoading(false);
      }
    }
    init();
    return () => {
      mounted = false;
    };
  }, [authLoading, account]);

  const selectedDeal = useMemo(
    () => deals.find((d) => d.id === selectedId) ?? deals[0] ?? null,
    [deals, selectedId],
  );

  useEffect(() => {
    if (!selectedDeal) return;
    let active = true;
    verifyVaultChain(selectedDeal.entries).then((res) => {
      if (active) setVerification(res);
    });
    return () => {
      active = false;
    };
  }, [selectedDeal]);

  function persistDeals(next: VaultDeal[]) {
    setDeals(next);
    if (!writePrivate(VAULT_STORAGE_KEY, account, next)) toast.error('This browser’s storage is full, so that was not saved. Export a backup and remove files you don’t need.');
  }

  function updateSelectedDealField<K extends keyof VaultDeal>(field: K, value: VaultDeal[K]) {
    if (!selectedDeal) return;
    const next = deals.map((d) => (d.id === selectedDeal.id ? {...d, [field]: value} : d));
    persistDeals(next);
  }

  async function stageSelectedFiles(files: File[]) {
    if (files.length === 0) return;
    try {
      const added: StagedFile[] = [];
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
      setStagedFiles((prev) => [...prev, ...added]);
      toast.success(`Attached ${added.length} file(s) ready to save.`);
    } catch {
      toast.error('Could not read selected file(s).');
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    await stageSelectedFiles(files);
    e.target.value = '';
  }

  function removeStagedFile(id: string) {
    setStagedFiles((prev) => prev.filter((item) => item.id !== id));
  }

  async function handleSealEntry(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDeal) return;
    if (!entryTitle.trim() || !entrySummary.trim()) {
      toast.error('Enter an evidence title and factual record.');
      return;
    }
    setSealing(true);
    try {
      const savedAttachments: EvidenceAttachment[] = [];
      for (const item of stagedFiles) {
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

      const newEntry = await sealVaultEntry(selectedDeal.entries, {
        kind: entryKind,
        title: entryTitle.trim(),
        summary: entrySummary.trim(),
        utrOrRef: entryUtr.trim() || undefined,
        amount: entryAmount ? Number(entryAmount) : undefined,
        attachmentName: savedAttachments[0]?.name,
        attachmentHash: savedAttachments[0]?.sha256,
        attachments: savedAttachments.length > 0 ? savedAttachments : undefined,
      });

      const nextDeals = deals.map((d) =>
        d.id === selectedDeal.id
          ? {
              ...d,
              proofState: entryKind === 'whatsapp-confirm' ? ('confirmed' as ProofChannelState) : d.proofState,
              paidAmount:
                entryKind === 'payment-utr' && entryAmount ? d.paidAmount + Number(entryAmount) : d.paidAmount,
              entries: [...d.entries, newEntry],
            }
          : d,
      );
      persistDeals(nextDeals);
      setEntryTitle('');
      setEntrySummary('');
      setEntryUtr('');
      setEntryAmount('');
      setStagedFiles([]);
      setActiveTab('timeline');
      toast.success('Evidence sealed & added to your timeline.');
    } catch {
      toast.error('Failed to seal evidence entry.');
    } finally {
      setSealing(false);
    }
  }

  async function handleCreateDeal(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim() || !newCounterparty.trim()) {
      toast.error('Provide a deal title and counterparty name.');
      return;
    }
    const v = verticalById(newVertical);
    const genesis = await sealVaultEntry([], {
      kind: 'agreement-snapshot',
      title: `${v.shortName} — Initial Terms Locked`,
      summary: `Created private evidence vault for ${newTitle.trim()} with ${newCounterparty.trim()}. Agreed total: ${formatCurrencyAmount(newTotal, newCurrency)}.`,
      amount: newTotal,
    });
    const created: VaultDeal = {
      id: `vault-${Date.now()}`,
      title: newTitle.trim(),
      verticalId: newVertical,
      counterparty: newCounterparty.trim(),
      yourName: newYourName.trim() || 'You',
      currency: newCurrency,
      totalAmount: newTotal,
      paidAmount: 0,
      status: 'active',
      proofState: 'vault_only',
      createdAt: new Date().toISOString(),
      entries: [genesis],
    };
    const next = [created, ...deals];
    persistDeals(next);
    setSelectedId(created.id);
    setDisputeAmount(newTotal);
    setShowNewDeal(false);
    setNewTitle('');
    setNewCounterparty('');
    toast.success('Private Deal Vault created with genesis SHA-256 hash.');
  }

  function handleFallbackWhatsAppFromVault() {
    if (!selectedDeal) return;
    const msg = buildLocalizedRecap({
      lang,
      counterparty: selectedDeal.counterparty,
      dealTitle: selectedDeal.title,
      totalFormatted: formatCurrencyAmount(selectedDeal.totalAmount, selectedDeal.currency),
      advanceFormatted: formatCurrencyAmount(selectedDeal.paidAmount, selectedDeal.currency),
      advancePct:
        selectedDeal.totalAmount > 0 ? Math.round((selectedDeal.paidAmount / selectedDeal.totalAmount) * 100) : 0,
      balanceFormatted: formatCurrencyAmount(
        Math.max(0, selectedDeal.totalAmount - selectedDeal.paidAmount),
        selectedDeal.currency,
      ),
      balancePct:
        selectedDeal.totalAmount > 0
          ? Math.max(0, 100 - Math.round((selectedDeal.paidAmount / selectedDeal.totalAmount) * 100))
          : 100,
      date: selectedDeal.createdAt.slice(0, 10),
      safeguards: [],
    });
    updateSelectedDealField('proofState', 'whatsapp_sent');
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
    toast.success('WhatsApp fallback opened & confirmation state updated.');
  }

  function handleMarkNoReplyEscalate() {
    if (!selectedDeal) return;
    const next = deals.map((d) =>
      d.id === selectedDeal.id ? {...d, proofState: 'unresponsive' as ProofChannelState, status: 'disputed' as const} : d,
    );
    persistDeals(next);
    setActiveTab('dispute');
    toast.success('Marked unresponsive — 5-Stage Dispute Escalator ready.');
  }

  const disputeStages = useMemo(() => {
    if (!selectedDeal) return [];
    const effectiveClaim = disputeAmount > 0 ? disputeAmount : selectedDeal.paidAmount || selectedDeal.totalAmount;
    const adjustedDeal: VaultDeal = {
      ...selectedDeal,
      paidAmount: breachType === 'unpaid-invoice-iou' ? Math.max(0, selectedDeal.totalAmount - effectiveClaim) : effectiveClaim,
    };
    const pack = buildDisputeEscalationPack(adjustedDeal, breachType, selectedDeal.currency === 'INR' ? 'IN' : 'US');
    const customFact = breachSummary.trim();
    if (!customFact) return pack.stages;
    return pack.stages.map((st) => ({
      ...st,
      body: `${st.body}\n\nAdditional factual context: ${customFact}`,
    }));
  }, [selectedDeal, breachType, disputeAmount, breachSummary]);

  const currentStage = disputeStages.find((s) => s.stage === activeStageNum) ?? disputeStages[0] ?? null;

  async function copyStageNotice(stageNum: number, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedStage(stageNum);
      toast.success(`Stage ${stageNum} notice copied.`);
      setTimeout(() => setCopiedStage(null), 2000);
    } catch {
      toast.error('Copy failed.');
    }
  }

  function exportDossier() {
    if (!selectedDeal || !verification) return;
    const lines = [
      `# ContractLock Tamper-Evident Evidence Dossier`,
      ``,
      `- **Deal:** ${selectedDeal.title}`,
      `- **Vertical:** ${verticalById(selectedDeal.verticalId).name}`,
      `- **Counterparty:** ${selectedDeal.counterparty}`,
      `- **Your Party:** ${selectedDeal.yourName}`,
      `- **Total Value:** ${formatCurrencyAmount(selectedDeal.totalAmount, selectedDeal.currency)}`,
      `- **Paid to Date:** ${formatCurrencyAmount(selectedDeal.paidAmount, selectedDeal.currency)}`,
      `- **Chain Integrity:** ${verification.valid ? 'VERIFIED INTACT' : 'TAMPER DETECTED'} (${verification.totalEntries} linked records)`,
      `- **Chain Head SHA-256:** \`${verification.headHash}\``,
      ``,
      `## Chronological Evidence Exhibits`,
      ...selectedDeal.entries.map(
        (e, i) =>
          `\n### Exhibit #${String(i + 1).padStart(2, '0')} — ${e.title}\n- Date (UTC): ${e.createdAt}\n- Category: ${EVIDENCE_KIND_LABELS[e.kind]}\n- Summary: ${e.summary}${e.utrOrRef ? `\n- UTR / Ref: ${e.utrOrRef}` : ''}${e.attachmentName ? `\n- Attachment: ${e.attachmentName} (SHA-256: ${e.attachmentHash ?? 'n/a'})` : ''}\n- Prev Hash: \`${e.prevHash}\`\n- Entry SHA-256: \`${e.entryHash}\``,
      ),
      ``,
      `## 5-Stage Dispute Escalation Notices`,
      ...disputeStages.map(
        (st) =>
          `\n### Stage ${st.stage}: ${st.title}\n- Channel: ${st.channel} | Timing: ${st.timing}\n\n\`\`\`\n${st.body}\n\`\`\``,
      ),
    ];
    const md = lines.join('\n');
    const blob = new Blob([md], {type: 'text/markdown;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `contractlock-evidence-dossier-${selectedDeal.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Tamper-evident SHA-256 dossier downloaded.');
  }

  const totalEntriesCount = useMemo(() => deals.reduce((sum, d) => sum + d.entries.length, 0), [deals]);
  const selectedProofState = selectedDeal ? inferProofState(selectedDeal) : 'vault_only';

  return (
    <div className="mx-auto max-w-[1220px] overflow-x-clip px-4 py-5 md:px-6 md:py-10">
      {/* Compact Header */}
      <div className="flex flex-col gap-3 border-b border-[var(--rule)] pb-4 md:flex-row md:items-end md:justify-between md:pb-6">
        <div className="max-w-2xl">
          <p className="eyebrow ruled">{V.eyebrow}</p>
          <h1 className="mt-1.5 text-[26px] leading-[1.12] md:text-[42px]">
            {V.titlePre} <em>{V.titleEm}</em>
          </h1>
          <p className="mt-1.5 text-[14px] leading-relaxed text-[var(--ink-2)] md:text-[15px]">{V.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/hub" className="secondary !min-h-[38px] !px-3.5 text-[13px] whitespace-nowrap">
            {V.scanNewQuote}
          </Link>
          <button
            type="button"
            onClick={() => setShowNewDeal((v) => !v)}
            className="primary !min-h-[38px] !px-3.5 text-[13px] whitespace-nowrap"
          >
            <Plus size={14} aria-hidden="true" />
            {V.newDealVault}
          </button>
        </div>
      </div>

      {/* Inline New Deal Vault Creator */}
      {showNewDeal && (
        <form
          onSubmit={handleCreateDeal}
          className="mt-4 rounded-[var(--r)] border border-[var(--accent)] bg-[var(--surface)] p-4 md:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[18px]">Create Private Deal Vault</h2>
            <button
              type="button"
              onClick={() => setShowNewDeal(false)}
              className="!min-h-[30px] !px-2 text-[13px] !text-[var(--ink-3)] hover:!text-[var(--ink)]"
            >
              Cancel
            </button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="!m-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
              <span>Deal title</span>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Modular Kitchen — Koramangala"
                className="!h-[42px] rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)]"
              />
            </label>
            <label className="!m-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
              <span>Deal vertical</span>
              <select
                value={newVertical}
                onChange={(e) => setNewVertical(e.target.value as VerticalId)}
                className="!h-[42px] rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)]"
              >
                {UNIVERSAL_VERTICALS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.shortName}
                  </option>
                ))}
              </select>
            </label>
            <label className="!m-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
              <span>Counterparty name</span>
              <input
                type="text"
                required
                value={newCounterparty}
                onChange={(e) => setNewCounterparty(e.target.value)}
                placeholder="Landlord / Vendor / Borrower"
                className="!h-[42px] rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)]"
              />
            </label>
            <label className="!m-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
              <span>Your name</span>
              <input
                type="text"
                value={newYourName}
                onChange={(e) => setNewYourName(e.target.value)}
                placeholder="Your full name"
                className="!h-[42px] rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)]"
              />
            </label>
            <label className="!m-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
              <span>Agreed total</span>
              <input
                type="number"
                min={0}
                value={newTotal}
                onChange={(e) => setNewTotal(Math.max(0, Number(e.target.value) || 0))}
                className="!h-[42px] rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] px-3 text-[14px] tabular-nums text-[var(--ink)]"
              />
            </label>
            <label className="!m-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
              <span>Currency</span>
              <select
                value={newCurrency}
                onChange={(e) => setNewCurrency(e.target.value as 'INR' | 'USD')}
                className="!h-[42px] rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)]"
              >
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
              </select>
            </label>
          </div>
          <div className="mt-4 flex justify-end">
            <button type="submit" className="primary !min-h-[40px] !px-5 text-[14px]">
              <Lock size={14} aria-hidden="true" />
              Initialize SHA-256 Vault
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="mt-6 rounded-[var(--r)] border border-[var(--rule)] bg-[var(--surface)] p-8 text-center text-[14px] text-[var(--ink-2)]">
          Verifying SHA-256 evidence chains…
        </div>
      ) : (
        <div className="mt-5 grid gap-5 lg:grid-cols-12">
          {/* Deal Vault Switcher: Compact horizontal swipeable strip on mobile, sidebar on desktop */}
          <aside className="min-w-0 space-y-2.5 lg:col-span-4" aria-label="Your deal vaults">
            <div className="flex items-center justify-between text-[12px] text-[var(--ink-3)]">
              <span className="eyebrow flush">{V.yourDealVaults}</span>
              <span className="tabular-nums">
                {deals.length} {V.privateVaultsStat} · {totalEntriesCount} {V.sealedRecordsStat}
              </span>
            </div>

            <div className="flex gap-2.5 overflow-x-auto pb-1.5 snap-x lg:block lg:space-y-2.5 lg:overflow-visible lg:pb-0">
              {deals.map((deal) => {
                const v = verticalById(deal.verticalId);
                const selected = selectedDeal?.id === deal.id;
                const pState = inferProofState(deal);
                return (
                  <button
                    key={deal.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(deal.id);
                      setEditingDeal(false);
                      setDisputeAmount(deal.paidAmount || deal.totalAmount);
                    }}
                    className={`w-[250px] shrink-0 snap-start rounded-[var(--r)] border p-3.5 text-left transition lg:w-full ${
                      selected
                        ? 'border-[var(--accent)] bg-[var(--surface-2)] ring-1 ring-[var(--accent)]'
                        : 'border-[var(--rule)] bg-[var(--surface)] hover:border-[var(--rule-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate !text-[var(--ink-3)]">{v.shortName}</span>
                      <span
                        className={`shrink-0 font-medium ${
                          pState === 'confirmed'
                            ? '!text-[var(--ok)]'
                            : pState === 'unresponsive'
                              ? '!text-[var(--bad)]'
                              : '!text-[var(--warn)]'
                        }`}
                      >
                        {pState === 'confirmed'
                          ? 'Agreed'
                          : pState === 'unresponsive'
                            ? 'Escalating'
                            : pState === 'link_sent'
                              ? 'Link sent'
                              : pState === 'whatsapp_sent'
                                ? 'Waiting reply'
                                : 'Saved'}
                      </span>
                    </div>
                    <div className="mt-1 truncate text-[14px] font-semibold !text-[var(--ink)]">{deal.title}</div>
                    <div className="mt-0.5 truncate text-[12px] !text-[var(--ink-2)]">{deal.counterparty}</div>
                    <div className="mt-2 flex items-center justify-between border-t border-[var(--rule)] pt-1.5 text-[12px]">
                      <span className="tabular-nums font-medium !text-[var(--ink)]">
                        {formatCurrencyAmount(deal.totalAmount, deal.currency)}
                      </span>
                      <span className="tabular-nums !text-[var(--ink-3)]">{deal.entries.length} {deal.entries.length === 1 ? 'record' : 'records'}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* RIGHT: Active Vault Header + Proof Confirmation Tracker + Clean 3-Tab Workspace */}
          {selectedDeal && (
            <section className="min-w-0 space-y-4 lg:col-span-8">
              <div className="rounded-[var(--r)] border border-[var(--rule)] bg-[var(--surface)] p-4 md:p-5">
                <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-[var(--ink-3)]">
                      <Lock size={12} aria-hidden="true" />
                      <span>{verticalById(selectedDeal.verticalId).shortName}</span>
                      <span>·</span>
                      <span>{selectedDeal.counterparty}</span>
                    </div>
                    <h2 className="mt-1 text-[20px] leading-snug md:text-[24px]">{selectedDeal.title}</h2>
                    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-[var(--ink-2)] tabular-nums">
                      <span>
                        Total <strong>{formatCurrencyAmount(selectedDeal.totalAmount, selectedDeal.currency)}</strong>
                      </span>
                      <span>
                        Paid <strong>{formatCurrencyAmount(selectedDeal.paidAmount, selectedDeal.currency)}</strong>
                      </span>
                      <span>Party: {selectedDeal.yourName}</span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingDeal((e) => !e)}
                        className="secondary !min-h-[34px] !px-3 text-[12px]"
                      >
                        <Pencil size={12} aria-hidden="true" />
                        {editingDeal ? V.doneEditing : V.editDetails}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await verifyVaultChain(selectedDeal.entries);
                          setVerification(res);
                          toast.success(res.valid ? 'Chain verified intact.' : 'Chain mismatch detected!');
                        }}
                        className={`!min-h-[34px] !px-3 inline-flex items-center gap-1.5 rounded-[var(--r-sm)] border text-[12px] font-medium ${
                          verification?.valid
                            ? 'border-[var(--ok)] bg-[var(--bg)] !text-[var(--ok)]'
                            : 'border-[var(--bad)] bg-[var(--bg)] !text-[var(--bad)]'
                        }`}
                      >
                        {verification?.valid ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
                        <span>{verification?.valid ? V.chainVerified : V.chainTampered}</span>
                        <RefreshCw size={11} />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Live Confirmation Status & Fallback Tracker Bar */}
                <div className="mt-4 rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[12px]">
                      <span className="text-[var(--ink-3)]">{V.proofProgressLabel}: </span>
                      <strong
                        className={
                          selectedProofState === 'confirmed'
                            ? 'text-[var(--ok)]'
                            : selectedProofState === 'unresponsive'
                              ? 'text-[var(--bad)]'
                              : 'text-[var(--ink)]'
                        }
                      >
                        {V.proofStates[selectedProofState]}
                      </strong>
                    </div>
                  </div>
                  <p className="mt-1 text-[12px] leading-relaxed text-[var(--ink-3)]">
                    {V.proofHints[selectedProofState]}
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {selectedProofState !== 'confirmed' && (
                      <button
                        type="button"
                        onClick={() => {
                          updateSelectedDealField('proofState', 'confirmed');
                          toast.success('Deal marked as mutually confirmed.');
                        }}
                        className="primary !min-h-[34px] !px-3 text-[12px]"
                      >
                        <Check size={13} aria-hidden="true" />
                        {V.markConfirmedBtn}
                      </button>
                    )}
                    {(selectedProofState === 'vault_only' || selectedProofState === 'link_sent') && (
                      <button
                        type="button"
                        onClick={handleFallbackWhatsAppFromVault}
                        className="secondary !min-h-[34px] !px-3 text-[12px]"
                      >
                        <MessageCircle size={13} aria-hidden="true" />
                        {V.fallbackWaNow}
                      </button>
                    )}
                    {selectedProofState !== 'confirmed' && selectedProofState !== 'unresponsive' && (
                      <button
                        type="button"
                        onClick={handleMarkNoReplyEscalate}
                        className="secondary !min-h-[34px] !px-3 text-[12px]"
                      >
                        <Scale size={13} aria-hidden="true" />
                        {V.markNoReplyBtn}
                      </button>
                    )}
                  </div>
                </div>

                {/* Live Inline Deal Particulars Editor */}
                {editingDeal && (
                  <div className="mt-4 rounded-[var(--r-sm)] border border-[var(--accent)] bg-[var(--bg)] p-4">
                    <p className="text-[12px] text-[var(--ink-3)]">
                      Edits save immediately and sync into all 5 Dispute Escalation notices.
                    </p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <label className="!m-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)] sm:col-span-2">
                        <span>Deal title</span>
                        <input
                          type="text"
                          value={selectedDeal.title}
                          onChange={(e) => updateSelectedDealField('title', e.target.value)}
                          className="!h-[40px] rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--surface)] px-3 text-[14px] text-[var(--ink)]"
                        />
                      </label>
                      <label className="!m-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
                        <span>Counterparty</span>
                        <input
                          type="text"
                          value={selectedDeal.counterparty}
                          onChange={(e) => updateSelectedDealField('counterparty', e.target.value)}
                          className="!h-[40px] rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--surface)] px-3 text-[14px] text-[var(--ink)]"
                        />
                      </label>
                      <label className="!m-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
                        <span>Your name</span>
                        <input
                          type="text"
                          value={selectedDeal.yourName}
                          onChange={(e) => updateSelectedDealField('yourName', e.target.value)}
                          className="!h-[40px] rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--surface)] px-3 text-[14px] text-[var(--ink)]"
                        />
                      </label>
                      <label className="!m-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
                        <span>Total ({selectedDeal.currency})</span>
                        <input
                          type="number"
                          min={0}
                          value={selectedDeal.totalAmount}
                          onChange={(e) => updateSelectedDealField('totalAmount', Math.max(0, Number(e.target.value) || 0))}
                          className="!h-[40px] rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--surface)] px-3 text-[14px] tabular-nums text-[var(--ink)]"
                        />
                      </label>
                      <label className="!m-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
                        <span>Paid so far ({selectedDeal.currency})</span>
                        <input
                          type="number"
                          min={0}
                          value={selectedDeal.paidAmount}
                          onChange={(e) => {
                            const nextPaid = Math.max(0, Number(e.target.value) || 0);
                            updateSelectedDealField('paidAmount', nextPaid);
                            setDisputeAmount(nextPaid || selectedDeal.totalAmount);
                          }}
                          className="!h-[40px] rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--surface)] px-3 text-[14px] tabular-nums text-[var(--ink)]"
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>

              {/* Clean 3-Tab Segmented Switcher (Zero overflow on 390px mobile!) */}
              <div className="grid grid-cols-3 gap-1 rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--surface)] p-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('timeline')}
                  className={`!min-h-[38px] !px-2 !py-1.5 rounded-[4px] text-[13px] font-medium transition ${
                    activeTab === 'timeline'
                      ? 'bg-[var(--accent)] !text-[var(--on-accent)]'
                      : 'bg-transparent !text-[var(--ink-2)] hover:!text-[var(--ink)]'
                  }`}
                >
                  {V.tabTimeline} ({selectedDeal.entries.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('add')}
                  className={`!min-h-[38px] !px-2 !py-1.5 rounded-[4px] text-[13px] font-medium transition ${
                    activeTab === 'add'
                      ? 'bg-[var(--accent)] !text-[var(--on-accent)]'
                      : 'bg-transparent !text-[var(--ink-2)] hover:!text-[var(--ink)]'
                  }`}
                >
                  {V.tabAddProof}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('dispute')}
                  className={`!min-h-[38px] !px-2 !py-1.5 rounded-[4px] text-[13px] font-medium transition ${
                    activeTab === 'dispute'
                      ? 'bg-[var(--accent)] !text-[var(--on-accent)]'
                      : 'bg-transparent !text-[var(--ink-2)] hover:!text-[var(--ink)]'
                  }`}
                >
                  {V.tabDisputes}
                </button>
              </div>

              {/* TAB 1: Evidence Timeline */}
              {activeTab === 'timeline' && (
                <div className="space-y-3">
                  {selectedDeal.entries.map((entry, idx) => (
                    <article
                      key={entry.id}
                      className="rounded-[var(--r)] border border-[var(--rule)] bg-[var(--surface)] p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-[var(--accent)]">
                            #{String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="text-[var(--ink-3)]">{EVIDENCE_KIND_LABELS[entry.kind]}</span>
                          <span className="text-[var(--ink-3)]">
                            ·{' '}
                            {new Date(entry.createdAt).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </span>
                        </div>
                        {typeof entry.amount === 'number' && entry.amount > 0 && (
                          <span className="font-semibold tabular-nums text-[var(--ink)]">
                            {formatCurrencyAmount(entry.amount, selectedDeal.currency)}
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1.5 text-[16px] font-semibold text-[var(--ink)]">{entry.title}</h3>
                      <p className="mt-1 text-[13px] leading-relaxed text-[var(--ink-2)]">{entry.summary}</p>

                      {entry.utrOrRef && (
                        <div className="mt-2 text-[12px] text-[var(--ink-2)]">
                          UTR / Ref: <span className="font-mono font-medium text-[var(--ink)]">{entry.utrOrRef}</span>
                        </div>
                      )}

                      {entry.attachments && entry.attachments.length > 0 ? (
                        <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                          {entry.attachments.map((att) => (
                            <VaultAttachmentTile key={att.id} att={att} />
                          ))}
                        </div>
                      ) : entry.attachmentName ? (
                        <div className="mt-2 flex items-center gap-1.5 text-[12px] text-[var(--ink-2)]">
                          <Paperclip size={13} aria-hidden="true" />
                          <span>
                            <strong>{entry.attachmentName}</strong>
                            {entry.attachmentHash && (
                              <span className="ml-1 font-mono text-[11px] text-[var(--ink-3)]">
                                ({entry.attachmentHash.slice(0, 12)}…)
                              </span>
                            )}
                          </span>
                        </div>
                      ) : null}

                      <details className="mt-3 border-t border-[var(--rule)] pt-2 text-[11px] text-[var(--ink-3)]">
                        <summary className="cursor-pointer select-none list-none inline-flex items-center gap-1 hover:text-[var(--ink-2)]">
                          <Link2 size={11} aria-hidden="true" />
                          <span>{V.proofCodeToggle} · Tamper-checked</span>
                        </summary>
                        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10px]">
                          <span>Prev: {entry.prevHash.slice(0, 12)}…</span>
                          <span>Seal: {entry.entryHash.slice(0, 20)}…</span>
                        </div>
                      </details>
                    </article>
                  ))}
                </div>
              )}

              {/* TAB 2: Add Proof (Photos, Videos, UTRs) */}
              {activeTab === 'add' && (
                <form
                  onSubmit={handleSealEntry}
                  className="rounded-[var(--r)] border border-[var(--rule)] bg-[var(--surface)] p-4 md:p-5"
                >
                  <h3 className="text-[18px]">{V.addProofHeading}</h3>
                  <p className="mt-1 text-[12px] text-[var(--ink-3)]">{V.addProofSub}</p>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <label className="!m-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
                      <span>Evidence type</span>
                      <select
                        value={entryKind}
                        onChange={(e) => setEntryKind(e.target.value as EvidenceKind)}
                        className="!h-[42px] rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)]"
                      >
                        {(Object.keys(EVIDENCE_KIND_LABELS) as EvidenceKind[]).map((k) => (
                          <option key={k} value={k}>
                            {EVIDENCE_KIND_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="!m-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
                      <span>Evidence title</span>
                      <input
                        type="text"
                        required
                        value={entryTitle}
                        onChange={(e) => setEntryTitle(e.target.value)}
                        placeholder="e.g. Key handover walkthrough video"
                        className="!h-[42px] rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)]"
                      />
                    </label>
                    <label className="!m-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
                      <span>Payment UTR / ref (optional)</span>
                      <input
                        type="text"
                        value={entryUtr}
                        onChange={(e) => setEntryUtr(e.target.value)}
                        placeholder="e.g. UPI9988776655"
                        className="!h-[42px] rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)]"
                      />
                    </label>
                    <label className="!m-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
                      <span>Amount ({selectedDeal.currency}, optional)</span>
                      <input
                        type="number"
                        min={0}
                        value={entryAmount}
                        onChange={(e) => setEntryAmount(e.target.value)}
                        placeholder="e.g. 25500"
                        className="!h-[42px] rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] px-3 text-[14px] tabular-nums text-[var(--ink)]"
                      />
                    </label>
                  </div>

                  <label className="!m-0 mt-3 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
                    <span>What happened / factual record</span>
                    <textarea
                      rows={3}
                      required
                      value={entrySummary}
                      onChange={(e) => setEntrySummary(e.target.value)}
                      placeholder="Describe the exact timestamped event, confirmation reply, meter reading, or defect..."
                      className="rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] p-3 text-[14px] text-[var(--ink)]"
                    />
                  </label>

                  <div className="mt-3 rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[12px] text-[var(--ink-2)]">
                        <FileText size={14} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
                        <span>Photos, videos, call recordings (MP3/M4A/WAV), voice notes, or PDFs</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <VoiceRecorderButton
                          onRecorded={(file) => stageSelectedFiles([file])}
                          label={V.recordVoiceBtn}
                          stopLabel={V.stopVoiceBtn}
                        />
                        <label className="secondary !m-0 !inline-flex !min-h-[36px] cursor-pointer items-center gap-1.5 !px-3 text-[12px]">
                          <span>{V.attachBtn}</span>
                          <input
                            type="file"
                            accept="image/*,video/*,audio/*,application/pdf,.m4a,.mp3,.wav,.ogg,.amr,.opus"
                            multiple
                            onChange={handleFileSelect}
                            className="sr-only"
                          />
                        </label>
                      </div>
                    </div>
                    {stagedFiles.length > 0 && (
                      <ul className="mt-2.5 space-y-1.5 border-t border-[var(--rule)] pt-2">
                        {stagedFiles.map((sf) => (
                          <li
                            key={sf.id}
                            className="flex items-center justify-between gap-2 rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--surface)] px-2.5 py-1.5 text-[12px]"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              {sf.kind === 'video' ? (
                                <Film size={13} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
                              ) : sf.kind === 'audio' ? (
                                <Mic size={13} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
                              ) : sf.kind === 'photo' ? (
                                <ImageIcon size={13} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
                              ) : (
                                <FileText size={13} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
                              )}
                              <span className="truncate font-medium text-[var(--ink)]">{sf.name}</span>
                              <span className="shrink-0 text-[11px] text-[var(--ink-3)]">{formatFileSize(sf.size)}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeStagedFile(sf.id)}
                              aria-label={`Remove ${sf.name}`}
                              className="!min-h-[26px] !px-1.5 !text-[var(--ink-3)] hover:!text-[var(--bad)]"
                            >
                              <Trash2 size={13} />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="mt-4 flex justify-end">
                    <button type="submit" disabled={sealing} className="primary !min-h-[42px] !px-5 text-[14px]">
                      <ShieldCheck size={15} aria-hidden="true" />
                      {sealing ? 'Sealing…' : V.sealBtn}
                    </button>
                  </div>
                </form>
              )}

              {/* TAB 3: 5-Stage Dispute Escalator */}
              {activeTab === 'dispute' && (
                <div className="space-y-4">
                  <div className="rounded-[var(--r)] border border-[var(--rule)] bg-[var(--surface)] p-4 md:p-5">
                    <h3 className="text-[18px]">{V.disputeHeading}</h3>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <label className="!m-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
                        <span>What went wrong?</span>
                        <select
                          value={breachType}
                          onChange={(e) => setBreachType(e.target.value as DisputeBreachType)}
                          className="!h-[42px] rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] px-3 text-[14px] text-[var(--ink)]"
                        >
                          {(Object.keys(BREACH_LABELS) as DisputeBreachType[]).map((b) => (
                            <option key={b} value={b}>
                              {BREACH_LABELS[b]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="!m-0 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
                        <span>Amount in dispute ({selectedDeal.currency})</span>
                        <input
                          type="number"
                          min={0}
                          value={disputeAmount}
                          onChange={(e) => setDisputeAmount(Math.max(0, Number(e.target.value) || 0))}
                          className="!h-[42px] rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] px-3 text-[14px] tabular-nums text-[var(--ink)]"
                        />
                      </label>
                    </div>
                    <label className="!m-0 mt-3 flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
                      <span>Specific facts to include</span>
                      <textarea
                        rows={2}
                        value={breachSummary}
                        onChange={(e) => setBreachSummary(e.target.value)}
                        placeholder="e.g. Keys returned on 12th with walkthrough video; landlord still withholding deposit."
                        className="rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] p-3 text-[14px] text-[var(--ink)]"
                      />
                    </label>
                  </div>

                  {/* Horizontal swipeable stage buttons on mobile, 5-col grid on desktop */}
                  <div className="flex gap-2 overflow-x-auto pb-1 sm:grid sm:grid-cols-5 sm:overflow-visible">
                    {disputeStages.map((st) => {
                      const active = st.stage === activeStageNum;
                      return (
                        <button
                          key={st.stage}
                          type="button"
                          onClick={() => setActiveStageNum(st.stage)}
                          className={`min-w-[116px] shrink-0 rounded-[var(--r-sm)] border p-2.5 text-left transition sm:min-w-0 ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--surface-2)] ring-1 ring-[var(--accent)]'
                              : 'border-[var(--rule)] bg-[var(--surface)] hover:border-[var(--rule-strong)]'
                          }`}
                        >
                          <div className="text-[11px] font-semibold uppercase tracking-wider !text-[var(--ink-3)]">
                            Stage {st.stage}
                          </div>
                          <div className="mt-0.5 text-[13px] font-semibold leading-tight !text-[var(--ink)]">
                            {st.title.split('(')[0].trim()}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {currentStage && (
                    <div className="rounded-[var(--r)] border border-[var(--rule)] bg-[var(--surface)] p-4 md:p-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="text-[11px] uppercase tracking-wider text-[var(--ink-3)]">
                            Stage {currentStage.stage} · {currentStage.channel}
                          </div>
                          <h4 className="mt-1 text-[19px] text-[var(--ink)]">{currentStage.title}</h4>
                        </div>
                        <span className="text-[12px] text-[var(--ink-3)]">Tone: {currentStage.tone}</span>
                      </div>

                      <div className="mt-2.5 rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] px-3 py-2 text-[12px] text-[var(--ink-2)]">
                        <strong className="text-[var(--ink)]">Recommended Timing:</strong> {currentStage.timing}
                      </div>

                      <pre className="mt-3 max-h-[280px] overflow-auto whitespace-pre-wrap rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] p-3.5 font-sans text-[13px] leading-relaxed text-[var(--ink)]">
                        {currentStage.body}
                      </pre>

                      <div className="mt-3.5 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => copyStageNotice(currentStage.stage, currentStage.body)}
                          className="primary !min-h-[40px] !px-4 text-[13px]"
                        >
                          {copiedStage === currentStage.stage ? <Check size={14} /> : <Copy size={14} />}
                          {copiedStage === currentStage.stage ? 'Copied' : V.copyNotice}
                        </button>
                        {currentStage.stage <= 2 && (
                          <a
                            href={`https://wa.me/?text=${encodeURIComponent(currentStage.body)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="secondary !min-h-[40px] !px-4 text-[13px]"
                          >
                            <Send size={14} aria-hidden="true" />
                            {V.sendWa}
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={exportDossier}
                          className="secondary !min-h-[40px] !px-4 text-[13px]"
                        >
                          <Download size={14} aria-hidden="true" />
                          {V.exportDossier}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
