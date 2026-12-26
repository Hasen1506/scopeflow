import {allowRead, failure, json, ownerAuth} from '@/lib/server';
import {listCollections} from '@/lib/events-store';
import {storeCollection} from './save';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await ownerAuth(request);
    if (auth?.via !== 'session') return json({error: 'Sign in to load your saved events.'}, 401);
    if (!await allowRead('events:' + auth.user)) return json({error: 'Too many requests. Try again in a minute.'}, 429);
    return json({collections: await listCollections(auth.user)});
  } catch (e) { return failure(e); }
}
export async function POST(request: Request) { return storeCollection(request, null); }
