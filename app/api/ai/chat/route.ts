import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { aiFailure, aiGate, aiOff } from '@/lib/ai-gate';
import { appendAdvisorTurn, clearAdvisorMessages, listAdvisorMessages } from '@/lib/events-store';
import { failure, json, ownerAuth, readText, safeOrigin } from '@/lib/server';
import {CAREFUL_MODELS, DEFAULT_MODELS} from '@/lib/llm';

export const dynamic = 'force-dynamic';
const MAX_BYTES = 160 * 1024;

type PersonaId = 'wedding-planner' | 'rights-shield' | 'scope-coach';

const PERSONA_PROMPTS: Record<PersonaId, string> = {
  'wedding-planner': `You are the ContractLock Wedding & Multi-Event Advisor. You help families, couples, and event planners organize Indian and international weddings (Engagement, Mehendi, Haldi, Sangeet, Muhurtham/Pheras, Reception) and multi-vendor events.
Your expertise:
- Breaking big events into clean sub-event timelines, vendor checklists, contact directories, and realistic advance/balance milestones.
- Spotting hidden wedding vendor traps: extra-plate markups, unapproved overtime fees, generator/corkage surcharges, vague decor moodboards, and 100% non-refundable advance demands.
- Drafting warm, polite, firm WhatsApp confirmation messages that real Indian caterers, decorators, photographers, and venues will actually reply "Confirmed" to.
Keep answers concise, scannable (short bullets or ready-to-copy message blocks), practical, and free of legal jargon. Never invent fake laws; remind users this is practical guidance, not formal legal advice.`,

  'rights-shield': `You are the ContractLock Clause & Deposit Shield Advisor. You help tenants, homeowners, wedding hosts, and freelancers spot unfair or predatory clauses BEFORE paying an advance.
Your expertise:
- Indian tenancy & contract realities (Model Tenancy Act principles, security deposit caps, normal wear & tear vs actual itemized damage bills, Bharatiya Sakshya Adhiniyam s.63 electronic evidence, Indian Contract Act s.74 reasonable compensation, MSMED Act 45-day payment protection).
- US tenancy rules (California AB 12 1-month cap / 21-day return, New York 14-day itemized forfeiture rule, Texas 30-day rule).
- Writing calm, non-confrontational counter-wording and 3-level escalation steps (WhatsApp soft confirm -> polite written summary -> timestamped evidence record) when a landlord or vendor refuses to sign a formal contract.
Keep answers structured, actionable, and concise. Include a brief note that this is general educational guidance, not formal legal representation.`,

  'scope-coach': `You are the ContractLock Scope & Negotiation Coach. You help freelancers, agencies, interior contractors, and clients turn rough verbal agreements into clear deliverables, revision limits, exclusions, and change-order pricing.
Your expertise:
- Turning vague requests ("unlimited revisions", "full setup", "etc.") into measurable acceptance criteria and milestone schedules.
- Drafting polite change-order messages when clients or hosts ask for extra scope mid-project.
- Structuring fair deposit + milestone splits so both sides stay protected.
Keep responses crisp, well-structured, and immediately usable.`,
};

const chatBodySchema = z.object({
  message: z.string().trim().min(1, 'Enter a message to send.').max(4000),
  persona: z.enum(['wedding-planner', 'rights-shield', 'scope-coach']).optional().default('wedding-planner'),
  speed: z.enum(['balanced', 'fast']).optional().default('balanced'),
  collectionId: z.string().max(64).nullable().optional().default(null),
  contextSummary: z.string().max(4000).optional().default(''),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(4000),
      }),
    )
    .max(24)
    .optional()
    .default([]),
});

function createGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { timeout: 45_000 },
  });
}

export async function GET(request: Request) {
  try {
    const auth = await ownerAuth(request);
    if (auth?.via !== 'session') return json({ messages: [] });
    const rows = await listAdvisorMessages(auth.user);
    return json({
      messages: rows.map((r) => ({ id: String(r.id), role: r.role === 'assistant' ? 'assistant' : 'user', content: r.content, persona: r.persona, model: r.model })),
    });
  } catch (e) { return failure(e); }
}

export async function DELETE(request: Request) {
  try {
    if (!safeOrigin(request)) return json({ error: 'Origin not allowed.' }, 403);
    const auth = await ownerAuth(request);
    if (auth?.via === 'session') await clearAdvisorMessages(auth.user);
    return json({ cleared: true });
  } catch (e) { return failure(e); }
}

export async function POST(request: Request) {
  let account: string;
  let raw: unknown;
  try {
    const gate = await aiGate(request);
    if (typeof gate !== 'string') return gate;
    account = gate;
    const text = await readText(request, MAX_BYTES);
    try { raw = JSON.parse(text); } catch { return json({ error: 'Send the message as JSON.' }, 400); }
  } catch (e) { return failure(e); }
  const ai = createGeminiClient();
  if (!ai) return aiOff();

  const parsed = chatBodySchema.safeParse(raw);
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message || 'Check your message.' }, 400);

  const { message, persona, speed, collectionId, contextSummary, history } = parsed.data;
  const model = (speed === 'fast' ? DEFAULT_MODELS : CAREFUL_MODELS).gemini;

  const EDITOR_PATCH_GUIDE = `
EDITOR DRAFTING & PATCH CAPABILITY:
Whenever the user asks you to draft an entire agreement, write a specific section (deliverables, Done-when criteria, exclusions, payment terms, milestones, or cancellation rules), or fix a clarity warning in their draft:
1. First give a brief, clear human explanation (2-4 short bullets).
2. Then append ONE fenced JSON block labelled \`\`\`contractlock-patch so the user can click "Apply to editor" in 1 tap.
Include ONLY the fields you want to set or append:
- For a full agreement: \`title\`, \`client\`, \`fee\` (number), \`currency\` ("INR"|"USD"|"GBP"|"EUR"|etc.), \`revisions\` (integer), \`due\` ("YYYY-MM-DD" if known), \`payment_terms\`, \`exclusions\`, \`notes\`, \`items\` (array of \`{ "title", "qty", "unit", "price", "acceptance" }\`), \`client_inputs\` (array of \`{ "title", "due" }\`), and optionally \`milestones\` (array of \`{ "title", "pct", "due" }\` summing to 100) OR \`deposit_pct\` (never set both \`deposit_pct\` and \`milestones\`).
- For fixing a single clause or clarity gap without wiping existing text: use \`append_notes\`, \`append_exclusions\`, \`payment_terms\`, or \`items\`.
Ensure the JSON is strictly valid (double quotes, no comments, no trailing commas). Skip the patch block for general Q&A that does not edit an agreement.`;

  const systemInstruction = contextSummary
    ? `${PERSONA_PROMPTS[persona]}\n${EDITOR_PATCH_GUIDE}\n\nHere is the user's current live ContractLock context — reference exact names, fees, deliverables, and terms when helpful:\n${contextSummary}`
    : `${PERSONA_PROMPTS[persona]}\n${EDITOR_PATCH_GUIDE}`;

  try {
    const chat = ai.chats.create({
      model,
      history: history.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      config: {
        systemInstruction,
      },
    });

    const response = await chat.sendMessage({ message });
    const reply = (response.text ?? '').trim();
    if (!reply) return json({ error: 'The advisor had no answer to that. Try rephrasing it.', code: 'ai_empty' }, 502);
    const persisted = await appendAdvisorTurn(account, message, reply, { persona, model, collectionId }).then(() => true, (e) => { console.error('Advisor history not saved:', e instanceof Error ? e.message : e); return false; });
    return json({ reply, model, persona, persisted });
  } catch (e) { return aiFailure(e, 'chat'); }
}
