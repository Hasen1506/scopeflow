import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {lockKey} from '@/db/client';
import {db, json, body, safeOrigin, allowWrite, allowRead, failure} from '@/lib/server';
import {checkEntry, deliveriesOf, payloadSchemas} from '@/lib/ledger';
import {appendEntries, loadLedger, LedgerConflict} from '@/lib/ledger-server';
import {projectFor} from '@/lib/invoice-api';
import {invoicingState, msmedSummary} from '@/lib/invoice-server';
import {MSMED_DISCLAIMER} from '@/lib/msmed';
import {dateString} from '@/lib/scope';
import {zoneOrUtc} from '@/lib/time';
type Ctx = {params: Promise<{id: string}>};

// SF-07: delivery and acceptance of the work (MSMED Act s.2(b)), the `delivery_accepted` event. The
// owner records the delivery date and, when it happened, the client's written acceptance or objection
// (and the day the objection was removed). With no objection within 15 days of delivery, acceptance is
// deemed on the delivery day. The due date (s.15) and the interest (s.16) run from acceptance, not from
// the invoice. Append-only: a later record supersedes an earlier one. Each delivery is also a signed
// `delivery` entry, which the client accepts or objects to on their review link.
const day = dateString.refine(Boolean, 'Use a date (YYYY-MM-DD)');
const acceptanceSchema = z.object({
  delivered_on: day,
  accepted_on: day.nullable().optional(),
  objection_on: day.nullable().optional(),
  objection_removed_on: day.nullable().optional(),
  milestone_id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/).nullable().optional(),
  evidence: z.string().trim().max(1000).default(''),
}).strict().superRefine((a, ctx) => {
  if (a.accepted_on && a.accepted_on < a.delivered_on) ctx.addIssue({code: 'custom', path: ['accepted_on'], message: 'Acceptance cannot be before delivery'});
  if (a.objection_on && a.objection_on < a.delivered_on) ctx.addIssue({code: 'custom', path: ['objection_on'], message: 'An objection cannot be before delivery'});
  if (a.objection_removed_on && (!a.objection_on || a.objection_removed_on < a.objection_on)) ctx.addIssue({code: 'custom', path: ['objection_removed_on'], message: 'Give the objection first; it is removed on or after that day'});
});

async function view(p: Awaited<ReturnType<typeof projectFor>> & {error: null}, id: string) {
  const l = await loadLedger(id), s = await invoicingState(p.row, l);
  return {...msmedSummary({profile: s.msme, contract_date: l.baseline?.decided ?? null, timezone: p.row.timezone, acceptances: s.docs.acceptances, terms: s.terms, views: s.views, currency: s.currency, today: s.today}), history: s.docs.acceptances, disclaimer: MSMED_DISCLAIMER};
}

export async function GET(request: Request, ctx: Ctx) {
  try {
    const {id} = await ctx.params;
    const p = await projectFor(request, id);
    if (p.error) return p.error;
    if (!await allowRead('owner:' + p.auth.user)) return json({error: 'Too many requests. Try again in a minute.'}, 429);
    return json(await view(p, id));
  } catch (e) { return failure(e); }
}

export async function POST(request: Request, ctx: Ctx) {
  try {
    if (!safeOrigin(request)) return json({error: 'Origin not allowed.'}, 403);
    const {id} = await ctx.params;
    const p = await projectFor(request, id);
    if (p.error) return p.error;
    if (!p.auth.scopes.includes('scopes:write')) return json({error: 'This credential cannot record acceptance.'}, 403);
    if (p.row.archived) return json({error: 'This project is archived. Restore it before adding to its ledger.', code: 'archived'}, 409);
    if (!await allowWrite('owner:' + p.auth.user)) return json({error: 'Write limit reached. Try again in a minute.'}, 429);
    let raw;
    try { raw = await body(request); } catch { return json({error: 'Provide valid JSON under 24 KB.'}, 400); }
    const input = acceptanceSchema.safeParse(raw);
    if (!input.success) return json({error: input.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ')}, 400);
    const a = input.data, l = await loadLedger(id);
    if (!l.baseline || !l.content || !l.agreement) return json({error: 'Record acceptance once the client has approved the scope.', code: 'not_approved'}, 409);
    // D10: "today" in the project's own time zone (UTC when it has none), not UTC plus a day.
    const today = new Intl.DateTimeFormat('en-CA', {timeZone: zoneOrUtc(p.row.timezone), year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date());
    if ([a.delivered_on, a.accepted_on, a.objection_on, a.objection_removed_on].some(d => d && d > today)) return json({error: 'Dates cannot be in the future.', code: 'future_date'}, 400);
    const acceptedOn = a.accepted_on ?? (a.objection_on ? a.objection_removed_on : null) ?? null;
    // The signed ledger first: the delivery itself, then what the creator says about its acceptance (their
    // statement, labelled as such; the client answers on their own link, AGR-05). The invoicing copy is written in
    // the same transaction, so it never says more than the record, nor less (AGR-03).
    const mine = l.entries.filter(e => e.baseline_version === l.baseline!.version), deliveries = deliveriesOf(mine), same = deliveries.findLast(d => d.delivered === a.delivered_on && (d.milestone_id ?? null) === (a.milestone_id ?? null));
    // Handing over again on the same day is a new delivery: after the client said something was missing, or with
    // a different note. Only a repeated press, or a statement about an answer, belongs to the one already there.
    const handover = !a.accepted_on && !a.objection_on && !a.objection_removed_on;
    const known = same && handover && (same.state === 'objected' || (a.evidence && a.evidence.slice(0, 1000) !== (same.note ?? ''))) ? undefined : same;
    const seq = known?.seq ?? (l.entries.at(-1)?.seq ?? 0) + 1;
    const entries: Parameters<typeof appendEntries>[0]['entries'] = [];
    if (!known) entries.push({kind: 'delivery', actor: 'owner', payload: payloadSchemas.delivery.parse({delivered: a.delivered_on, ...(a.milestone_id ? {milestone_id: a.milestone_id} : {}), note: a.evidence.slice(0, 1000)})});
    if (acceptedOn) entries.push({kind: 'delivery_accepted', actor: 'owner',
      payload: payloadSchemas.delivery_accepted.parse({accepted: acceptedOn, evidence: a.evidence.slice(0, 500), delivery_seq: seq, note: `Delivered on ${a.delivered_on}${a.milestone_id ? `; milestone ${a.milestone_id}` : ''}${a.objection_on ? `; objection on ${a.objection_on}, removed on ${acceptedOn}` : ''}.`})});
    const first = known ? null : checkEntry('delivery', entries[0].payload, l.content, l.agreement, 'owner', {deliveries});
    const deliveriesAfter = known ? deliveries : [...deliveries, {seq, delivered: a.delivered_on, ...(a.milestone_id ? {milestone_id: a.milestone_id} : {}), note: a.evidence.slice(0, 1000), state: 'open' as const, by: '', on: '', reason: '', answer_seq: null}];
    const problem = first ?? (acceptedOn ? checkEntry('delivery_accepted', entries.at(-1)!.payload, l.content, l.agreement, 'owner', {deliveries: deliveriesAfter}) : null);
    if (problem) return json({error: problem}, /already/.test(problem) ? 409 : 400);
    // A repeated press adds no second copy: the newest one is what counts, and it could hide the client's answer.
    const facts = [id, a.milestone_id ?? null, a.delivered_on, a.accepted_on ?? null, a.objection_on ?? null, a.objection_removed_on ?? null], now = new Date().toISOString();
    const copy = db().prepare(`INSERT INTO scopeflow.delivery_acceptances (id,owner,project_id,milestone_id,delivered_on,accepted_on,objection_on,objection_removed_on,evidence,created) SELECT ?,?,?,?,?,?,?,?,?,?${entries.length ? '' : ' WHERE NOT EXISTS (SELECT 1 FROM scopeflow.delivery_acceptances WHERE project_id=? AND milestone_id IS NOT DISTINCT FROM ? AND delivered_on=?)'}`)
      .bind(randomUUID(), p.auth.user, ...facts, a.evidence, now, ...(entries.length ? [] : facts.slice(0, 3)));
    try {
      if (entries.length) await appendEntries({baseline: l.baseline, expectedHead: l.head, entries, also: [copy]});
      else await copy.lock(lockKey('project', id)).run();
    } catch (e) {
      if (!(e instanceof LedgerConflict)) { console.error('ContractLock delivery_accepted ledger write failed', JSON.stringify({project_id: id, error: e instanceof Error ? e.message.slice(0, 200) : String(e).slice(0, 200)})); throw e; }
      return json({error: e.message}, e.message.includes('supports') ? 429 : 409);
    }
    return json(await view(p, id), 201);
  } catch (e) { return failure(e); }
}
