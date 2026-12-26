import {after} from 'next/server';
import {notify} from '@/lib/notify';
import {json, body, safeOrigin, allowWrite, CLIENT_WRITES, failure} from '@/lib/server';
import {changeRequestSchema, checkEntry, requestsOf} from '@/lib/ledger';
import {appendEntry, loadLedger, LedgerConflict} from '@/lib/ledger-server';
import {decisionContext} from '@/lib/decision';
import {resolveReviewToken, linkStateOf} from '@/lib/review-link';
import {linkExpired} from '@/lib/link';
type Ctx = {params: Promise<{token: string}>};

/**
 * The client asks for something more, in their own words, from their own review link. It is a signed entry
 * by the client, so neither side can later say it was never asked; it changes nothing until the creator
 * answers it and, when there is a price, the client approves that. No code is asked for: a request binds nobody.
 */
export async function POST(request: Request, ctx: Ctx) {
  try {
    if (!safeOrigin(request)) return json({error: 'Origin not allowed.'}, 403);
    const {token} = await ctx.params;
    const row = await resolveReviewToken(token);
    if (!row) return json({error: 'This review link was not found.'}, 404);
    if (row.readonly) return json({error: 'The creator closed this link for new changes. Your record stays available here.', code: 'link_readonly', readonly_reason: row.readonly_reason}, 403);
    if (linkExpired(linkStateOf(row))) return json({error: 'This review link has expired. Ask the creator for a new link.', code: 'link_expired'}, 410);
    if (!await allowWrite('review:' + row.id, CLIENT_WRITES)) return json({error: 'Too many attempts. Try again in a minute.'}, 429);
    let raw;
    try { raw = await body(request); } catch { return json({error: 'Provide valid JSON under 24 KB.'}, 400); }
    const input = changeRequestSchema.safeParse(raw);
    if (!input.success) return json({error: input.error.issues[0]?.message ?? 'Say what you need, and enter your name.'}, 400);

    const ledger = await loadLedger(row.project_id, {forClient: true});
    if (!ledger.baseline || ledger.baseline.id !== row.id || !ledger.content || !ledger.agreement) return json({error: 'This link is not for the current approved agreement. Ask the creator for the latest link.'}, 409);
    const requests = requestsOf(ledger.entries.filter(e => e.baseline_version === row.version));
    // A double tap or a retry finds the request already waiting and gets the first receipt back.
    const same = requests.find(q => q.state === 'open' && q.text === input.data.text && q.name === input.data.name);
    if (same) { const e = ledger.entries.find(x => x.seq === same.seq)!; return json({replayed: true, seq: e.seq, receipt: {entry_seq: e.seq, hash: e.hash}}); }
    const problem = checkEntry('change_request', input.data, ledger.content, ledger.agreement, 'client', {requests});
    if (problem) return json({error: problem, code: 'too_many_requests'}, 409);
    try {
      const entry = await appendEntry({baseline: ledger.baseline, expectedHead: ledger.head, kind: 'change_request', payload: input.data, actor: 'client', context: await decisionContext(request, row.owner, {})});
      after(() => notify('client_answered', {project_id: row.project_id, owner: row.owner, data: {answer: 'change_request', signer: input.data.name, comment: input.data.text, ref: `e${entry.seq}`}}));
      return json({seq: entry.seq, receipt: {entry_seq: entry.seq, hash: entry.hash, signature: entry.signature}}, 201);
    } catch (e) {
      if (e instanceof LedgerConflict) return json({error: e.message}, 409);
      throw e;
    }
  } catch (e) { return failure(e); }
}
