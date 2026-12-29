import {z} from 'zod';
import {db, json, owner, body, safeOrigin, allowWrite, allowRead, failure} from '@/lib/server';
import {payloadSchemas, checkEntry, deliveriesOf, requestsOf, verifyChain, paymentsOf, samePayment, type PaymentReceived, type Refund, type Settle, type ChangeOrder} from '@/lib/ledger';
import {changeBlocked, changesText, loadLedger, appendEntry, appendEntries, LedgerConflict} from '@/lib/ledger-server';
import {loadSide} from '@/lib/side-record-server';
import {pointsOf} from '@/lib/side-record';
import {formatMoney} from '@/lib/scope';
import {formatDay} from '@/lib/time';
import {entryContext} from '@/lib/ledger-math';
type Ctx = {params: Promise<{id: string}>};

// WS-05: tds_credit and delivery_accepted are owner-recordable too; retainer usage goes through
// /api/scopes/[id]/periods (it proposes overage change orders).
const ownerKinds = ['change_order', 'goodwill', 'revision_round', 'client_input', 'payment_received', 'refund', 'settle', 'tds_credit', 'delivery', 'delivery_accepted', 'request_answer'] as const;
const requestSchema = z.object({
  kind: z.enum(ownerKinds),
  baseline_version: z.number().int().min(1),
  payload: z.unknown(),
  request_id: z.string().regex(/^[A-Za-z0-9_-]{8,120}$/).optional(),
  /** MON-03: record the payment although its reference is already on the record. */
  confirm_duplicate: z.boolean().optional(),
}).strict();

function unsalted(payload: string) { const {salt: _salt, ...rest} = JSON.parse(payload); return rest; }
async function ownedProject(request: Request, id: string) {
  const user = await owner(request);
  if (!user) return {error: json({error: 'Sign in or provide a valid API token.'}, 401)};
  const project = await db().prepare('SELECT id,archived,timezone FROM projects WHERE id=? AND owner=? AND owner_deleted IS NULL').bind(id, user).first<{id: string; archived: string | null; timezone: string | null}>();
  if (!project) return {error: json({error: 'Project not found.'}, 404)};
  return {user, archived: !!project.archived, timezone: project.timezone};
}
async function view(id: string) {
  const ledger = await loadLedger(id);
  const seal = ledger.seal;
  const chain = await verifyChain(ledger.entries, ledger.anchors);
  const latest = ledger.baseline ? null : await db().prepare('SELECT version,status FROM versions v JOIN projects p ON p.id=v.project_id AND p.latest=v.version WHERE p.id=?').bind(id).first<{version: number; status: string}>();
  return {
    baseline: ledger.baseline && {version: ledger.baseline.version, signer: ledger.baseline.signer, decided: ledger.baseline.decided, content: ledger.content},
    open: !!ledger.baseline,
    // AGR-03: a newer version that is not (yet) agreed. The baseline stays in force; only new change orders wait while it is pending.
    superseding: ledger.superseding, change_orders_wait: changeBlocked(ledger.superseding, 'owner'),
    reason: ledger.baseline ? null : latest?.status === 'pending' ? `Version ${latest.version} is awaiting the client. The ledger opens once it is approved.` : 'The ledger opens once the client approves a version.',
    agreement: ledger.agreement, entries: ledger.entries, chain, seal,
  };
}

export async function GET(request: Request, ctx: Ctx) {
  try {
    const {id} = await ctx.params;
    const access = await ownedProject(request, id);
    if (access.error) return access.error;
    if (!await allowRead('owner:' + access.user)) return json({error: 'Too many requests. Try again in a minute.'}, 429);
    return json(await view(id));
  } catch (e) { return failure(e); }
}

export async function POST(request: Request, ctx: Ctx) {
  try {
    if (!safeOrigin(request)) return json({error: 'Origin not allowed.'}, 403);
    const {id} = await ctx.params;
    const access = await ownedProject(request, id);
    if (access.error) return access.error;
    if (access.archived) return json({error: 'This project is archived. Restore it before adding to its ledger.', code: 'archived'}, 409);
    if (!await allowWrite('owner:' + access.user)) return json({error: 'Write limit reached. Try again in a minute.'}, 429);
    let raw;
    try { raw = await body(request); } catch { return json({error: 'Provide valid JSON under 24 KB.'}, 400); }
    const input = requestSchema.safeParse(raw);
    if (!input.success) return json({error: 'Provide kind, baseline_version and payload.'}, 400);
    const {kind, baseline_version, request_id} = input.data;
    const parsed = payloadSchemas[kind].safeParse(input.data.payload);
    if (!parsed.success) return json({error: parsed.error.issues.map(i => `${i.path.join('.') || kind}: ${i.message}`).join('; ')}, 400);
    // Retainer overage and rate-card provenance are written by ContractLock's own routes only.
    if (kind === 'change_order' && (parsed.data as ChangeOrder).overage) return json({error: 'Overage change orders are proposed by the retainer usage log.'}, 400);

    const ledger = await loadLedger(id);
    if (!ledger.baseline || !ledger.content || !ledger.agreement) return json({error: (await view(id)).reason}, 409);
    if (ledger.baseline.version !== baseline_version) return json({error: `The approved baseline is version ${ledger.baseline.version}. Read the agreement again before adding to it.`}, 409);

    const withdraw = kind === 'settle' && (parsed.data as Settle).outcome === 'withdrawn';
    // LT-08: withdrawing is idempotent. A second click (or a retry after a timeout) finds the CO
    // already withdrawn and answers 200 without writing or waiting on a lock.
    if (withdraw) {
      const co = ledger.agreement.change_orders.find(c => c.seq === (parsed.data as Settle).ref_seq);
      if (co?.status === 'withdrawn') return json({replayed: true, seq: co.seq, ...(await view(id))}, 200);
    }
    const ref = kind === 'settle' ? 'settle:' + (parsed.data as {ref_seq: number}).ref_seq : request_id ? 'req:' + request_id : null;
    if (request_id && kind === 'settle') {
      // SF-14: a settle is keyed by the change order, not the request_id. Report an
      // already-settled change order as such instead of "request_id already used".
      const prior = await db().prepare('SELECT seq,actor,payload FROM ledger_entries WHERE project_id=? AND ref=?').bind(id, ref).first<{seq: number; actor: string; payload: string}>();
      if (prior) {
        if (prior.actor === 'owner' && prior.payload === JSON.stringify(parsed.data)) return json({replayed: true, seq: prior.seq, ...(await view(id))}, 200);
        return json({error: 'This change order has already been settled.'}, 409);
      }
    } else if (request_id) {
      const prior = await db().prepare('SELECT seq,kind,payload,baseline_version FROM ledger_entries WHERE project_id=? AND ref=?').bind(id, ref).first<{seq: number; kind: string; payload: string; baseline_version:number}>();
      if (prior) {
        if (prior.kind !== kind || prior.baseline_version !== baseline_version || JSON.stringify(unsalted(prior.payload)) !== JSON.stringify(parsed.data)) return json({error: 'That request_id was already used with different content or a different approved baseline.'}, 409);
        return json({replayed: true, seq: prior.seq, ...(await view(id))}, 200);
      }
    }
    const wait = changesText(kind, parsed.data) ? changeBlocked(ledger.superseding, 'owner') : null;
    if (wait) return json({error: wait, code: 'newer_version_pending'}, 409);
    const context = {...entryContext(access.timezone, ledger.baseline.decided), deliveries: deliveriesOf(ledger.entries.filter(e => e.baseline_version === baseline_version)), requests: requestsOf(ledger.entries.filter(e => e.baseline_version === baseline_version)),
      ...(kind === 'change_order' && (parsed.data as ChangeOrder).point_seq !== undefined ? {points: pointsOf((await loadSide(id)).entries)} : {})};
    const revises = kind === 'change_order' ? (parsed.data as ChangeOrder).revises : undefined;
    let problem: string | null;
    if (revises !== undefined) {
      // LT-08: "Revise CO" withdraws CO-n and proposes its replacement in one transaction.
      const old = ledger.agreement.change_orders.find(c => c.seq === revises);
      if (!old) return json({error: `CO-${revises} does not exist, so it cannot be revised.`}, 400);
      if (old.status !== 'proposed') return json({error: `CO-${revises} is already ${old.status}; only a change order awaiting the client can be revised.`, code: 'not_revisable'}, 409);
      const rest = {...ledger.agreement, change_orders: ledger.agreement.change_orders.map(c => c.seq === revises ? {...c, status: 'withdrawn' as const} : c), pending: ledger.agreement.pending - 1};
      problem = checkEntry(kind, parsed.data, ledger.content, rest, 'owner', context);
    } else problem = checkEntry(kind, parsed.data, ledger.content, ledger.agreement, 'owner', context);
    // SF-11: hidden goodwill exposes only its payload hash to the client; a random salt
    // stops anyone confirming a guessed value or title against that hash.
    const stored = kind === 'goodwill' && (parsed.data as {visible: boolean}).visible === false ? {...(parsed.data as object), salt: crypto.randomUUID()} : parsed.data;
    if (problem) return json({error: problem}, (kind === 'settle' || kind === 'request_answer') && /already/.test(problem) ? 409 : 400);
    if (kind === 'payment_received' && !input.data.confirm_duplicate) {
      const p = parsed.data as PaymentReceived, same = samePayment(ledger.entries, p.reference);
      if (same) return json({error: `Reference ${p.reference} is already on the record: ${formatMoney(same.amount, ledger.content.currency)} received ${formatDay(same.received)} (entry ${same.seq}). Record it again only if this is another payment.`, code: 'duplicate_reference', seq: same.seq}, 409);
    }
    if (kind === 'refund') {
      const r = parsed.data as Refund;
      if (r.method === 'razorpay' || r.method === 'stripe' || r.provider_refund_id) return json({error: 'Refund an online payment with Refund on that payment, so the provider returns the money.'}, 400);
      // AGR-02: money belongs to the project; what was paid under an earlier version can be refunded under this one.
      const {paid} = paymentsOf(ledger.entries, ledger.content.currency);
      if (r.amount > paid) return json({error: `A refund cannot be more than the ${formatMoney(paid, ledger.content.currency)} paid so far.`, code: 'refund_exceeds_paid'}, 400);
    }
    try {
      if (revises !== undefined) {
        const [, entry] = await appendEntries({baseline: ledger.baseline, expectedHead: ledger.head, entries: [
          {kind: 'settle', payload: {ref_seq: revises, outcome: 'withdrawn', signer: '', comment: ''}, actor: 'owner', ref: 'settle:' + revises},
          {kind, payload: stored, actor: 'owner', ref},
        ]});
        return json({seq: entry.seq, withdrawn: revises, ...(await view(id))}, 201);
      }
      const entry = await appendEntry({baseline: ledger.baseline, expectedHead: ledger.head, kind, payload: stored, actor: 'owner', ref, ...(withdraw ? {lock: false} : {})});
      return json({seq: entry.seq, ...(await view(id))}, 201);
    } catch (e) {
      if (e instanceof LedgerConflict) {
        if (withdraw) {
          // A concurrent click won the race: report the withdrawal it recorded.
          const now = await loadLedger(id);
          const co = now.agreement?.change_orders.find(c => c.seq === (parsed.data as Settle).ref_seq);
          if (co?.status === 'withdrawn') return json({replayed: true, seq: co.seq, ...(await view(id))}, 200);
        }
        return json({error: e.message}, e.message.includes('supports') ? 429 : 409);
      }
      throw e;
    }
  } catch (e) { return failure(e); }
}
