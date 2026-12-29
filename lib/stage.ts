// Where a project stands, from real records only (latest version status, its review link, the archive flag
// and the ledger's pending change orders). Pure: shared by the Projects home, the project view and the tests.
//
// ContractLock does not track whether a review link was actually delivered to the client, so a saved, pending
// version with a working link is "Awaiting review", never "Sent". A pending version whose link is revoked is
// back to "Draft": nobody can approve it until a new link is made.

export type StageId = 'draft' | 'awaiting' | 'changes_requested' | 'approved' | 'change_pending' | 'archived';
export type StepId = 'scope' | 'approval' | 'changes' | 'payment';
export type StepState = 'done' | 'current' | 'todo' | 'attention';
export type NextKind = 'save' | 'send' | 'copy_link' | 'replace_link' | 'revise' | 'change_order' | 'restore' | 'confirm_payment' | 'fix_delivery' | 'answer_request' | 'check_payment' | 'pay_details' | 'countersign';

export type StageInput = {
  saved: boolean;
  status?: string | null; // 'pending' | 'approved' | 'changes_requested'
  revoked?: boolean | number | null;
  archived?: boolean | string | null;
  pendingChanges?: number;
  /** AGR-03: the approved version that still applies while the latest one is a draft, waiting or sent back. */
  inForce?: number | null;
  /** What the client says they paid and the owner has not confirmed, already formatted ("₹5,000.00"). */
  claimed?: string | null;
  /** The sender pays, and the person paid says a recorded payment has not arrived. */
  paymentMissing?: boolean;
  /** The client answered a delivery with "not accepted" and nothing newer replaced it. */
  deliveryObjected?: boolean;
  /** Things the client asked for on their link that have no answer yet. */
  openRequests?: number;
  /** The client owes money and their page shows no way to pay it. */
  noPayDetails?: boolean;
  /** The sender is the one paying (`payer: "sender"`). */
  youPay?: boolean;
  /** Every rupee, dollar or euro agreed has been received. */
  paidInFull?: boolean;
  /** Roles asked to countersign the approved version that have not signed yet. */
  toSign?: string[];
  /** What the client wrote when they sent the scope back. */
  said?: string | null;
};

const listOf = (names: string[]) => names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
const short = (s: string) => s.length > 280 ? s.slice(0, 279).trimEnd() + '…' : s;

export const STAGE_LABEL: Record<StageId, string> = {
  draft: 'Draft',
  awaiting: 'Awaiting review', // visual #30: the same words as the Approval card (lib/scope.ts label)
  changes_requested: 'Changes requested',
  approved: 'Approved',
  change_pending: 'Change pending',
  archived: 'Archived',
};

/** The workflow stage, ignoring the archive flag (archived projects keep their underlying stage for the tracker). */
export function baseStage(i: StageInput): Exclude<StageId, 'archived'> {
  if (!i.saved) return 'draft';
  if (i.status === 'approved') return (i.pendingChanges ?? 0) > 0 ? 'change_pending' : 'approved';
  if (i.status === 'changes_requested') return 'changes_requested';
  return i.revoked ? 'draft' : 'awaiting';
}
export function stageOf(i: StageInput): StageId {
  return i.saved && i.archived ? 'archived' : baseStage(i);
}

export type Step = {id: StepId; label: string; state: StepState; note: string};
/** Scope → Approval → Changes → Payment, each with a state and a few words saying why. */
export function trackerSteps(i: StageInput): Step[] {
  const steps = stepsOf(i);
  // An earlier approved version is still the agreement: its changes and payments are open, not "after approval".
  if (i.openRequests) return steps.map(s => s.id === 'changes' ? {...s, state: 'attention' as const, note: i.openRequests === 1 ? '1 request to answer' : `${i.openRequests} requests to answer`} : s.id === 'payment' ? {...s, state: s.state === 'current' ? 'todo' as const : s.state, note: i.inForce ? `Version ${i.inForce} applies` : s.note} : s);
  return i.inForce ? steps.map(s => s.id === 'changes' || s.id === 'payment' ? {...s, note: `Version ${i.inForce} applies`} : s) : steps;
}
function stepsOf(i: StageInput): Step[] {
  const s = baseStage(i), pending = i.pendingChanges ?? 0;
  const step = (id: StepId, label: string, state: StepState, note: string): Step => ({id, label, state, note});
  switch (s) {
    case 'draft': return i.saved
      ? [step('scope', 'Scope', 'done', 'Saved'), step('approval', 'Approval', 'attention', 'Link revoked'), step('changes', 'Changes', 'todo', 'After approval'), step('payment', 'Payment', 'todo', 'After approval')]
      : [step('scope', 'Scope', 'current', 'Not saved yet'), step('approval', 'Approval', 'todo', 'Save to get a link'), step('changes', 'Changes', 'todo', 'After approval'), step('payment', 'Payment', 'todo', 'After approval')];
    case 'awaiting': return [step('scope', 'Scope', 'done', 'Saved'), step('approval', 'Approval', 'current', 'Awaiting client'), step('changes', 'Changes', 'todo', 'After approval'), step('payment', 'Payment', 'todo', 'After approval')];
    case 'changes_requested': return [step('scope', 'Scope', 'current', 'Revise it'), step('approval', 'Approval', 'attention', 'Changes requested'), step('changes', 'Changes', 'todo', 'After approval'), step('payment', 'Payment', 'todo', 'After approval')];
    case 'change_pending': return [step('scope', 'Scope', 'done', 'Saved'), step('approval', 'Approval', 'done', 'Approved'), step('changes', 'Changes', 'current', `${pending} awaiting client`), step('payment', 'Payment', 'todo', 'Agreement settling')];
    case 'approved': return [step('scope', 'Scope', 'done', 'Saved'), step('approval', 'Approval', 'done', 'Approved'), step('changes', 'Changes', 'done', 'None pending'), i.paidInFull ? step('payment', 'Payment', 'done', 'Paid in full') : step('payment', 'Payment', 'current', i.noPayDetails ? 'Say how to pay you' : 'Receipt ready')];
  }
}

/** Which text the step uses. One kind of button can follow three different situations. */
export type NextId = Exclude<NextKind, 'change_order'> | 'paid_in_full' | 'agreed_you_pay' | 'agreed';
/** `id` and `vars` let lib/i18n/next-strings.ts say the same step in the owner's language. */
export type Next = {kind: NextKind; title: string; detail: string; id: NextId; vars: Record<string, string | number>};
/** The single most useful next step for a project, phrased for the freelancer. */
export function nextStep(i: StageInput & {client?: string}): Next {
  const next = nextOf(i), still = !!i.inForce && !i.archived && i.status !== 'approved' && !i.claimed && !i.deliveryObjected && !i.paymentMissing && !i.openRequests;
  const id: NextId = next.kind !== 'change_order' ? next.kind : i.paidInFull ? 'paid_in_full' : i.youPay ? 'agreed_you_pay' : 'agreed';
  const vars = {who: i.client?.trim() || 'your client', amount: i.claimed ?? '', n: i.openRequests ?? 0, signers: (i.toSign ?? []).join(', '), text: next.kind === 'revise' && i.said?.trim() ? short(i.said.trim()) : '', still: still ? i.inForce! : ''};
  return {...next, id, vars, ...(still ? {detail: `${next.detail} Until they approve it, version ${i.inForce} is still your agreement.`} : {})};
}
function nextOf(i: StageInput & {client?: string}): Pick<Next, 'kind' | 'title' | 'detail'> {
  const who = i.client?.trim() || 'your client';
  if (i.saved && i.archived) return {kind: 'restore', title: 'Archived', detail: 'The signed record and links are kept. Restore the project to add versions or change orders.'};
  // The client did something and is waiting for the owner: that comes before anything the owner might start.
  if (i.claimed) return {kind: 'confirm_payment', title: `${who} says they paid ${i.claimed}`, detail: 'Check that the money arrived, then confirm it. It counts, and goes on the signed record, only once you do.'};
  if (i.deliveryObjected) return {kind: 'fix_delivery', title: `${who} did not accept a delivery`, detail: 'What they said is missing is on the record under Changes. Fix it, then record the delivery again.'};
  if (i.paymentMissing) return {kind: 'check_payment', title: `${who} says a payment has not arrived`, detail: 'Check the transfer with your bank and send them its reference. They can confirm it on the same link when it lands.'};
  if (i.openRequests) return {kind: 'answer_request', title: i.openRequests === 1 ? `${who} asked for something more` : `${who} asked for ${i.openRequests} more things`, detail: 'See whether the agreement covers it. Then put a price on it, or say it is included.'};
  switch (baseStage(i)) {
    case 'draft': return i.saved
      ? {kind: 'replace_link', title: 'Make a new review link', detail: 'This version’s link is revoked, so nobody can approve it. Replace the link, then share it.'}
      : {kind: 'save', title: 'Write the scope, then save it', detail: 'Saving locks this version and creates the review link your client approves.'};
    case 'awaiting': return {kind: 'send', title: `Waiting for ${who} to approve`, detail: 'Send the review link, or copy it into your own message. The decision appears here as soon as it is made.'};
    case 'changes_requested': return {kind: 'revise', title: `${who} asked for changes`, detail: (i.said?.trim() ? `They wrote: “${short(i.said.trim())}” ` : '') + 'Edit the scope and save a new version, then send its link. Their old link leads to it.'};
    case 'change_pending': return {kind: 'copy_link', title: `Change order awaiting ${who}`, detail: 'Your client approves it on the same review link. The fee changes only once they approve.'};
    case 'approved': if (i.toSign?.length) return {kind: 'countersign', title: `${listOf(i.toSign)} still ${i.toSign.length === 1 ? 'has' : 'have'} to sign`, detail: `${who} approved it. ${i.toSign.length === 1 ? 'Send the signer their own link. They get' : 'Send each signer their own link. They get'} a code by email or phone and sign there, without an account.`};
      if (i.noPayDetails && !i.paidInFull && !i.youPay) return {kind: 'pay_details', title: `${who} agreed. Say how to pay you`, detail: 'Their page shows the amount but no way to pay it. Add your bank or UPI details once, and every client link shows them.'};
      return i.paidInFull ? {kind: 'change_order', title: 'Paid in full', detail: 'Everything agreed so far has been paid. The signed record stays here, and on your client’s link.'} : i.youPay ? {kind: 'change_order', title: `${who} agreed: it is on record`, detail: 'Write down each payment you make under Payment; they can confirm it arrived. If the work or the price has to change, send a change and they say yes to it.'} : {kind: 'change_order', title: 'Approved: the agreement is on record', detail: 'Download the signed receipt for your invoice. If your client asks for more, put a price on it under Changes and they can say yes on their link.'};
  }
}
