import {GoogleGenAI, Type} from '@google/genai';
import {z} from 'zod';
import {CAREFUL_MODELS} from '@/lib/llm';
import {aiAllowance, aiFailure, aiGate, aiOff} from '@/lib/ai-gate';
import {failure, json, parseJson, readText} from '@/lib/server';
import {UNIVERSAL_VERTICALS, type VerticalId} from '@/lib/universal-verticals';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// proxy.ts buffers at most 1 MB of a body, so a photo is scaled down in the browser before upload.
const MAX_BYTES = 1024 * 1024;

const VALID_VERTICAL_IDS = UNIVERSAL_VERTICALS.map((v) => v.id) as [VerticalId, ...VerticalId[]];

const extractSchema = z.object({
  text: z.string().max(12000).optional().default(''),
  imageBase64: z.string().max(1_000_000).optional(),
  imageMimeType: z
    .enum(['image/jpeg', 'image/png', 'image/webp'])
    .optional()
    .default('image/jpeg'),
});

function createGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {timeout: 45_000},
  });
}

export async function POST(request: Request) {
  let raw: unknown, account: string;
  try {
    const gate = await aiGate(request);
    if (typeof gate !== 'string') return gate;
    account = gate;
    const body = await readText(request, MAX_BYTES);
    try { raw = parseJson(body); } catch { return json({error: 'Send the text or photo as JSON.'}, 400); }
  } catch (e) { return failure(e); }
  const ai = createGeminiClient();
  if (!ai) return aiOff();

  const parsed = extractSchema.safeParse(raw);
  if (!parsed.success) return json({error: parsed.error.issues[0]?.message || 'Check what you pasted.'}, 400);

  const {text, imageBase64, imageMimeType} = parsed.data;
  if (!text.trim() && !imageBase64) return json({error: 'Paste a message or add a photo first.'}, 400);
  try {
    const spent = await aiAllowance(account);
    if (spent) return spent;
  } catch (e) { return failure(e); }

  const verticalCatalog = UNIVERSAL_VERTICALS.map((v) => `${v.id}: ${v.name}`).join('\n');

  const prompt = `You are ContractLock's Universal Deal & Trap Extractor.
Analyze the provided WhatsApp screenshot, handwritten estimate photo, lease excerpt, or pasted quote/voice transcript.
Extract the structured deal details, choose the single best matching verticalId from the list below, spot any hidden traps or unfair terms, and write a calm, polite WhatsApp counter-confirmation message that a real vendor/landlord/counterparty will actually reply "Confirmed" to.

Valid verticalId values:
${verticalCatalog}

User text (if provided):
${text.trim() || '(No typed text — inspect the attached image carefully and transcribe key terms into extractedText.)'}`;

  const parts: Array<{text: string} | {inlineData: {mimeType: string; data: string}}> = [];
  if (imageBase64) {
    const stripped = imageBase64.replace(/^data:[^;]+;base64,/, '');
    parts.push({
      inlineData: {
        mimeType: imageMimeType,
        data: stripped,
      },
    });
  }
  parts.push({text: prompt});

  try {
    const response = await ai.models.generateContent({
      model: CAREFUL_MODELS.gemini,
      contents: {parts},
      config: {
        maxOutputTokens: 2048,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            verticalId: {
              type: Type.STRING,
              description: 'Exact verticalId from the provided list.',
            },
            currency: {
              type: Type.STRING,
              description: 'Either INR or USD.',
            },
            amount: {
              type: Type.NUMBER,
              description: 'Total numeric deal value (0 if unknown).',
            },
            advancePct: {
              type: Type.NUMBER,
              description: 'Upfront advance percentage between 0 and 100.',
            },
            partyName: {
              type: Type.STRING,
              description: 'Counterparty / vendor / landlord / client name.',
            },
            subject: {
              type: Type.STRING,
              description: 'Short clear deal title (under 80 chars).',
            },
            date: {
              type: Type.STRING,
              description: 'YYYY-MM-DD date if present, otherwise empty string.',
            },
            phone: {
              type: Type.STRING,
              description: 'Phone number if present, otherwise empty string.',
            },
            utr: {
              type: Type.STRING,
              description: 'UPI/Bank UTR or reference if present, otherwise empty string.',
            },
            extractedText: {
              type: Type.STRING,
              description: 'Clean transcribed text of the quote, chat, or contract clauses.',
            },
            aiSummary: {
              type: Type.STRING,
              description: '2-sentence plain-English diagnosis of the biggest risk in this deal.',
            },
            aiCounterMessage: {
              type: Type.STRING,
              description: 'Polite, copy-ready WhatsApp message asking them to confirm fair terms.',
            },
            highlights: {
              type: Type.ARRAY,
              items: {type: Type.STRING},
              description: '3 to 5 crisp bullet points of extracted key terms and red flags.',
            },
          },
          required: [
            'verticalId',
            'currency',
            'amount',
            'advancePct',
            'partyName',
            'subject',
            'extractedText',
            'aiSummary',
            'aiCounterMessage',
            'highlights',
          ],
        },
      },
    });

    const jsonStr = (response.text ?? '{}').trim();
    const data = JSON.parse(jsonStr) as Record<string, unknown>;
    const rawVertical = typeof data.verticalId === 'string' ? data.verticalId : 'housing-rent';
    const verticalId: VerticalId = (VALID_VERTICAL_IDS as string[]).includes(rawVertical)
      ? (rawVertical as VerticalId)
      : 'housing-rent';

    return json(
      {
        extracted: {
          verticalId,
          currency: data.currency === 'USD' ? 'USD' : 'INR',
          amount: typeof data.amount === 'number' && data.amount > 0 ? Math.round(data.amount) : null,
          advancePct:
            typeof data.advancePct === 'number'
              ? Math.min(100, Math.max(0, Math.round(data.advancePct)))
              : null,
          partyName: typeof data.partyName === 'string' ? data.partyName.trim() : '',
          subject: typeof data.subject === 'string' ? data.subject.trim() : '',
          date:
            typeof data.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.date)
              ? data.date
              : new Date().toISOString().slice(0, 10),
          phone: typeof data.phone === 'string' ? data.phone.trim() : '',
          utr: typeof data.utr === 'string' ? data.utr.trim() : '',
          extractedText: typeof data.extractedText === 'string' ? data.extractedText.trim() : text.trim(),
          aiSummary: typeof data.aiSummary === 'string' ? data.aiSummary.trim() : '',
          aiCounterMessage: typeof data.aiCounterMessage === 'string' ? data.aiCounterMessage.trim() : '',
          highlights: Array.isArray(data.highlights)
            ? data.highlights.filter((h): h is string => typeof h === 'string').slice(0, 6)
            : [],
          source: 'gemini-multimodal',
        },
      },
    );
  } catch (e) { return aiFailure(e, 'extract'); }
}
