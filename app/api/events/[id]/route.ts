import {allowWrite, failure, json, ownerAuth, safeOrigin} from '@/lib/server';
import {deleteCollection} from '@/lib/events-store';
import {storeCollection} from '../save';
export const dynamic = 'force-dynamic';

type Context = {params: Promise<{id: string}>};
export async function PUT(request: Request, {params}: Context) { return storeCollection(request, (await params).id); }
export async function DELETE(request: Request, {params}: Context) {
  try {
    if (!safeOrigin(request)) return json({error: 'Origin not allowed.'}, 403);
    const auth = await ownerAuth(request);
    if (auth?.via !== 'session') return json({error: 'Sign in to delete an event.'}, 401);
    if (!await allowWrite('events:' + auth.user, 60)) return json({error: 'Too many changes at once. Wait a minute, then try again.'}, 429);
    return await deleteCollection(auth.user, (await params).id.slice(0, 64)) ? json({deleted: true}) : json({error: 'That event was not found in your account.'}, 404);
  } catch (e) { return failure(e); }
}
