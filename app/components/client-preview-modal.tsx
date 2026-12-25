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

function ClientPreviewBody({scope, version}: {scope: Scope; version: number}) {
  const {lang} = useAppLang();
  const [viewport, setViewport] = useState<'desktop' | 'phone'>('desktop');
  const [reviewerName, setReviewerName] = useState(scope.client || '');
  const [consent, setConsent] = useState(false);
  const [changeNote, setChangeNote] = useState('');
  const [decision, setDecision] = useState<
    | null
    | {kind: 'approved'; by: string}
    | {kind: 'changes_requested'; by: string; note: string}
  >(null);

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

  // Nothing here is sent or saved: it shows the owner what the other person will go through.
  function simulateApprove() {
    const name = reviewerName.trim();
    if (name.length < 2) {
      toast.error('Your client has to type their name first. Try it.');
      return;
    }
    if (!consent) {
      toast.error('Your client has to tick the box first. Try it.');
      return;
    }
    setDecision({kind: 'approved', by: name});
  }

  function simulateRequestChanges() {
    const name = reviewerName.trim() || safeScope.client || 'Reviewer';
    const note = changeNote.trim();
    if (!note) { toast.error('Your client has to say what to change first. Try it.'); return; }
    setDecision({kind: 'changes_requested', by: name, note});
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
          <TabsTrigger value="review">Their page</TabsTrigger>
          <TabsTrigger value="whatsapp">WhatsApp message</TabsTrigger>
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
            Preview of version {version}. Nothing you do here is sent or saved.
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
                <strong>{decision.by} would see “Approved”</strong>
              </div>
              <p className="fine flush">
                On the real page their name, answer and the time are recorded, they can download a receipt, and you get an email. This was only a preview.
              </p>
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
                  Try again
                </button>
              </div>
            </div>
          ) : decision?.kind === 'changes_requested' ? (
            <div className="preview-decision-box is-changes" role="status">
              <strong>You would get this by email, and on the project</strong>
              <p className="quote">{decision.by}: “{decision.note}”</p>
              <div className="actions gap-top">
                <button type="button" className="secondary" onClick={() => setDecision(null)}>
                  <RotateCcw size={14} aria-hidden="true" />
                  Try again
                </button>
              </div>
            </div>
          ) : (
            <div className="preview-sign-box">
              <p className="eyebrow flush">Try it as {safeScope.client || 'your client'}</p>
              <div className="two-col">
                <label>
                  Name
                  <input
                    value={reviewerName}
                    onChange={e => setReviewerName(e.target.value)}
                    placeholder={safeScope.client || 'Name of person approving'}
                  />
                </label>
                <label>
                  What to change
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
                I have read this version.
              </label>
              <div className="actions gap-top">
                <button
                  type="button"
                  className="primary"
                  onClick={simulateApprove}
                >
                  <CheckCircle2 size={15} aria-hidden="true" />
                  Approve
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
          If they won’t open a link, you can send this summary yourself. Their reply stays in your chat, not in
          ContractLock, so keep it.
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
          What your client sees
        </DialogTitle>
        <DialogDescription>
          A preview of the page behind your link, on a desktop or a phone.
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
