'use client';
import {useDeferredValue, useMemo, useState} from 'react';
import {AlertTriangle, ArrowUpRight, Info, OctagonAlert, ShieldCheck, Sparkles, Wand2} from 'lucide-react';
import {toast} from './toast';
import {applySmartFix, issueTargetField, lintScope, type LintIssue} from '@/lib/lint';
import {scopeFieldCopy} from '@/lib/editor';
import {summarizeScopeForAdvisor} from '@/lib/advisor-patch';
import type {Scope} from '@/lib/scope';
import {clarityVerdict} from '@/lib/a11y';
import {SettledStatus} from './a11y';
import {useWork} from './use-work';
import {openAdvisorDrawer, useAdvisorAvailable} from './components/advisor';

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
  const [open, setOpen] = useState(false), aiOn = useAdvisorAvailable(), {w, say} = useWork();
  const deferredScope = useDeferredValue(scope);
  const result = useMemo(() => lintScope(deferredScope, undefined, say), [deferredScope, say]);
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
    <section className={'lint grade-' + result.grade.replace(' ', '-')} aria-label={w('Clarity and trap check')}>
      <SettledStatus message={say(clarityVerdict(result.grade))} />
      <div className="small-title">
        <strong>
          <ShieldCheck size={16} /> {w('Clarity {n}/100', {n: result.score})} · {say(result.grade)}
          {trapCount > 0 && (
            <span className="lint-trap-pill">
              {trapCount === 1 ? w('1 usual trap to close') : w('{n} usual traps to close', {n: trapCount})}
            </span>
          )}
        </strong>
        <div className="lint-head-actions">
          {aiOn && result.issues.length > 0 && (
            <button type="button" className="link-button lint-ai-all" onClick={askAiForAll}>
              <Sparkles size={13} aria-hidden="true" /> {w('Fix with AI Advisor')}
            </button>
          )}
          {result.issues.length > 0 && (
            <button type="button" className="link-button" onClick={() => setOpen(x => !x)}>
              {open ? w('Show fewer') : w('Show all {n}', {n: result.issues.length})}
            </button>
          )}
        </div>
      </div>
      {result.issues.length === 0 && <p className="fine">{w('Nothing unclear or missing found. Both sides should read this the same way.')}</p>}
      {result.issues.length > 0 && !open && serious === 0 && (
        <p className="fine">
          {result.issues.length === 1 ? w('1 small suggestion.') : w('{n} small suggestions.', {n: result.issues.length})}{' '}
          <button type="button" className="link-button" onClick={() => setOpen(true)}>{w('Look at them')}</button>
        </p>
      )}
      <ul>
        {shown.map((issue, n) => {
          const Icon = icons[issue.severity];
          const smart = onApply ? applySmartFix(scope, issue, say) : null;
          const target = issueTargetField(issue);
          const targetLabel = fieldLabelForTarget(target, scope);
          return (
            <li key={issue.rule + n} className={'lint-' + issue.severity}>
              <Icon size={15} />
              <div className="lint-item-body">
                <span>
                  {say(issue.message)}
                  {issue.fix && <span className="quiet"> {say(issue.fix)}</span>}
                </span>
                <div className="lint-actions" role="group" aria-label={w('Address suggestion')}>
                  {smart && onApply && (
                    <button
                      type="button"
                      className="lint-act-btn is-primary"
                      onClick={() => {
                        onApply(smart.next, smart.summary);
                        toast.success(say(smart.summary));
                      }}
                    >
                      <Wand2 size={12} aria-hidden="true" />
                      <span>{w('Address: {how}', {how: say(smart.label)})}</span>
                    </button>
                  )}
                  {aiOn && <button
                    type="button"
                    className="lint-act-btn"
                    onClick={() => askAiForIssue(issue)}
                  >
                    <Sparkles size={12} aria-hidden="true" />
                    <span>{w('Draft with AI')}</span>
                  </button>}
                  {onFocusField && (
                    <button
                      type="button"
                      className="lint-act-btn"
                      onClick={() => onFocusField(target, issue.item_id, issue.subfield)}
                    >
                      <ArrowUpRight size={12} aria-hidden="true" />
                      <span>{w('Edit {field}', {field: say(targetLabel)})}</span>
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
