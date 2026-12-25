import {allowWrite, failure, json, ownerAuth, parseJson, readText, safeOrigin} from '@/lib/server';
import {eventCollectionPayloadSchema, type EventCollection} from '@/lib/event-collections';
import {MAX_COLLECTIONS, saveCollection} from '@/lib/events-store';

const MAX_BYTES = 512 * 1024;

/** POST creates, PUT replaces; both only ever touch a collection of the signed-in account (SEC). */
export async function storeCollection(request: Request, id: string | null) {
  try {
    if (!safeOrigin(request)) return json({error: 'Origin not allowed.'}, 403);
    const auth = await ownerAuth(request);
    if (auth?.via !== 'session') return json({error: 'Sign in to save events to your account.'}, 401);
    if (!await allowWrite('events:' + auth.user, 60)) return json({error: 'Too many changes at once. Wait a minute, then try again.'}, 429);
    const text = await readText(request, MAX_BYTES);
    let raw: unknown; try { raw = parseJson(text); } catch { return json({error: 'Send the event as JSON.'}, 400); }
    const parsed = eventCollectionPayloadSchema.safeParse(id && raw && typeof raw === 'object' ? {...raw, id} : raw);
    if (!parsed.success) return json({error: 'Check the event details.', issues: parsed.error.issues.slice(0, 5)}, 400);
    const result = await saveCollection(auth.user, parsed.data as EventCollection);
    if (result === 'not_found') return json({error: 'That event was not found in your account.'}, 404);
    if (result === 'limit') return json({error: `You can keep up to ${MAX_COLLECTIONS} events. Delete one you no longer need first.`, code: 'limit'}, 409);
    return json({collection: parsed.data}, id ? 200 : 201);
  } catch (e) { return failure(e); }
}
