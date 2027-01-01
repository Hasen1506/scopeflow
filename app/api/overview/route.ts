import {IN_FORCE} from '@/lib/ledger-server';
import {db, json, owner, allowRead, failure} from '@/lib/server';
import {computeAgreement, earlierRetainer, deliveriesOf, openRequests, paymentAnswers, paymentsOf, refusedDelivery, type LedgerEntry, feeToDate} from '@/lib/ledger';
import {computeInsights} from '@/lib/insights';
import {totals, totalsToDate} from '@/lib/money';
import {fromMinor, tidy} from '@/lib/minor';
import {paymentsStatus, routeStatus} from '@/lib/razorpay';
import {chooseRoute} from '@/lib/payment-accounts';
import {ownerAccounts} from '@/lib/payment-accounts-server';
import {senderPays, type Scope} from '@/lib/scope';
import {allocationOf, capToBalance, loadDocsOf, readSql, todayIn, viewsOf} from '@/lib/invoice-server';
import {toMinorOf} from '@/lib/invoice';
import {pointsFor, pointsOf, type SideEntry} from '@/lib/side-record';

// The Projects home in one read: per project, the numbers its status card shows (agreed fee with approved
// change orders, change orders awaiting the client and their value, tax-inclusive total, deposit due, money
// received (Razorpay deposits and payments the creator recorded) and the balance still owed), plus the cross-project summary that used to live on the Insights tab.
// Everything is computed from the ledger; nothing here is estimated. Read-only and private to the owner.
type Row = {project_id: string; timezone: string | null; in_force: number | null; in_force_content: string | null; version: number; status: string; content: string; last_sent: string | null; sent_version: number | null; reminders: number; first_viewed: string | null; last_viewed: string | null; views: number | null};
type EntryRow = {project_id: string; seq: number; kind: LedgerEntry['kind']; baseline_version: number; actor: LedgerEntry['actor']; payload: string; created: string};
/** As many projects as the workspace loads (app/workspace/load-scopes.ts). */
const MAX_PROJECTS = 1000;

export async function GET(request: Request) {
  try {
    const user = await owner(request);
    if (!user) return json({error: 'Sign in or provide a valid API token.'}, 401);
    if (!await allowRead('owner:' + user)) return json({error: 'Too many requests. Try again in a minute.'}, 429);
    const database = db();
    const [latest, rows, claimed, asked, invoiced, retainers] = await Promise.all([
      database.prepare(`SELECT v.project_id,v.version,v.status,v.content,f.version AS in_force,f.content AS in_force_content,p.last_sent,p.sent_version,p.reminders,p.timezone,rv.first_viewed,rv.last_viewed,rv.views FROM versions v JOIN projects p ON p.id=v.project_id AND p.latest=v.version LEFT JOIN versions f ON f.project_id=p.id AND f.version=${IN_FORCE} LEFT JOIN review_views rv ON rv.project_id=v.project_id AND rv.version=v.version WHERE p.owner=? AND p.owner_deleted IS NULL ORDER BY p.created DESC,p.id DESC LIMIT ${MAX_PROJECTS}`).bind(user).all<Row>(),
      database.prepare('SELECT e.project_id,e.seq,e.kind,e.baseline_version,e.actor,e.payload,e.created FROM ledger_entries e JOIN projects p ON p.id=e.project_id WHERE p.owner=? AND p.owner_deleted IS NULL ORDER BY e.project_id,e.seq').bind(user).all<EntryRow>(),
      // Money a client says they sent, waiting for the owner to confirm it arrived.
      database.prepare("SELECT c.project_id,c.currency,COUNT(*) AS n,SUM(c.amount_minor) AS amount FROM scopeflow.payment_claims c JOIN projects p ON p.id=c.project_id WHERE p.owner=? AND p.owner_deleted IS NULL AND c.status='pending' GROUP BY c.project_id,c.currency").bind(user).all<{project_id: string; currency: string; n: number | string; amount: number | string}>(),
      // Questions still being settled: whose turn each one is.
      database.prepare("SELECT s.project_id,s.seq,s.kind,s.actor,s.payload,s.created FROM scopeflow.side_entries s JOIN projects p ON p.id=s.project_id WHERE p.owner=? AND p.owner_deleted IS NULL AND s.kind IN ('point','point_reply') ORDER BY s.project_id,s.seq").bind(user).all<{project_id: string; seq: number; kind: 'point' | 'point_reply'; actor: 'owner' | 'client'; payload: string; created: string}>(),
      database.prepare('SELECT DISTINCT i.project_id FROM scopeflow.invoices i JOIN projects p ON p.id=i.project_id WHERE p.owner=? AND p.owner_deleted IS NULL').bind(user).all<{project_id: string}>(),
      // AGR-01: the months under the retainers a newer version replaced are still agreed.
      database.prepare("SELECT v.project_id,v.version,v.content FROM versions v JOIN projects p ON p.id=v.project_id WHERE p.owner=? AND p.owner_deleted IS NULL AND v.status='approved' AND v.content LIKE '%\"engagement\":\"retainer\"%'").bind(user).all<{project_id: string; version: number; content: string}>(),
    ]);
    const docs = invoiced.results.length ? await loadDocsOf(readSql(), invoiced.results.map(r => r.project_id)) : null;
    const questions = Map.groupBy(asked.results, a => a.project_id);
    const waiting = (id: string) => { const points = pointsOf((questions.get(id) ?? []).map((q): SideEntry => ({...q, payload: JSON.parse(q.payload), payload_hash: '', prev_hash: '', hash: '', signature: null}))); return points.length ? {points_you: pointsFor(points, 'owner').length, points_them: pointsFor(points, 'client').length} : {}; };
    // Whether a client's page shows any way to pay: details written in the profile, a UPI ID, or online payment in that currency.
    const profile = await database.prepare('SELECT payment_details FROM business_profiles WHERE owner=?').bind(user).first<{payment_details: string | null}>(), accounts = await ownerAccounts(user);
    const canPay = (currency: string) => { if (profile?.payment_details?.trim()) return true; const r = chooseRoute(accounts, currency); return !!r.upi || routeStatus(r).enabled; };
    const byProject = new Map<string, LedgerEntry[]>();
    for (const r of rows.results) {
      const list = byProject.get(r.project_id) ?? [];
      list.push({seq: r.seq, kind: r.kind, baseline_version: r.baseline_version, actor: r.actor, created: r.created, payload: JSON.parse(r.payload), payload_hash: '', prev_hash: '', hash: ''});
      byProject.set(r.project_id, list);
    }
    // MON-18: one project can have claims in two currencies (a new version changed it). The agreement's own comes first; the others stay beside it, never added up.
    const reported = Map.groupBy(claimed.results, c => c.project_id);
    const claimsOf = (id: string, currency: string) => {
      const [first, ...more] = (reported.get(id) ?? []).map(c => ({count: Number(c.n), amount: fromMinor(Number(c.amount), c.currency), currency: c.currency})).sort((a, b) => Number(b.currency === currency) - Number(a.currency === currency) || a.currency.localeCompare(b.currency));
      return first ? {...first, ...(more.length ? {more} : {})} : null;
    };
    const agreements: Parameters<typeof computeInsights>[0] = [];
    const projects = latest.results.map(row => {
      const content = JSON.parse(row.content) as Scope;
      const quoted = totals(content);
      // When this version's link was last emailed (null if never through ContractLock) and the reminders since.
      const sent = {...(row.sent_version === row.version ? {last_sent: row.last_sent, reminders: row.reminders ?? 0} : {last_sent: null, reminders: 0}),
        // When the client (anyone but the owner) opened this version's review link.
        viewed: row.views ? {first: row.first_viewed, last: row.last_viewed, count: row.views} : null, ...waiting(row.project_id)};
      // AGR-03: what is agreed comes from the version in force, also while a newer one is out or was sent back.
      if (row.in_force === null || !row.in_force_content) return {project_id: row.project_id, version: row.version, in_force: null, currency: content.currency, quoted_fee: content.fee, quoted_total: quoted.total, agreed_fee: null, agreed_total: null, pending_changes: 0, pending_value: 0, approved_changes: 0, deposit_due: null, claims: null, delivery_objected: false, open_requests: 0, paid: 0, balance: null, ...sent};
      const entries = (byProject.get(row.project_id) ?? []).filter(e => e.baseline_version === row.in_force);
      const signed = row.in_force === row.version ? content : JSON.parse(row.in_force_content) as Scope;
      const replaced = signed.engagement === 'retainer' ? retainers.results.filter(v => v.project_id === row.project_id).map(v => ({version: v.version, content: JSON.parse(v.content) as Scope})) : [];
      const agreement = computeAgreement(signed, row.in_force, entries, earlierRetainer(replaced, byProject.get(row.project_id) ?? [], row.in_force));
      if (!senderPays(signed)) agreements.push({project_id: row.project_id, title: signed.title, client: signed.client, agreement});
      const agreed = totalsToDate(signed, agreement), atSignature = totals(signed);
      const proposed = agreement.change_orders.filter(c => c.status === 'proposed');
      // integration: C4 (WS-04) — money belongs to the project, so payments recorded against an earlier, superseded
      // baseline still count (WS-05 supersede); the agreement itself is still the current version's.
      const {paid} = paymentsOf(byProject.get(row.project_id) ?? [], agreement.currency);
      const balance = tidy(Math.max(0, agreed.total - paid)), papers = docs?.get(row.project_id);
      const overdue = papers && balance > 0 ? capToBalance(viewsOf(papers, allocationOf(papers, byProject.get(row.project_id) ?? [], agreement.currency, todayIn(row.timezone))).filter(i => i.currency === agreement.currency), toMinorOf(balance, agreement.currency), agreement.currency).filter(i => i.overdue && i.open > 0) : [];
      return {
        project_id: row.project_id, version: row.version, in_force: row.in_force, currency: agreement.currency,
        // Invoices past their date and not covered by what was received.
        ...(overdue.length ? {late: {amount: tidy(overdue.reduce((sum, i) => sum + i.open, 0)), days: Math.max(...overdue.map(i => i.days_overdue))}} : {}),
        ...(senderPays(signed) ? {sender_pays: true, payment_missing: paymentAnswers(byProject.get(row.project_id) ?? []).some(p => p.state === 'missing')} : {}),
        quoted_fee: content.fee, quoted_total: quoted.total,
        agreed_fee: feeToDate(agreement), agreed_total: agreed.total,
        pending_changes: agreement.pending, pending_value: tidy(proposed.reduce((s, c) => s + c.fee_delta, 0)),
        approved_changes: agreement.change_orders.filter(c => c.status === 'approved').length,
        // The deposit is on the signed version (as on the review page), not on later change orders.
        deposit_due: atSignature.deposit_pct > 0 ? atSignature.deposit : null,
        claims: claimsOf(row.project_id, agreement.currency),
        delivery_objected: refusedDelivery(deliveriesOf(entries)),
        // Something was handed over on the record: with the money in, that ends a job that has no date.
        ...(deliveriesOf(entries).some(d => d.state !== 'objected') ? {delivered: true} : {}),
        open_requests: openRequests(entries),
        ...(!senderPays(signed) && agreed.total > paid && !canPay(agreement.currency) ? {no_pay_details: true} : {}),
        paid, balance, due: agreement.due || null, ...sent,
      };
    });
    return json({projects, insights: computeInsights(agreements), online_deposits: paymentsStatus().enabled});
  } catch (e) { return failure(e); }
}
