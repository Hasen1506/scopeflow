import {db} from './server';

/**
 * MON-02: an entry for money recorded by hand does not say its currency; it is read as the agreement's. So once
 * money is on a project's record, a new version keeps the currency of the agreement in force. Invoices alone fix
 * nothing: they say their own. A project whose versions changed currency before this rule goes on in the currency
 * it has now.
 */
const RECORDED = "kind IN ('payment','payment_received','payment_claim_confirmed','refund','tds_credit')";
const AGREED = (project: string) => `(SELECT content::jsonb->>'currency' FROM versions agreed WHERE agreed.project_id=${project} AND agreed.status='approved' ORDER BY agreed.version DESC LIMIT 1)`;

/** SQL condition: a version in the currency `next` (an expression or `?`) may follow in `project` (a column). For the write itself, under the project's lock. */
export const mayUseCurrency = (project: string, next: string) =>
  `(NOT EXISTS (SELECT 1 FROM ledger_entries WHERE project_id=${project} AND ${RECORDED}) OR ${AGREED(project)}=${next})`;

/** The currency every new version of a project keeps, or null while it may still change. */
export async function fixedCurrency(project: string): Promise<string | null> {
  const r = await db().prepare(`SELECT ${AGREED('p.id')} AS currency FROM projects p WHERE p.id=? AND EXISTS (SELECT 1 FROM ledger_entries WHERE project_id=p.id AND ${RECORDED})`).bind(project).first<{currency: string | null}>();
  return r?.currency ?? null;
}
