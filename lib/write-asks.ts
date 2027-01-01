// What an agreement still leaves open, as questions one person would ask another: one at a time, the needed ones
// first, and only those that fit this kind of deal and this side of it (docs/new-look.md, NL-53). Pure. The sentences
// are English keys; the page says them in the reader's language, and `say` writes the answer into the agreement in
// the language of the person writing it.
import {itemsTotal} from './money';
import {applySmartFix, detectUniversalVerticalForScope, issueTargetField, lintScope, type LintIssue} from './lint';
import {scopeFieldCopy} from './editor';
import {formatMoney, itemLine, itemsOf, senderPays, type Scope} from './scope';
import {withItems} from './with-items';
import type {VerticalId} from './universal-verticals';

/** The lines of the agreement that can be opened on their own. One line of work is `item:<id>`. */
export type LineId = 'title' | 'client' | 'items' | `item:${string}` | 'fee' | 'revisions' | 'payer' | 'tax' | 'deposit' | 'terms' | 'milestones' | 'fx' | 'bank' | 'due' | 'inputs' | 'exclusions' | 'notes' | 'language';
type Say = (text: string) => string;
export type Pick = {label: string; apply?: (s: Scope, say: Say) => Scope; open?: LineId; skip?: true};
export type Ask = {
  id: string; line: LineId; kind: 'text' | 'lines' | 'amount' | 'date' | 'pick';
  /** Without it there is nothing to say yes to, so it cannot be skipped. */
  must?: true;
  ask: string; why?: string; hint?: string;
  /** What an answer adds to the agreement, shown before it is added. */
  adds?: string;
  picks: Pick[];
  /** A typed answer, always worked out from the draft as it was when the question came up. */
  write?: (base: Scope, text: string, ids: string[]) => Scope;
};

const PAID = /pay|paid|deposit|invoice|upfront|up-front|refund|advance|balance|milestone|भुगतान|एडवांस|अग्रिम|पैसे|बाकी|பணம்|முன்பண|கட்டண|மீதி/i;
const CALLED_OFF = /cancel|call(?:ed|s)? (?:it )?off|reschedul|postpone|रद्द|ரத்து/i;
const MADE_TO_TASTE = /design|logo|brand|identity|website|web ?site|landing page|\bapp\b|video|reel|photo|\bedit|writ(?:e|ing)|copy|article|blog|content|illustrat|poster|flyer|brochure|banner|animation|music|album|डिज़ाइन|डिजाइन|लोगो|पोस्टर|वेबसाइट|वीडियो|फ़ोटो|फोटो|வடிவமை|லோகோ|போஸ்டர்|இணையதள|வீடியோ|புகைப்பட/i;
/** The two kinds of deal the word lists only know in English, for the one paying and for the date. */
const RENT = /किराय|किराए|வாடகை/, EVENT = /शादी|विवाह|सगाई|जन्मदिन|திருமண|கல்யாண|நிச்சயதார்த்த|பிறந்தநாள்|விழா/;
/** Deals where nobody "finishes a job": what counts as done, and calling it off, are asked in other words or not at all. */
const NOT_A_JOB: ReadonlySet<VerticalId> = new Set(['housing-rent', 'personal-loans-iou', 'used-vehicles-resale', 'cofounders-collabs']);

const join = (a: string, b: string, max = 3000) => [a.trim(), b.trim()].filter(Boolean).join('\n').slice(0, max);
const split = (text: string) => text.split('\n').map(x => x.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(x => x.length > 1);
const named = (s: Scope) => itemsOf(s).filter(i => i.title.trim());
const accept = (s: Scope, text: string): Scope => {
  const items = itemsOf(s).map(i => i.acceptance.trim() ? i : {...i, acceptance: text.trim().slice(0, 1000)});
  return {...s, items, deliverables: items.map(itemLine).join('\n')};
};
const terms = (s: Scope, text: string, deposit?: number): Scope => {
  const {payment_terms: _t, ...rest} = s, t = text.trim().slice(0, 500);
  return {...rest, ...(deposit ? {deposit_pct: deposit} : {}), ...(t ? {payment_terms: t} : {})};
};
export const NOT_NEEDED = 'Not needed';

/** The parts without which there is nothing to agree to. */
export function missing(s: Scope): ('title' | 'client' | 'items')[] {
  return [...(s.title.trim().length < 3 ? ['title' as const] : []), ...(s.client.trim().length < 2 ? ['client' as const] : []), ...(!named(s).length ? ['items' as const] : [])];
}

/** Every open question for this draft, in the order they are asked. */
export function asksFor(s: Scope, today = new Date().toISOString().slice(0, 10), say?: Say): Ask[] {
  const pays = senderPays(s), copy = scopeFieldCopy(s), kind = copy.kind, vertical = detectUniversalVerticalForScope(s), about = vertical?.id;
  const words = [s.title, ...itemsOf(s).map(i => i.title)].join(' '), letting = kind === 'rental' || about === 'housing-rent' || RENT.test(words);
  const job = !letting && (!about || !NOT_A_JOB.has(about)), rent = pays && letting, loan = about === 'personal-loans-iou';
  const items = named(s), fee = Number.isFinite(s.fee) ? s.fee : 0, need = missing(s), out: Ask[] = [];
  const all = [s.notes, s.exclusions, s.payment_terms ?? '', ...items.map(i => i.acceptance)].join('\n');
  const add = (a: Omit<Ask, 'picks'> & {picks?: Pick[]}) => out.push({...a, picks: a.picks ?? []});
  const skip = (label: string): Pick => ({label, skip: true});

  if (need.includes('title')) add({id: 'title', line: 'title', kind: 'text', must: true, ask: 'What is this about?', why: 'A few words you would both recognise.', hint: rent ? 'e.g. Flat in Indiranagar' : 'e.g. Kitchen painting', write: (b, t) => ({...b, title: t.slice(0, 160)})});
  if (need.includes('client')) add({id: 'client', line: 'client', kind: 'text', must: true, ask: pays ? 'Who are you paying?' : 'Who is it for?', why: 'Their name, or the name of their business.', write: (b, t) => ({...b, client: t.slice(0, 120)})});
  if (need.includes('items')) add({
    id: 'items', line: 'items', kind: 'lines', must: true, ask: rent ? 'What are you getting for it?' : pays ? 'What will they do for you?' : 'What will you do for them?',
    why: 'One thing on each line. What is not written here is not part of the deal.', hint: copy.deliverablePlaceholder,
    picks: s.title.trim().length > 2 ? [{label: `“${s.title.trim()}” is all of it`, apply: b => withItems(b, [{id: 'i_all', title: b.title.trim().slice(0, 200), qty: 1, unit: '', price: null, acceptance: ''}])}] : [],
    write: (b, t, ids) => withItems(b, split(t).slice(0, 60).map((title, n) => ({id: ids[n] ?? 'i_line' + (n + 1), title: title.slice(0, 200), qty: 1, unit: '', price: null, acceptance: ''}))),
  });
  const sum = itemsTotal(items, s.currency), adds = sum.priced > 0 && sum.total > 0;
  if (!(fee > 0)) add({
    id: 'fee', line: 'fee', kind: 'amount', ask: loan ? 'How much is it?' : 'How much in all?', why: loan ? undefined : pays ? 'The price you were told. If tax comes on top, add it as its own line.' : 'Before tax, if you charge any.',
    picks: [...(adds ? [{label: `The lines add up to ${formatMoney(sum.total, s.currency)}: use that`, apply: (b: Scope) => ({...b, fee: sum.total})}] : []), skip('No money changes hands')],
  });
  else if (adds && (sum.priced === items.length ? Math.abs(sum.total - fee) > 0.005 : sum.total > fee + 0.005)) add({
    id: `sum:${sum.total}:${fee}`, line: 'fee', kind: 'pick', ask: `The lines add up to ${formatMoney(sum.total, s.currency)}, but the price is ${formatMoney(fee, s.currency)}. Which is right?`,
    picks: [{label: formatMoney(sum.total, s.currency), apply: b => ({...b, fee: sum.total})}, skip(formatMoney(fee, s.currency))],
  });

  if (!s.due) add({id: 'due', line: 'due', kind: 'date', ask: loan ? 'When will it be paid back?' : rent ? 'When do you move in?' : kind === 'event' || EVENT.test(words) ? 'When is it?' : 'When should it be done?', picks: [skip('No fixed date')]});
  else if (s.due < today) add({id: 'past:' + s.due, line: 'due', kind: 'date', ask: 'That date has passed. When should it be?', picks: [skip('Leave it as it is')]});

  if (fee > 0 && !loan && !s.payment_terms && !s.milestones?.length) {
    if (s.deposit_pct) add({
      id: 'rest', line: 'terms', kind: 'text', ask: 'When is the rest paid?', why: 'You have written an advance, but not when the balance is due.',
      picks: [...(job ? [{label: 'When it is done', apply: (b: Scope, say: Say) => terms(b, say('The rest when the work is done.'))}] : []), {label: 'Within 15 days after', apply: (b, say) => terms(b, say(job ? 'The rest within 15 days after the work is done.' : 'The rest within 15 days after that date.'))}],
      write: (b, t) => terms(b, t),
    });
    else if (!PAID.test(all)) add({
      id: 'pay', line: 'terms', kind: 'text', ask: rent ? 'When do you pay it?' : pays ? 'When do you pay them?' : 'When do they pay you?',
      why: rent ? undefined : pays ? 'Paying a part now and the rest at the end keeps you both safe.' : 'A part before you start means they are serious.',
      picks: job ? [
        {label: 'Half now, half when it is done', apply: (b, say) => terms(b, say('The rest when the work is done.'), 50)},
        {label: '30% now, the rest when it is done', apply: (b, say) => terms(b, say('The rest when the work is done.'), 30)},
        {label: 'All of it when it is done', apply: (b, say) => terms(b, say('All of it when the work is done.'))},
        {label: 'In several parts', open: 'milestones'},
      ] : [{label: 'All of it on that day', apply: (b, say) => terms(b, say('All of it on the day.'))}, {label: 'In several parts', open: 'milestones'}],
      write: (b, t) => terms(b, t),
    });
  }

  // The traps belong to the side that usually falls into them. Asking a caterer to protect the host would only confuse.
  const issues = lintScope(s, today, say).issues, traps = vertical && !!vertical.userPays === pays ? issues.filter(i => i.rule === 'vertical-trap' && i.meta?.safeguardId) : [];
  const trap = (i: LintIssue) => {
    const t = vertical!.traps.find(x => x.safeguardId === i.meta!.safeguardId)!;
    add({id: 'trap:' + t.safeguardId, line: 'notes', kind: 'pick', ask: t.safeguardLabel, why: t.whyItHurts, adds: t.safeguardClause, picks: [{label: 'Add it', apply: (b, say) => applySmartFix(b, i, say)?.next ?? b}, skip(NOT_NEEDED)]});
  };
  traps.filter(i => i.severity !== 'info').forEach(trap);
  for (const i of issues.filter(x => x.rule === 'vague-language')) {
    const word = /^“(.+?)”: /.exec(i.message)?.[1] ?? '', line: LineId = i.field === 'items' && i.item_id ? `item:${i.item_id}` : i.field === 'exclusions' ? 'exclusions' : 'notes', fixed = i.rewrite ? applySmartFix(s, i) : null;
    if (!word) continue;
    add({id: `vague:${line}:${i.subfield ?? ''}:${word.toLowerCase()}`, line, kind: 'pick', ask: `What do you mean by “${word}”?`, why: i.fix, picks: [
      ...(fixed ? [{label: i.rewrite!.replace.trim() ? `Write “${i.rewrite!.replace.trim()}”` : `Take out “${word}”`, apply: (b: Scope) => applySmartFix(b, i)?.next ?? b}] : []),
      {label: 'Change that line', open: line}, skip('Leave it as it is')]});
  }

  if (items.length && job && !rent && items.every(i => !i.acceptance.trim())) add({
    id: 'done', line: 'items', kind: 'text', ask: 'How will you both know it is done?', why: 'This is what settles it if you see it differently later.',
    picks: [{label: 'When it is handed over', apply: (b, say) => accept(b, say('It has been handed over'))}, {label: pays ? 'When I say so in writing' : 'When they say so in writing', apply: (b, say) => accept(b, say('Accepted in writing'))}],
    write: (b, t) => accept(b, t),
  });
  if (!pays && kind === 'project' && s.revisions === 0 && !s.revision_bank && MADE_TO_TASTE.test(words)) add({
    id: 'rounds', line: 'revisions', kind: 'pick', ask: 'How many rounds of changes are included?', why: 'Without a number, changes can go on for ever.',
    picks: [1, 2, 3].map((n): Pick => ({label: String(n), apply: b => ({...b, revisions: n})})).concat(skip('None')),
  });
  if (job && !rent && fee > 0 && !CALLED_OFF.test(all)) add({
    id: 'cancel', line: 'notes', kind: 'text', ask: 'What happens if one of you calls it off?', why: 'Easier to agree now than on the day it happens.',
    picks: [
      {label: 'Work done is paid for, the rest goes back', apply: (b, say) => ({...b, notes: join(b.notes, say('If either side cancels, the work done up to that day is paid for, and anything paid beyond that is returned within 7 days.'))})},
      {label: 'Whoever calls it off loses the advance', apply: (b, say) => ({...b, notes: join(b.notes, say('If the person paying cancels, the advance is kept. If the person doing the work cancels, the advance is returned in full within 7 days.'))})},
      ...(s.due ? [{label: 'Free until 7 days before', apply: (b: Scope, say: Say) => ({...b, notes: join(b.notes, say('Either side can cancel free of charge up to 7 days before the date. After that, work done and costs already paid are owed.'))})}] : []),
    ],
    write: (b, t) => ({...b, notes: join(b.notes, t)}),
  });
  if (!s.exclusions.trim()) {
    const extra = pays ? undefined : issues.find(i => i.rule === 'category-exclusions' && issueTargetField(i) === 'exclusions')?.meta?.missing;
    add({
      id: 'out', line: 'exclusions', kind: 'lines', ask: 'Is anything not included?', why: 'Write what they might think is part of it, but is not.',
      picks: [...(extra?.length ? [{label: `Add: ${extra.join(', ')}`, apply: (b: Scope, say: Say) => ({...b, exclusions: extra.map(x => { const t = say(x); return t.charAt(0).toUpperCase() + t.slice(1); }).join('\n')})}] : []), skip('Nothing to add')],
      write: (b, t) => ({...b, exclusions: split(t).join('\n').slice(0, 3000)}),
    });
  }
  if (!pays && job && !s.client_inputs?.length) add({
    id: 'needs', line: 'inputs', kind: 'lines', ask: 'What do you need from them before you can start?', why: 'If it comes late, the date moves, and the record shows why.', hint: copy.clientInputPlaceholder,
    picks: [skip('Nothing')], write: (b, t, ids) => ({...b, client_inputs: split(t).slice(0, 20).map((title, n) => ({id: ids[n] ? 'c' + ids[n] : 'c_line' + (n + 1), title: title.slice(0, 200), due: ''}))}),
  });
  traps.filter(i => i.severity === 'info').forEach(trap);
  if (issues.some(i => i.rule === 'client-input-after-due')) add({id: 'late-input', line: 'inputs', kind: 'pick', ask: 'You need something from them only after the job is due. Is that right?', picks: [{label: 'Change that line', open: 'inputs'}, skip('Leave it as it is')]});
  return out;
}

/** The line a refused field belongs to (scopeSchema's names, as the server gives them). */
export function lineOfField(field: string): LineId | null {
  return ({title: 'title', client: 'client', deliverables: 'items', items: 'items', fee: 'fee', currency: 'fee', revisions: 'revisions', due: 'due', payer: 'payer', tax_pct: 'tax', tax_label: 'tax', deposit_pct: 'deposit', payment_terms: 'terms', milestones: 'milestones', fx: 'fx', revision_bank: 'bank', client_inputs: 'inputs', exclusions: 'exclusions', notes: 'notes', language: 'language'} as Record<string, LineId>)[field] ?? null;
}
