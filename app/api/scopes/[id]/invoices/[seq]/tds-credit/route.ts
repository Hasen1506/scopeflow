import {randomUUID} from 'node:crypto';
import {json, body, safeOrigin, allowWrite, failure} from '@/lib/server';
import {loadLedger} from '@/lib/ledger-server';
import {appendMoneyEntry} from '@/lib/ledger-hooks';
import {checkEntry} from '@/lib/ledger';
import {entryContext} from '@/lib/ledger-math';
import {projectFor, withLockedLedger} from '@/lib/invoice-api';
import {invoicingState, type Sql} from '@/lib/invoice-server';
import {amountProblem, fromMinorOf, toMinorOf} from '@/lib/invoice';
import {formatMoney} from '@/lib/currency';
import {certificateKey, tdsCreditSchema} from '@/lib/tds';
type Ctx = {params: Promise<{id: string; seq: string}>};

// H19: record the TDS certificate (Form 16A / 131) for an invoice paid net of TDS. It closes the TDS
// part of the invoice (status tds_credited), and goes on the signed ledger as a `tds_credit` entry. The entry's
// ref names the certificate's row, so sending the same certificate again repairs a ledger write that failed
// and never records it twice.
export async function POST(request: Request, ctx: Ctx) {
  try {
    if (!safeOrigin(request)) return json({error: 'Origin not allowed.'}, 403);
    const {id, seq} = await ctx.params;
    const p = await projectFor(request, id);
    if (p.error) return p.error;
    if (!p.auth.scopes.includes('scopes:write')) return json({error: 'This credential cannot record TDS credits.'}, 403);
    if (!/^\d{1,9}$/.test(seq)) return json({error: 'Invoice not found.'}, 404);
    if (p.row.archived) return json({error: 'This project is archived. Restore it before recording a TDS certificate.', code: 'archived'}, 409);
    if (!await allowWrite('owner:' + p.auth.user)) return json({error: 'Write limit reached. Try again in a minute.'}, 429);
    let raw;
    try { raw = await body(request); } catch { return json({error: 'Provide valid JSON under 24 KB.'}, 400); }
    const input = tdsCreditSchema.safeParse(raw);
    if (!input.success) return json({error: input.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ')}, 400);
    const c = input.data;
    const res = await withLockedLedger(id, async (tx, l) => {
      const s = await invoicingState(p.row, l, {tx});
      const v = s.views.find(x => x.seq === Number(seq));
      if (!v) return {error: json({error: 'Invoice not found.'}, 404)};
      if (v.status === 'cancelled') return {error: json({error: `Invoice ${v.number} is cancelled by ${v.cancelled_by.join(', ')}, so no TDS is due on it.`, code: 'cancelled'}, 409)};
      if (!v.tds) return {error: json({error: `Invoice ${v.number} has no TDS on it.`, code: 'no_tds'}, 409)};
      const bad = amountProblem(c.amount, v.currency);
      if (bad) return {error: json({error: bad, code: 'invalid_amount'}, 400)};
      const amount = toMinorOf(c.amount, v.currency), entry = {amount_minor: amount, currency: v.currency, invoice_number: v.number, section: s.docs.invoices.find(i => i.row.seq === v.seq)?.content.tds?.section_2025 ?? '', certificate: c.certificate_no, credited: c.received, note: `Form ${c.form}, ${c.quarter}`};
      // MON-06: validate agreement currency and date bounds before inserting so an invalid request never leaves an orphan row + 503.
      if (l.baseline && l.content && l.agreement) {
        const problem = checkEntry('tds_credit', entry, l.content, l.agreement, 'owner', entryContext(p.row.timezone, l.baseline.decided));
        if (problem) return {error: json({error: problem, code: v.currency !== l.content.currency ? 'currency_mismatch' : 'invalid_date'}, v.currency !== l.content.currency ? 409 : 400)};
      }
      const known = (await tx.unsafe('SELECT id,amount_minor,certificate_no,received FROM scopeflow.tds_credits WHERE project_id=$1 AND invoice_seq=$2', [id, v.seq])).find(r => certificateKey(String(r.certificate_no)) === c.certificate_no);
      if (known) {
        const ref = 'tds:' + known.id;
        if (Number(known.amount_minor) !== amount || known.received !== c.received || await onLedger(ref, tx, id)) return {error: json({error: 'That certificate is already recorded for this invoice.', code: 'duplicate'}, 409)};
        return {baseline: l.baseline, entry, ref};
      }
      const left = toMinorOf(v.tds.amount, v.currency) - toMinorOf(v.tds.credited, v.currency);
      if (left <= 0) return {error: json({error: `The TDS on ${v.number} is already credited.`, code: 'tds_already_credited'}, 409)};
      if (amount > left) return {error: json({error: `At most ${formatMoney(fromMinorOf(left, v.currency), v.currency)} of TDS is open on ${v.number}.`, code: 'tds_exceeds'}, 400)};
      const row = randomUUID();
      await tx.unsafe('INSERT INTO scopeflow.tds_credits (id,owner,project_id,invoice_seq,amount_minor,currency,certificate_no,form,quarter,received,created) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
        [row, p.auth.user, id, v.seq, amount, v.currency, c.certificate_no, c.form, c.quarter, c.received, new Date().toISOString()]);
      return {baseline: l.baseline, entry, ref: 'tds:' + row};
    });
    if (res.error) return res.error;
    if (res.baseline) {
      try { await appendMoneyEntry({baseline: res.baseline, kind: 'tds_credit', payload: res.entry, actor: 'owner', ref: res.ref}); }
      catch (e) {
        console.error('ContractLock tds_credit ledger write failed', JSON.stringify({project_id: id, error: e instanceof Error ? e.message.slice(0, 200) : String(e).slice(0, 200)}));
        return json({error: 'The certificate is saved, but it is not on the signed record yet. Send it again to finish.', code: 'ledger_pending'}, 503);
      }
    }
    const s = await invoicingState(p.row, await loadLedger(id));
    return json({invoice: s.views.find(x => x.seq === Number(seq))}, 201);
  } catch (e) { return failure(e); }
}
const onLedger = async (ref: string, tx: Sql, id: string) => (await tx.unsafe('SELECT 1 FROM scopeflow.ledger_entries WHERE project_id=$1 AND ref=$2', [id, ref])).length > 0;
