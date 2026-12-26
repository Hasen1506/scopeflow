'use client';
import {useDeferredValue, useMemo, useState} from 'react';
import {AlertTriangle, ArrowUpRight, Info, OctagonAlert, ShieldCheck, Sparkles, Wand2} from 'lucide-react';
import {toast} from 'sonner';
import {applySmartFix, issueTargetField, lintScope, type LintIssue} from '@/lib/lint';
import {scopeFieldCopy} from '@/lib/editor';
import {summarizeScopeForAdvisor} from '@/lib/advisor-patch';
import type {Scope} from '@/lib/scope';
import {clarityVerdict} from '@/lib/a11y';
import {SettledStatus} from './a11y';
import {openAdvisorDrawer, useAdvisorAvailable} from './components/advisor-chat';

const icons = {error: OctagonAlert, warn: AlertTriangle, info: Info};

function personaForScope(scope: Scope): 'wedding-planner' | 'rights-shield' | 'scope-coach' {
  const kind = scopeFieldCopy(scope).kind;
  if (kind === 'event') return 'wedding-planner';
  if (kind === 'rental') return 'rights-shield';
  return 'scope-coach';
}

function fieldLabelForTarget(target: string, scope: Scope): string {
  const copy = scopeFieldCopy(scope);
  switch (target) {
    case 'notes': return copy.notes;
    case 'exclusions': return copy.exclusions;
    case 'payment_terms': return 'Payment terms';
    case 'tax_label': return 'Tax name';
    case 'fee': return copy.fee;
    case 'revisions': return copy.revisions;
    case 'due': return copy.due;
    case 'items': return 'Deliverables';
    case 'client_inputs': return 'Inputs needed';
    default: return 'Field';
  }
}

/** Live clarity check for the draft. Advisory only: it never blocks saving. */
export function LintPanel({
  scope,
  onApply,
  onFocusField,
}: {
  scope: Scope;
  onApply?: (next: Scope, summary?: string) => void;
  onFocusField?: (field: string, itemId?: string, subfield?: 'title' | 'acceptance') => void;
}) {
  const [open, setOpen] = useState(false), aiOn = useAdvisorAvailable();
  const deferredScope = useDeferredValue(scope);
  const result = useMemo(() => lintScope(deferredScope), [deferredScope]);
  const serious = result.issues.filter(i => i.severity !== 'info').length;
  const trapCount = result.issues.filter(i => i.rule === 'vertical-trap').length;
  const shown = open ? result.issues : result.issues.filter(i => i.severity !== 'info').slice(0, 5);

  const askAiForIssue = (issue: LintIssue) => {
    openAdvisorDrawer({
      persona: personaForScope(scope),
      mode: 'editor',
      contextSummary: summarizeScopeForAdvisor(scope),
      prompt: `Please address this clarity check item in my current draft and return a ready-to-apply patch:\n• ${issue.message}${issue.fix ? `\n• Guidance: ${issue.fix}` : ''}`,
    });
  };

  const askAiForAll = () => {
    const list = result.issues.slice(0, 6).map(i => `- ${i.message}`).join('\n');
    openAdvisorDrawer({
      persona: personaForScope(scope),
      mode: 'editor',
      contextSummary: summarizeScopeForAdvisor(scope),
      prompt: `Please tighten my current agreement draft to address these clarity suggestions and return a ready-to-apply contractlock-patch:\n${list}`,
    });
  };

  return (
    // UX-C42: no live region on the panel (it re-scores on every keystroke). Only a change of verdict is spoken,
    // once it has held for a second, through a visually hidden status line.
    <section className={'lint grade-' + result.grade.replace(' ', '-')} aria-label="Clarity and trap check">
      <SettledStatus message={clarityVerdict(result.grade)} />
      <div className="small-title">
        <strong>
          <ShieldCheck size={16} /> Clarity {result.score}/100 · {result.grade}
          {trapCount > 0 && (
            <span className="lint-trap-pill">
              {trapCount} {trapCount === 1 ? 'trap / safeguard' : 'traps & safeguards'} to address
            </span>
          )}
        </strong>
        <div className="lint-head-actions">
          {aiOn && result.issues.length > 0 && (
            <button type="button" className="link-button lint-ai-all" onClick={askAiForAll}>
              <Sparkles size={13} aria-hidden="true" /> Fix with AI Advisor
            </button>
          )}
          {result.issues.length > 0 && (
            <button type="button" className="link-button" onClick={() => setOpen(x => !x)}>
              {open ? 'Show fewer' : `Show all ${result.issues.length}`}
            </button>
          )}
        </div>
      </div>
      {result.issues.length === 0 && <p className="fine">No ambiguity or missing safeguards found. Both sides should read this the same way.</p>}
      {result.issues.length > 0 && !open && serious === 0 && (
        <p className="fine">
          {result.issues.length} optional clarity {result.issues.length === 1 ? 'suggestion' : 'suggestions'} available.{' '}
          <button type="button" className="link-button" onClick={() => setOpen(true)}>Review &amp; address</button>
        </p>
      )}
      <ul>
        {shown.map((issue, n) => {
          const Icon = icons[issue.severity];
          const smart = onApply ? applySmartFix(scope, issue) : null;
          const target = issueTargetField(issue);
          const targetLabel = fieldLabelForTarget(target, scope);
          return (
            <li key={issue.rule + n} className={'lint-' + issue.severity}>
              <Icon size={15} />
              <div className="lint-item-body">
                <span>
                  {issue.message}
                  {issue.fix && <span className="quiet"> {issue.fix}</span>}
                </span>
                <div className="lint-actions" role="group" aria-label="Address suggestion">
                  {smart && onApply && (
                    <button
                      type="button"
                      className="lint-act-btn is-primary"
                      onClick={() => {
                        onApply(smart.next, smart.summary);
                        toast.success(smart.summary);
                      }}
                    >
                      <Wand2 size={12} aria-hidden="true" />
                      <span>Address: {smart.label}</span>
                    </button>
                  )}
                  {aiOn && <button
                    type="button"
                    className="lint-act-btn"
                    onClick={() => askAiForIssue(issue)}
                  >
                    <Sparkles size={12} aria-hidden="true" />
                    <span>Draft with AI</span>
                  </button>}
                  {onFocusField && (
                    <button
                      type="button"
                      className="lint-act-btn"
                      onClick={() => onFocusField(target, issue.item_id, issue.subfield)}
                    >
                      <ArrowUpRight size={12} aria-hidden="true" />
                      <span>Edit {targetLabel}</span>
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
