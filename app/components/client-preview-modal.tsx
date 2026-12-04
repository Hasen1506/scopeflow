'use client';

import {useMemo, useState} from 'react';
import {toast} from 'sonner';
import {
  CheckCircle2,
  Copy,
  Eye,
  Lock,
  MessageCircle,
  Monitor,
  RotateCcw,
  Smartphone,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import {Tabs, TabsContent, TabsList, TabsTrigger} from '@/components/ui/tabs';
import {Paper} from '../ui';
import {formatMoney, itemsOf, type Scope} from '@/lib/scope';
import {computable, totals} from '@/lib/money';
import {useAppLang} from './app-lang-provider';
import {buildLocalizedRecap} from '@/lib/i18n/app-strings';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scope: Scope;
  version?: number;
};

async function sha256Hex(payload: string): Promise<string> {
  const bytes = new TextEncoder().encode(payload);
  const buf = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(buf))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function ClientPreviewBody({scope, version}: {scope: Scope; version: number}) {
  const {lang} = useAppLang();
  const [viewport, setViewport] = useState<'desktop' | 'phone'>('desktop');
  const [reviewerName, setReviewerName] = useState(scope.client || '');
  const [consent, setConsent] = useState(false);
  const [changeNote, setChangeNote] = useState('');
  const [decision, setDecision] = useState<
    | null
    | {kind: 'approved'; by: string; at: string; fingerprint: string}
    | {kind: 'changes_requested'; by: string; at: string; note: string}
  >(null);
  const [busy, setBusy] = useState(false);

  const safeScope = useMemo(() => computable(scope), [scope]);
  const moneyTotals = useMemo(() => totals(safeScope), [safeScope]);

  const whatsappSummary = useMemo(() => {
    const items = itemsOf(safeScope).slice(0, 4);
    const totalAmt = moneyTotals.total;
    const advPct = safeScope.deposit_pct ?? safeScope.milestones?.[0]?.pct ?? 0;
    const advAmt = Math.round((totalAmt * advPct) / 100);
    const balAmt = Math.max(0, totalAmt - advAmt);
    const safeguards = [
      ...items.map(i => `${i.title}${i.acceptance ? ` (${i.acceptance})` : ''}`),
      safeScope.exclusions ? `Excluded: ${safeScope.exclusions.slice(0, 120)}` : '',
      safeScope.payment_terms ? `Payment: ${safeScope.payment_terms}` : '',
    ].filter(Boolean);
    return buildLocalizedRecap({
      lang,
      counterparty: safeScope.client || 'there',
      dealTitle: safeScope.title || 'our agreement',
      totalFormatted: formatMoney(totalAmt, safeScope.currency) + (moneyTotals.tax_pct > 0 ? ` (incl. ${moneyTotals.tax_label} ${moneyTotals.tax_pct}%)` : ''),
      advanceFormatted: formatMoney(advAmt, safeScope.currency),
      advancePct: advPct,
      balanceFormatted: formatMoney(balAmt, safeScope.currency),
      balancePct: Math.max(0, 100 - advPct),
      date: safeScope.due || 'As agreed',
      safeguards,
    });
  }, [lang, safeScope, moneyTotals]);

  async function simulateApprove() {
    const name = reviewerName.trim();
    if (name.length < 2) {
      toast.error('Enter a reviewer name (at least 2 characters) to test approval.');
      return;
    }
    if (!consent) {
      toast.error('Check the confirmation box first.');
      return;
    }
    setBusy(true);
    try {
      const at = new Date().toISOString();
      const fingerprint = await sha256Hex(JSON.stringify({scope: safeScope, version, approved_by: name, at}));
      setDecision({kind: 'approved', by: name, at, fingerprint});
      toast.success('Demo approval recorded — this is the receipt both sides see.');
    } finally {
      setBusy(false);
    }
  }

  function simulateRequestChanges() {
    const name = reviewerName.trim() || safeScope.client || 'Reviewer';
    const note = changeNote.trim() || 'Please clarify the delivery date and add an itemized bill clause.';
    setDecision({kind: 'changes_requested', by: name, at: new Date().toISOString(), note});
    toast('Demo change request recorded.');
  }

  async function copyWhatsApp() {
    try {
      await navigator.clipboard.writeText(whatsappSummary);
      toast.success('WhatsApp message copied.');
    } catch {
      toast.error('Could not copy message.');
    }
  }

  return (
    <Tabs defaultValue="review" className="preview-modal-tabs">
      <div className="preview-modal-controls">
        <TabsList variant="line">
          <TabsTrigger value="review">Live review link (no login)</TabsTrigger>
          <TabsTrigger value="whatsapp">WhatsApp quick confirm</TabsTrigger>
        </TabsList>
        <div className="preview-viewport-switch" role="group" aria-label="Preview screen width">
          <button
            type="button"
            className={'hs-tab' + (viewport === 'desktop' ? ' is-active' : '')}
            aria-pressed={viewport === 'desktop'}
            onClick={() => setViewport('desktop')}
          >
            <Monitor size={13} aria-hidden="true" />
            <span>Desktop</span>
          </button>
          <button
            type="button"
            className={'hs-tab' + (viewport === 'phone' ? ' is-active' : '')}
            aria-pressed={viewport === 'phone'}
            onClick={() => setViewport('phone')}
          >
            <Smartphone size={13} aria-hidden="true" />
            <span>Phone</span>
          </button>
        </div>
      </div>

      <TabsContent value="review" className="preview-modal-body">
        <div className="preview-sim-banner">
          <Lock size={14} aria-hidden="true" />
          <span>
            Interactive test · Version {version} · What your vendor or client sees when they tap your review link (no account needed)
          </span>
        </div>

        <div className={'preview-stage' + (viewport === 'phone' ? ' is-phone' : '')}>
          <div className="preview-paper-wrap">
            <Paper
              scope={safeScope}
              version={version}
              status={decision?.kind ?? 'pending'}
            />
          </div>

          {decision?.kind === 'approved' ? (
            <div className="preview-decision-box is-approved" role="status">
              <div className="preview-decision-head">
                <CheckCircle2 size={20} aria-hidden="true" />
                <strong>Approved by {decision.by}</strong>
              </div>
              <p className="fine flush">
                Recorded at {new Date(decision.at).toLocaleString()} · Timestamped demo receipt (both sides get a copy)
              </p>
              <details className="gap-top">
                <summary className="fine">Show tamper-proof verification code</summary>
                <p className="fine mono flush preview-hash">{decision.fingerprint}</p>
              </details>
              <div className="actions gap-top">
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setDecision(null);
                    setConsent(false);
                  }}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  Reset test
                </button>
              </div>
            </div>
          ) : decision?.kind === 'changes_requested' ? (
            <div className="preview-decision-box is-changes" role="status">
              <strong>Changes requested by {decision.by}</strong>
              <p className="quote">{decision.note}</p>
              <div className="actions gap-top">
                <button type="button" className="secondary" onClick={() => setDecision(null)}>
                  <RotateCcw size={14} aria-hidden="true" />
                  Reset test
                </button>
              </div>
            </div>
          ) : (
            <div className="preview-sign-box">
              <p className="eyebrow flush">Try approving as {safeScope.client || 'the other side'}</p>
              <div className="two-col">
                <label>
                  Reviewer full name
                  <input
                    value={reviewerName}
                    onChange={e => setReviewerName(e.target.value)}
                    placeholder={safeScope.client || 'Name of person approving'}
                  />
                </label>
                <label>
                  Optional change note
                  <input
                    value={changeNote}
                    onChange={e => setChangeNote(e.target.value)}
                    placeholder="Only needed if requesting changes"
                  />
                </label>
              </div>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={e => setConsent(e.target.checked)}
                />
                I have read this locked summary and agree to the deliverables, exclusions, and payment terms.
              </label>
              <div className="actions gap-top">
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() => void simulateApprove()}
                >
                  <CheckCircle2 size={15} aria-hidden="true" />
                  Approve agreement
                </button>
                <button type="button" className="secondary" onClick={simulateRequestChanges}>
                  Request changes
                </button>
              </div>
            </div>
          )}
        </div>
      </TabsContent>

      <TabsContent value="whatsapp" className="preview-modal-body">
        <p className="quiet flush">
          If your vendor, landlord, or client prefers WhatsApp over opening a web link, send this short recap. Their
          “Confirmed” reply plus your bank UTR creates a clear written record.
        </p>
        <pre className="ladder-pre">{whatsappSummary}</pre>
        <div className="actions">
          <button type="button" className="primary" onClick={() => void copyWhatsApp()}>
            <Copy size={15} aria-hidden="true" />
            Copy WhatsApp message
          </button>
          <a
            className="secondary"
            href={'https://wa.me/?text=' + encodeURIComponent(whatsappSummary)}
            target="_blank"
            rel="noreferrer"
          >
            <MessageCircle size={15} aria-hidden="true" />
            Open in WhatsApp
          </a>
        </div>
      </TabsContent>
    </Tabs>
  );
}

export default function ClientPreviewModal({open, onOpenChange, scope, version = 1}: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="client-preview-dialog">
        <DialogTitle className="preview-modal-title">
          <Eye size={18} aria-hidden="true" />
          What your vendor or client sees
        </DialogTitle>
        <DialogDescription>
          Unlike your editor sheet, this is the interactive review link you share with the other side — test approving
          or requesting changes, switch between Desktop and Phone width, or copy a WhatsApp recap.
        </DialogDescription>
        {open && (
          <ClientPreviewBody
            key={`${scope.client}|${scope.title}|${version}`}
            scope={scope}
            version={version}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
