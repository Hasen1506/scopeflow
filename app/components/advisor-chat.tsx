'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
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
import { toast } from 'sonner';
import { useAuth } from '@/src/lib/auth-context';
import { extractAdvisorPatch, mergeDraftPatch, type EditorDraftPatch } from '@/lib/advisor-patch';
import { blank } from '@/lib/scope';
import { GUIDED_STASH_KEY } from '@/lib/protection-packs';

export type AdvisorPersona = 'wedding-planner' | 'rights-shield' | 'scope-coach';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string;
}

interface OpenAdvisorDetail {
  persona?: AdvisorPersona;
  mode?: 'editor' | 'events';
  prompt?: string;
  contextSummary?: string;
  collectionId?: string | null;
}

const PERSONAS: {
  id: AdvisorPersona;
  label: string;
  icon: typeof CalendarHeart;
  blurb: string;
  starters: string[];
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

const EDITOR_STARTERS = [
  'Tighten the exclusions, payment terms, and Done-when criteria in my current draft and return a ready-to-apply patch.',
  'Draft a complete wedding vendor agreement with overtime cap, setup deadline, and tiered cancellation terms.',
  'Draft a full rental deposit & Day-1 handover agreement with itemized-bill-only deductions.',
];

export function openAdvisorDrawer(detail?: OpenAdvisorDetail) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<OpenAdvisorDetail>('termslock:open-advisor', { detail }));
}

export default function AdvisorChat() {
  const router = useRouter();
  const { user, getFreshToken } = useAuth();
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
      setOpen(true);
      window.setTimeout(() => inputRef.current?.focus(), 120);
    };
    window.addEventListener('termslock:open-advisor', onOpen);
    return () => window.removeEventListener('termslock:open-advisor', onOpen);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onEsc = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [open]);

  useEffect(() => {
    if (!open || !user || historyLoadedFor === user.uid) return;
    let cancelled = false;
    (async () => {
      const token = await getFreshToken();
      if (!token || cancelled) return;
      try {
        const res = await fetch('/api/ai/chat', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { messages?: ChatMessage[] };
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
  }, [open, user, historyLoadedFor, getFreshToken]);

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
    setAppliedIds((prev) => ({ ...prev, [msgId]: true }));
    if (handledByLiveEditor) {
      toast.success('Applied AI draft to your editor (Undo available).');
      return;
    }
    // User is on another page (e.g. /events or /hub): stage as a guided draft and open the editor directly.
    try {
      const built = mergeDraftPatch(blank, patch);
      sessionStorage.setItem(GUIDED_STASH_KEY, JSON.stringify(built));
      setOpen(false);
      router.push('/?guided=1');
      toast.success('Opening your AI-drafted agreement in the editor.');
    } catch {
      toast.error('Could not open the editor with this draft.');
    }
  };

  const sendText = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || busy) return;
      setError('');
      setBusy(true);

      const userMsg: ChatMessage = {
        id: `u_${Date.now()}`,
        role: 'user',
        content: trimmed,
      };
      const nextHistory = [...messages, userMsg];
      setMessages(nextHistory);
      setInput('');

      try {
        const token = user ? await getFreshToken() : null;
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = `Bearer ${token}`;

        const res = await fetch('/api/ai/chat', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            message: trimmed,
            persona,
            speed,
            collectionId,
            contextSummary,
            history: messages.slice(-16).map((m) => ({ role: m.role, content: m.content })),
          }),
        });
        const data = (await res.json().catch(() => ({}))) as { reply?: string; error?: string; model?: string };
        if (!res.ok || !data.reply) {
          throw new Error(data.error || 'Could not get a reply from the advisor.');
        }
        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            role: 'assistant',
            content: data.reply!,
            model: data.model,
          },
        ]);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
      } finally {
        setBusy(false);
        window.setTimeout(() => inputRef.current?.focus(), 60);
      }
    },
    [busy, messages, user, getFreshToken, persona, speed, collectionId, contextSummary],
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
    setMessages([]);
    setAppliedIds({});
    setError('');
    if (user) {
      const token = await getFreshToken();
      if (token) {
        await fetch('/api/ai/chat', {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
      }
    }
  };

  const starterList = mode === 'editor' ? EDITOR_STARTERS : activePersona.starters;

  return (
    <>
      <button
        type="button"
        className="advisor-fab"
        aria-label="Open ContractLock AI Advisor"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Sparkles size={16} aria-hidden="true" />
        <span>AI Advisor</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.aside
            className="advisor-drawer"
            role="dialog"
            aria-label="ContractLock AI Advisor"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: reduced ? 0 : 0.2, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="advisor-head">
              <div className="advisor-title-wrap">
                <MessageSquareText size={18} aria-hidden="true" />
                <div>
                  <strong>ContractLock AI Advisor</strong>
                  <span className="advisor-sub">
                    {mode === 'editor' && contextSummary
                      ? 'Linked to your active Agreement Editor · 1-click apply'
                      : contextSummary
                        ? 'Linked to your active Event Hub'
                        : activePersona.blurb}
                  </span>
                </div>
              </div>
              <div className="advisor-head-actions">
                <button
                  type="button"
                  className={`advisor-speed-btn${speed === 'fast' ? ' is-fast' : ''}`}
                  title={speed === 'fast' ? 'Fast replies (Gemini Flash Lite)' : 'Balanced reasoning (Gemini 4 Hydrogen)'}
                  onClick={() => setSpeed((s) => (s === 'fast' ? 'balanced' : 'fast'))}
                >
                  <Zap size={13} aria-hidden="true" />
                  <span>{speed === 'fast' ? 'Fast' : 'Deep'}</span>
                </button>
                {messages.length > 0 && (
                  <button
                    type="button"
                    className="advisor-icon-btn"
                    aria-label="Clear conversation"
                    title="Clear conversation"
                    onClick={() => void clearThread()}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  className="advisor-icon-btn"
                  aria-label="Close advisor"
                  onClick={() => setOpen(false)}
                >
                  <X size={17} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="advisor-personas" role="tablist" aria-label="Advisor role">
              {PERSONAS.map((p) => {
                const Icon = p.icon;
                const active = p.id === persona;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`advisor-persona-tab${active ? ' is-active' : ''}`}
                    onClick={() => setPersona(p.id)}
                  >
                    <Icon size={13} aria-hidden="true" />
                    <span>{p.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="advisor-thread" ref={threadRef} aria-live="polite">
              {messages.length === 0 ? (
                <div className="advisor-empty">
                  <p className="eyebrow flush">
                    {mode === 'editor' ? 'DRAFT ENTIRE AGREEMENTS OR SINGLE CLAUSES' : 'ASK ABOUT ANY EVENT, VENDOR OR CLAUSE'}
                  </p>
                  <p className="fine">
                    {mode === 'editor'
                      ? 'Describe any deal or ask me to tighten exclusions, milestones, or Done-when criteria — then apply directly into your editor in one click.'
                      : contextSummary
                        ? 'Your active event sub-events, vendors, and balances are attached. Ask me to check gaps or draft a vendor confirmation.'
                        : activePersona.blurb}
                  </p>
                  <div className="advisor-starters">
                    {starterList.map((s) => (
                      <button
                        key={s}
                        type="button"
                        className="advisor-starter-btn"
                        disabled={busy}
                        onClick={() => void sendText(s)}
                      >
                        {s}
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
                      <span className="advisor-msg-role">{m.role === 'user' ? 'You' : 'ContractLock Advisor'}</span>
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
                            <strong>Ready for your editor</strong>
                            <span className="fine flush">Updates: {parsed.summary.join(' · ')}</span>
                          </div>
                          <button
                            type="button"
                            className="primary events-compact-btn"
                            onClick={() => applyPatchToEditor(m.id, parsed.patch!)}
                          >
                            {applied ? <Check size={14} aria-hidden="true" /> : <Wand2 size={14} aria-hidden="true" />}
                            <span>{applied ? 'Applied' : 'Apply to editor'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}

              {busy && (
                <div className="advisor-msg is-assistant is-thinking">
                  <span className="advisor-msg-role">ContractLock Advisor</span>
                  <div className="advisor-msg-body">
                    <p>Drafting your terms…</p>
                  </div>
                </div>
              )}
            </div>

            {error && (
              <p className="advisor-error" role="alert">
                {error}
              </p>
            )}

            <form className="advisor-form" onSubmit={onSubmit}>
              <label htmlFor="advisor-input" className="sr-only">
                Ask the ContractLock Advisor
              </label>
              <textarea
                id="advisor-input"
                ref={inputRef}
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Draft a full agreement, tighten a clause, or ask about vendor terms…"
                disabled={busy}
              />
              <button type="submit" className="primary advisor-send" disabled={busy || !input.trim()}>
                <Send size={15} aria-hidden="true" />
                <span>Send</span>
              </button>
            </form>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}
