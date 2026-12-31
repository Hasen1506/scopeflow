'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Markdown from 'react-markdown';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Check,
  MessageSquareText,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wand2,
  X,
  Zap,
  CalendarHeart,
  FileSignature,
} from 'lucide-react';
import { toast } from '../toast';
import { useWork } from '@/app/use-work';
import type { WorkKey } from '@/lib/i18n/work';
import { useAuth } from '@/lib/auth/client';
import { advisorAllowedOn, useAdvisorAvailable, type AdvisorPersona, type OpenAdvisorDetail } from './advisor';
import { api } from '@/app/ui-core';
import { extractAdvisorPatch, mergeDraftPatch, type EditorDraftPatch } from '@/lib/advisor-patch';
import { blank } from '@/lib/scope';
import { handToEditor } from '@/lib/deal-draft';


interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string;
}

const PERSONAS: {
  id: AdvisorPersona;
  label: WorkKey;
  icon: typeof CalendarHeart;
  blurb: WorkKey;
  starters: WorkKey[];
}[] = [
  {
    id: 'wedding-planner',
    label: 'Weddings',
    icon: CalendarHeart,
    blurb: 'Sub-event timelines, vendor checklists, extra-plate caps & polite WhatsApp locks.',
    starters: [
      'Draft a complete wedding catering agreement for 250 guests @ ₹850/plate with +10% buffer and setup deadlines.',
      'List the top 6 hidden charges Indian wedding venues and decorators add last minute.',
      'Draft a polite WhatsApp confirmation for my wedding caterer covering extra-plate caps and setup time.',
    ],
  },
  {
    id: 'rights-shield',
    label: 'Rights Shield',
    icon: ShieldCheck,
    blurb: 'Check unfair lease or vendor clauses and get polite counter-wording.',
    starters: [
      'Draft a fair 2BHK rental deposit & handover agreement with 15-day refund and no blanket painting fee.',
      'My landlord insists on deducting 1 month rent for painting even if the walls are clean. What should I reply?',
      'A caterer refuses to sign a contract and wants 50% cash advance. How do I protect myself?',
    ],
  },
  {
    id: 'scope-coach',
    label: 'Scope Coach',
    icon: FileSignature,
    blurb: 'Turn rough briefs into complete agreements, deliverables, Done-when criteria & milestones.',
    starters: [
      'Draft a complete 2BHK modular kitchen & wardrobes agreement with 4 milestones and brand lock clauses.',
      'Write strong exclusions, revision limits, and payment terms I can apply to my current draft.',
      'Write a friendly change-order message for 25 extra reception guests added 2 days before the event.',
    ],
  },
];

const EDITOR_STARTERS: WorkKey[] = [
  'Tighten the exclusions, payment terms, and Done-when criteria in my current draft and return a ready-to-apply patch.',
  'Draft a complete wedding vendor agreement with overtime cap, setup deadline, and tiered cancellation terms.',
  'Draft a full rental deposit & Day-1 handover agreement with itemized-bill-only deductions.',
];

export default function AdvisorChat() {
  const router = useRouter();
  const { user } = useAuth();
  const { w: L, say } = useWork();
  const path = usePathname();
  const available = useAdvisorAvailable() && advisorAllowedOn(path);
  const reduced = useReducedMotion();

  const [open, setOpen] = useState(false);
  const [persona, setPersona] = useState<AdvisorPersona>('wedding-planner');
  const [mode, setMode] = useState<'editor' | 'events'>('events');
  const [speed, setSpeed] = useState<'balanced' | 'fast'>('balanced');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [contextSummary, setContextSummary] = useState('');
  const [collectionId, setCollectionId] = useState<string | null>(null);
  const [historyLoadedFor, setHistoryLoadedFor] = useState<string | null>(null);
  const [appliedIds, setAppliedIds] = useState<Record<string, boolean>>({});

  const threadRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // A11Y-01: closing gives the focus back to what opened it. It is not a modal box: the editor beside it stays usable.
  const opener = useRef<HTMLElement | null>(null), fab = useRef<HTMLButtonElement>(null);
  const show = () => {
    opener.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    setOpen(true);
    window.setTimeout(() => inputRef.current?.focus(), 120);
  };
  const close = () => {
    setOpen(false);
    const back = opener.current?.isConnected ? opener.current : fab.current;
    window.setTimeout(() => back?.focus(), 0);
  };
  // What was attached belongs to the page it was attached on.
  const [at, setAt] = useState(path);
  if (at !== path) { setAt(path); setContextSummary(''); setCollectionId(null); setMode('events'); }

  const activePersona = PERSONAS.find((p) => p.id === persona) ?? PERSONAS[0];

  useEffect(() => {
    const onOpen = (ev: Event) => {
      const detail = (ev as CustomEvent<OpenAdvisorDetail | undefined>).detail;
      if (detail?.persona) setPersona(detail.persona);
      if (detail?.mode) setMode(detail.mode);
      else if (detail?.contextSummary?.startsWith('ACTIVE EDITOR DRAFT:')) setMode('editor');
      else if (detail?.collectionId) setMode('events');
      if (typeof detail?.contextSummary === 'string') setContextSummary(detail.contextSummary);
      if (detail?.collectionId !== undefined) setCollectionId(detail.collectionId);
      if (detail?.prompt) setInput(detail.prompt);
      show();
    };
    window.addEventListener('termslock:open-advisor', onOpen);
    return () => window.removeEventListener('termslock:open-advisor', onOpen);
  }, []);

  const closeRef = useRef(close);
  useEffect(() => { closeRef.current = close; });
  useEffect(() => {
    if (!open) return;
    const onEsc = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) closeRef.current();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [open]);

  useEffect(() => {
    if (!open || !user || historyLoadedFor === user.uid) return;
    let cancelled = false;
    (async () => {
      try {
        const data = (await api('/api/ai/chat')) as { messages?: ChatMessage[] };
        if (!cancelled && Array.isArray(data.messages) && data.messages.length > 0) {
          setMessages((prev) => (prev.length === 0 ? data.messages! : prev));
        }
        if (!cancelled) setHistoryLoadedFor(user.uid);
      } catch {
        /* ignore offline history fetch */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, user, historyLoadedFor]);

  useEffect(() => {
    if (threadRef.current) {
      threadRef.current.scrollTop = threadRef.current.scrollHeight;
    }
  }, [messages, busy, open]);

  const applyPatchToEditor = (msgId: string, patch: EditorDraftPatch) => {
    const ev = new CustomEvent<EditorDraftPatch>('contractlock:apply-draft-patch', {
      detail: patch,
      cancelable: true,
    });
    const handledByLiveEditor = !window.dispatchEvent(ev);
    // UX-14: said to be applied only once it is.
    const applied = () => setAppliedIds((prev) => ({ ...prev, [msgId]: true }));
    if (handledByLiveEditor) {
      applied();
      toast.success('Applied AI draft to your editor (Undo available).');
      return;
    }
    // User is on another page (e.g. /events or /hub): stage as a guided draft and open the editor directly.
    try {
      const built = mergeDraftPatch(blank, patch);
      if (!handToEditor(built, location.pathname)) throw new Error('storage');
      applied();
      setOpen(false);
      router.push('/?guided=1');
      toast.success('Opening your AI-drafted agreement in the editor.');
    } catch {
      toast.error('Could not open the editor with this draft.');
    }
  };

  /** Goes up when the conversation is cleared. */
  const asked = useRef(0);
  const sendText = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || busy) return;
      setError('');
      setBusy(true);
      const mine = asked.current;

      const userMsg: ChatMessage = {
        id: `u_${Date.now()}`,
        role: 'user',
        content: trimmed,
      };
      const nextHistory = [...messages, userMsg];
      setMessages(nextHistory);
      setInput('');

      try {
        const data = (await api('/api/ai/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: trimmed,
            persona,
            speed,
            collectionId,
            contextSummary,
            history: messages.slice(-16).map((m) => ({ role: m.role, content: m.content })),
          }),
        })) as { reply?: string; model?: string };
        if (asked.current !== mine) return; // the conversation was cleared while it was being answered
        const reply = data.reply;
        if (!reply) throw new Error('Something went wrong. Please try again.');
        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            role: 'assistant',
            content: reply,
            model: data.model,
          },
        ]);
      } catch (err) {
        if (asked.current !== mine) return;
        // UX-14: an unanswered question goes back into the box, so it can be sent again without typing it again.
        setMessages((prev) => prev.filter((m) => m.id !== userMsg.id));
        setInput((now) => now || trimmed);
        setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
      } finally {
        setBusy(false);
        window.setTimeout(() => inputRef.current?.focus(), 60);
      }
    },
    [busy, messages, persona, speed, collectionId, contextSummary],
  );

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendText(input);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendText(input);
    }
  };

  const clearThread = async () => {
    asked.current++;
    setBusy(false);
    setMessages([]);
    setAppliedIds({});
    setError('');
    if (user) {
      await api('/api/ai/chat', { method: 'DELETE' }).catch((e: Error) => setError(e.message));
    }
  };

  if (!available) return null;
  const starterList = mode === 'editor' ? EDITOR_STARTERS : activePersona.starters;

  return (
    <>
      <button
        type="button"
        className="advisor-fab"
        aria-label={L('Open ContractLock AI Advisor')}
        aria-expanded={open}
        ref={fab}
        onClick={() => (open ? close() : show())}
      >
        <Sparkles size={16} aria-hidden="true" />
        <span>{L('AI Advisor')}</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.aside
            className="advisor-drawer"
            role="dialog"
            aria-label={L('ContractLock AI Advisor')}
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: reduced ? 0 : 0.2, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="advisor-head">
              <div className="advisor-title-wrap">
                <MessageSquareText size={18} aria-hidden="true" />
                <div>
                  <strong>{L('ContractLock AI Advisor')}</strong>
                  <span className="advisor-sub">
                    {mode === 'editor' && contextSummary
                      ? L('Linked to your active Agreement Editor · 1-click apply')
                      : contextSummary
                        ? L('Linked to your active Event Hub')
                        : L(activePersona.blurb)}
                  </span>
                </div>
              </div>
              <div className="advisor-head-actions">
                <button
                  type="button"
                  aria-pressed={speed === 'fast'}
                  className={`advisor-speed-btn${speed === 'fast' ? ' is-fast' : ''}`}
                  title={speed === 'fast' ? L('Fast replies') : L('Balanced reasoning')}
                  onClick={() => setSpeed((s) => (s === 'fast' ? 'balanced' : 'fast'))}
                >
                  <Zap size={13} aria-hidden="true" />
                  <span>{speed === 'fast' ? L('Fast') : L('Deep')}</span>
                </button>
                {messages.length > 0 && (
                  <button
                    type="button"
                    className="advisor-icon-btn"
                    aria-label={L('Clear conversation')}
                    title={L('Clear conversation')}
                    onClick={() => void clearThread()}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  className="advisor-icon-btn"
                  aria-label={L('Close advisor')}
                  onClick={close}
                >
                  <X size={17} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="advisor-personas" role="group" aria-label={L('Advisor role')}>
              {PERSONAS.map((p) => {
                const Icon = p.icon;
                const active = p.id === persona;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={active}
                    className={`advisor-persona-tab${active ? ' is-active' : ''}`}
                    onClick={() => setPersona(p.id)}
                  >
                    <Icon size={13} aria-hidden="true" />
                    <span>{L(p.label)}</span>
                  </button>
                );
              })}
            </div>

            <div className="advisor-thread" ref={threadRef} aria-live="polite">
              {messages.length === 0 ? (
                <div className="advisor-empty">
                  <p className="eyebrow flush">
                    {mode === 'editor' ? L('DRAFT ENTIRE AGREEMENTS OR SINGLE CLAUSES') : L('ASK ABOUT ANY EVENT, VENDOR OR CLAUSE')}
                  </p>
                  <p className="fine">
                    {mode === 'editor'
                      ? L('Describe any deal or ask me to tighten exclusions, milestones, or Done-when criteria — then apply directly into your editor in one click.')
                      : contextSummary
                        ? L('Your active event sub-events, vendors, and balances are attached. Ask me to check gaps or draft a vendor confirmation.')
                        : L(activePersona.blurb)}
                  </p>
                  <div className="advisor-starters">
                    {starterList.map((s) => (
                      <button
                        key={s}
                        type="button"
                        className="advisor-starter-btn"
                        disabled={busy}
                        onClick={() => void sendText(L(s))}
                      >
                        {L(s)}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((m) => {
                  const parsed = m.role === 'assistant' ? extractAdvisorPatch(m.content) : null;
                  const applied = Boolean(appliedIds[m.id]);
                  return (
                    <div key={m.id} className={`advisor-msg is-${m.role}`}>
                      <span className="advisor-msg-role">{m.role === 'user' ? L('You') : L('ContractLock Advisor')}</span>
                      <div className="advisor-msg-body">
                        {m.role === 'assistant' ? (
                          <Markdown>{parsed?.cleanMarkdown || m.content}</Markdown>
                        ) : (
                          <p>{m.content}</p>
                        )}
                      </div>
                      {parsed?.patch && (
                        <div className="advisor-patch-card">
                          <div className="advisor-patch-info">
                            <strong>{L('Ready for your editor')}</strong>
                            <span className="fine flush">{L('Updates: {list}', {list: parsed.summary.join(' · ')})}</span>
                          </div>
                          <button
                            type="button"
                            className="primary events-compact-btn"
                            onClick={() => applyPatchToEditor(m.id, parsed.patch!)}
                          >
                            {applied ? <Check size={14} aria-hidden="true" /> : <Wand2 size={14} aria-hidden="true" />}
                            <span>{applied ? L('Applied') : L('Apply to editor')}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}

              {busy && (
                <div className="advisor-msg is-assistant is-thinking">
                  <span className="advisor-msg-role">{L('ContractLock Advisor')}</span>
                  <div className="advisor-msg-body">
                    <p>{L('Drafting your terms…')}</p>
                  </div>
                </div>
              )}
            </div>

            {error && (
              <p className="advisor-error" role="alert">
                {say(error)}
              </p>
            )}

            <form className="advisor-form" onSubmit={onSubmit}>
              <label htmlFor="advisor-input" className="sr-only">
                {L('Ask the ContractLock Advisor')}
              </label>
              <textarea
                id="advisor-input"
                ref={inputRef}
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder={L('Draft a full agreement, tighten a clause, or ask about vendor terms…')}
                disabled={busy}
              />
              <button type="submit" className="primary advisor-send" disabled={busy || !input.trim()}>
                <Send size={15} aria-hidden="true" />
                <span>{L('Send')}</span>
              </button>
            </form>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}
