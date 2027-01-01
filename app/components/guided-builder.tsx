'use client';

import {usePages} from '@/app/use-work';
import {usePlace} from '@/app/use-place';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {toast} from '../toast';
import {ArrowRight, Check, Copy, MessageCircle, Zap} from 'lucide-react';
import type {Scope} from '@/lib/scope';
import {handToEditor} from '@/lib/deal-draft';
import {JURISDICTIONS, jurisdictionById, type JurisdictionId} from '@/lib/legal-shield';
import {
  GUIDED_PACKS,
  buildGuidedScope,
  guidedPackById,
  type GuidedPackId,
} from '@/lib/protection-packs';

type GuidedBuilderProps = {
  /** When mounted inside the workspace editor, applies the built scope immediately without navigating. */
  onBuild?: (scope: Scope, whatsappRecap: string) => void;
  initialPackId?: GuidedPackId;
  compact?: boolean;
};

export default function GuidedBuilder({
  onBuild,
  initialPackId = 'rental-deposit',
  compact = false,
}: GuidedBuilderProps) { const {w, say} = usePages();
  const router = useRouter();
  const [packId, setPackId] = useState<GuidedPackId>(initialPackId);
  const place = usePlace(), [picked, setJurisdiction] = useState<JurisdictionId | null>(null);
  // India and the US have their own rules here; anyone else starts with general practice in their own currency.
  const jurisdiction: JurisdictionId = picked ?? (place.india ? 'IN-GEN' : place.code === 'US' ? 'US-GEN' : 'XX');
  const pack = guidedPackById(packId);
  const jRule = jurisdictionById(jurisdiction), currency = jRule.country === 'XX' ? place.currency : jRule.currency;

  const [subject, setSubject] = useState('');
  const [party, setParty] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('');
  const [extra, setExtra] = useState('');

  function pickPack(nextId: GuidedPackId) {
    setPackId(nextId);
    setExtra('');
  }

  function pickJurisdiction(nextJ: JurisdictionId) {
    setJurisdiction(nextJ);
  }

  const built = buildGuidedScope({
    packId,
    jurisdiction,
    currency,
    subject: subject.trim(),
    party: party.trim(),
    amount: Number(amount) || 0,
    date,
    extra: extra.trim() || undefined,
  });

  function handleBuild() {
    if (onBuild) {
      onBuild(built.scope, built.whatsappRecap);
      return;
    }
    if (handToEditor(built.scope, location.pathname)) router.push('/?guided=1');
    else toast.error(w('This browser does not allow the draft to be passed to the editor.'));
  }

  async function copyWhatsApp() {
    try {
      await navigator.clipboard.writeText(built.whatsappRecap);
      toast.success(w('WhatsApp confirmation recap copied.'));
    } catch {
      toast.error(w('Copy failed. Please try again.'));
    }
  }

  return (
    <section
      className={compact ? 'guided-builder is-compact' : 'guided-builder'}
      aria-labelledby="guided-builder-heading"
    >
      <div className="guided-head">
        <div>
          <h2 id="guided-builder-heading" className="h-sub">{w('Answer four questions to get a first draft')}</h2>
        </div>
        <label className="guided-region">
          <span className="sr-only">{w('Jurisdiction')}</span>
          <select
            value={jurisdiction}
            onChange={e => pickJurisdiction(e.target.value as JurisdictionId)}
            aria-label={w('Jurisdiction')}
          >
            <optgroup label={w('India')}>
              {JURISDICTIONS.filter(j => j.country === 'IN').map(j => (
                <option key={j.id} value={j.id}>
                  {say(j.label)}
                </option>
              ))}
            </optgroup>
            <optgroup label={w('United States')}>
              {JURISDICTIONS.filter(j => j.country === 'US').map(j => (
                <option key={j.id} value={j.id}>
                  {say(j.label)}
                </option>
              ))}
            </optgroup>
            <optgroup label={w('Other countries')}>
              {JURISDICTIONS.filter(j => j.country === 'XX').map(j => <option key={j.id} value={j.id}>{say(j.label)}</option>)}
            </optgroup>
          </select>
        </label>
      </div>

      <div className="guided-packs" role="group" aria-label={w('Choose agreement type')}>
        {GUIDED_PACKS.map(p => {
          const active = packId === p.id;
          return (
            <button
              key={p.id}
              type="button"
              className={`guided-pack-btn${active ? ' is-selected' : ''}`}
              aria-pressed={active}
              onClick={() => pickPack(p.id)}
            >
              <span className="guided-pack-top">
                <strong>{say(p.title)}</strong>
                {active && <Check size={16} aria-hidden="true" />}
              </span>
              <span className="fine flush">{say(p.subtitle)}</span>
            </button>
          );
        })}
      </div>

      <div className="two-col gap-top">
        <label>
          {say(pack.subjectLabel)}
          <input
            value={subject}
            onChange={e => setSubject(e.target.value)}
            placeholder={say(pack.subjectPlaceholder)}
          />
        </label>
        <label>
          {say(pack.partyLabel)}
          <input
            value={party}
            onChange={e => setParty(e.target.value)}
            placeholder={say(pack.partyPlaceholder)}
          />
        </label>
      </div>

      <div className="three-col">
        <label>
          {say(pack.amountLabel)} ({currency})
          <input
            type="number"
            min={0}
            value={amount}
            onChange={e => setAmount(e.target.value)}
          />
        </label>
        <label>{w('Target / move-in / event date')}<input
            type="date"
            value={date}
            onChange={e => setDate(e.target.value)}
          /></label>
        <label>
          {say(pack.extraLabel)} <span className="quiet">{w('· optional')}</span>
          <input
            value={extra}
            onChange={e => setExtra(e.target.value)}
            placeholder={say(pack.extraPlaceholder)}
          />
        </label>
      </div>

      <div className="guided-summary gap-top">
        <div className="guided-summary-info">
          <p className="fine flush">{w('{n} items to check, what is not included, and a note on the rules in {place}. Change anything before you send it.', {n: built.scope.items?.length ?? 0, place: say(jRule.label)})}</p>
          <p className="fine flush">{say(pack.lowFrictionTip)}</p>
        </div>
        <div className="actions">
          <button type="button" className="primary" onClick={handleBuild}>
            <Zap size={15} aria-hidden="true" />
            {onBuild ? w('Use this draft') : w('Open in editor')}
            <ArrowRight size={15} aria-hidden="true" />
          </button>
          <button type="button" className="secondary" onClick={() => void copyWhatsApp()}><Copy size={14} aria-hidden="true" />{w('Copy WhatsApp message')}</button>
          <a
            className="help-link"
            href={'https://wa.me/?text=' + encodeURIComponent(built.whatsappRecap)}
            target="_blank"
            rel="noreferrer"
          ><MessageCircle size={14} aria-hidden="true" />{' '}{w('Open WhatsApp')}</a>
        </div>
      </div>
    </section>
  );
}
