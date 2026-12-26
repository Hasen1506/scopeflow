import {z} from 'zod';
import {sha256, GENESIS} from './ledger';
import {dateString} from './scope';
import {roundMajor} from './minor';

// The side record: what either side keeps, asks and answers around an agreement, before or after there is a
// yes. The agreement ledger (lib/ledger.ts) starts at an approved version; most disputes are about what was
// said or how a room looked before that. This is a second hash chain per project with its own names, so the
// first one, and every record already signed, stays exactly as it is. Pure and client-safe.
//
// What it can say is kept apart in four strengths and never blurred (`strengthOf`):
//   kept      you put it here; the date is proven, the content is your word
//   seen      the other side opened the link after you showed it
//   disputed  the other side says it is not right
//   agreed    the other side said it is right
//
// Never change the strings below: they are hashed and signed. Add a v2 next to them instead.

export type SideActor = 'owner' | 'client';
export const sideHash = (e: {prev_hash: string; seq: number; project_id: string; kind: string; actor: string; created: string; payload_hash: string}) =>
  sha256(['contractlock-side-v1', e.prev_hash, e.seq, e.project_id, e.kind, e.actor, e.created, e.payload_hash].join('|'));
export const sideMessage = (hash: string) => 'contractlock-side-entry-v1:' + hash;
export const sideHeadMessage = (projectId: string, count: number, head: string, at: string) => `contractlock-side-head-v1:${projectId}:${count}:${head}:${at}`;

// ---- What an entry may say ----------------------------------------------------------------------------
const sha = z.string().regex(/^[a-f0-9]{64}$/);
export const SIDE_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
/** The largest copy kept on the server. Pictures are made smaller in the browser first (lib/shrink-image.ts). */
export const SIDE_FILE_BYTES = 4_000_000;
export const SIDE_FILES_PER_ENTRY = 24;
export const SIDE_FILES_PER_PROJECT = 200;
export const SIDE_ACCOUNT_BYTES = 500_000_000;
export const SIDE_ENTRIES_PER_PROJECT = 600;
/** Questions still without an end: more than this and nobody reads them. */
export const MAX_OPEN_POINTS = 25;

/** `sha256` is the fingerprint of the original on the person's own device; `copy_sha256` that of the copy kept here. */
export const sideFileSchema = z.object({id: z.string().regex(/^[a-f0-9]{32}$/), name: z.string().trim().min(1).max(160), mime: z.enum(SIDE_MIMES), size: z.number().int().positive(), sha256: sha, copy_sha256: sha}).strict();
export type SideFile = z.infer<typeof sideFileSchema>;
export const KEPT_KINDS = ['photo', 'message', 'document', 'note'] as const;
export type KeptKind = typeof KEPT_KINDS[number];
const day = z.union([z.literal(''), dateString]);
export const keptSchema = z.object({
  title: z.string().trim().min(2, 'Say in a few words what this is').max(160),
  what: z.enum(KEPT_KINDS),
  note: z.string().trim().max(3000).default(''),
  /** Whose words these are, for a message or a call. */
  said_by: z.string().trim().max(120).default(''),
  /** The day it happened, as the person keeping it says. The day it was kept is `created`. */
  happened: day.default(''),
  files: z.array(sideFileSchema).max(SIDE_FILES_PER_ENTRY).default([]),
  /** False keeps it to yourself: the other side sees that a private entry exists, never what it says. */
  visible: z.boolean().default(true),
  salt: z.string().max(80).optional(),
  /** The same thing photographed again (the day you leave, after the work): both pages show the two side by side. */
  again_of: z.number().int().min(1).optional(),
}).strict().refine(k => k.files.length > 0 || k.note.length >= 2, 'Add a photo, a file or a note.');
export const keptAnswerSchema = z.object({
  ref_seq: z.number().int().min(1),
  answer: z.enum(['right', 'wrong']),
  note: z.string().trim().max(2000).default(''),
  signer: z.string().trim().min(2, 'Enter your name').max(120),
}).strict().refine(a => a.answer === 'right' || a.note.length >= 3, 'Say what is not right.');
/** Something kept privately is shown to the other side from now on. */
export const shownSchema = z.object({ref_seq: z.number().int().min(1)}).strict();
/** A stored copy was taken away. Its fingerprint stays, so the original can still be matched. */
export const fileRemovedSchema = z.object({ref_seq: z.number().int().min(1), file_id: z.string().regex(/^[a-f0-9]{32}$/), copy_sha256: sha}).strict();
const money = z.number().finite().min(-10000000000).max(10000000000);
export const AMOUNT_IS = ['extra', 'total'] as const;
export const pointSchema = z.object({
  topic: z.string().trim().min(2, 'Name what this is about').max(120),
  text: z.string().trim().min(3, 'Say what you want').max(2000),
  /** Whether an amount is on top of the agreed price, or is the figure itself. */
  amount_is: z.enum(AMOUNT_IS).default('extra'),
  amount: money.optional(),
  /** Ask the other side what it would cost. */
  wants_price: z.boolean().default(false),
  /** Other ways out the asker can live with; the reader can pick one. */
  options: z.array(z.string().trim().min(1).max(200)).max(4).default([]),
  /** The same question sent to several people at once (an event) carries one id. */
  group: z.string().regex(/^[a-f0-9]{16}$/).optional(),
  name: z.string().trim().max(120).default(''),
}).strict();
export const pointReplySchema = z.object({
  ref_seq: z.number().int().min(1),
  /** The statement being answered (the point or the last reply), so an answer never lands on newer words. */
  to_seq: z.number().int().min(1),
  reply: z.enum(['agree', 'offer', 'no']),
  text: z.string().trim().max(2000).default(''),
  amount: money.optional(),
  name: z.string().trim().max(120).default(''),
}).strict().refine(r => r.reply !== 'offer' || r.text.length >= 2 || r.amount !== undefined, 'Say what you suggest instead.');

export const sideSchemas = {kept: keptSchema, kept_answer: keptAnswerSchema, shown: shownSchema, file_removed: fileRemovedSchema, point: pointSchema, point_reply: pointReplySchema} as const;
export type SideKind = keyof typeof sideSchemas;
export type Kept = z.infer<typeof keptSchema>;
export type KeptAnswer = z.infer<typeof keptAnswerSchema>;
export type Point = z.infer<typeof pointSchema>;
export type PointReply = z.infer<typeof pointReplySchema>;
/** `payload` is null when hidden from the other side; `payload_hash` still commits to it. */
export type SideEntry = {seq: number; kind: SideKind; actor: SideActor; created: string; payload: unknown; payload_hash: string; prev_hash: string; hash: string; signature: string | null};

// ---- The chain ------------------------------------------------------------------------------------------
export async function verifySideChain(projectId: string, entries: SideEntry[]): Promise<{intact: boolean; count: number; head: string; at?: number; reason?: string}> {
  let prev = GENESIS;
  for (const [i, e] of entries.entries()) {
    const bad = (reason: string) => ({intact: false, count: entries.length, head: prev, at: e.seq, reason});
    if (e.seq !== i + 1 || e.prev_hash !== prev) return bad('it does not follow the entry before it');
    if (e.payload !== null && await sha256(JSON.stringify(e.payload)) !== e.payload_hash) return bad('its contents do not match its fingerprint');
    if (await sideHash({...e, project_id: projectId}) !== e.hash) return bad('its fingerprint does not match');
    prev = e.hash;
  }
  return {intact: true, count: entries.length, head: prev};
}

// ---- What the entries add up to -------------------------------------------------------------------------
export type Strength = 'kept' | 'seen' | 'disputed' | 'agreed';
export type KeptView = Omit<Kept, 'salt'> & {
  seq: number; by: SideActor; created: string; hash: string;
  /** When the other side could first see it; null while it is private. */ shown: string | null;
  removed: string[]; answer: (KeptAnswer & {seq: number; on: string}) | null; strength: Strength;
};
/** `lastOpened`: when the other side last opened the link (review_views), which is what "seen" rests on. */
export function keptItems(entries: SideEntry[], lastOpened: string | null = null): KeptView[] {
  const items: KeptView[] = [];
  for (const e of entries) {
    if (e.payload === null) continue;
    if (e.kind === 'kept') {
      const {salt: _salt, ...k} = e.payload as Kept;
      items.push({...k, seq: e.seq, by: e.actor, created: e.created, hash: e.hash, shown: k.visible ? e.created : null, removed: [], answer: null, strength: 'kept'});
      continue;
    }
    const item = items.find(i => i.seq === (e.payload as {ref_seq?: number}).ref_seq);
    if (!item) continue;
    if (e.kind === 'shown') item.shown ??= e.created;
    else if (e.kind === 'file_removed') item.removed.push((e.payload as {file_id: string}).file_id);
    else if (e.kind === 'kept_answer') item.answer = {...(e.payload as KeptAnswer), seq: e.seq, on: e.created};
  }
  for (const i of items) i.strength = i.answer ? (i.answer.answer === 'right' ? 'agreed' : 'disputed') : i.shown && lastOpened && lastOpened > i.shown ? 'seen' : 'kept';
  return items;
}
/** The earlier photo of the same thing, when the reader may see it. */
export const earlierOf = (item: KeptView, items: KeptView[]) => item.again_of ? items.find(i => i.seq === item.again_of) ?? null : null;
/** Private entries are chained by fingerprint; the other side is told how many there are. */
export const hiddenCount = (entries: SideEntry[]) => entries.filter(e => e.payload === null && e.kind === 'kept').length;

export type Said = {seq: number; by: SideActor; name: string; text: string; amount: number | null; reply: 'ask' | 'agree' | 'offer' | 'no'; on: string};
export type PointState = 'open' | 'settled' | 'refused';
export type PointView = {
  seq: number; topic: string; amount_is: Point['amount_is']; wants_price: boolean; options: string[]; group: string | null; opened_by: SideActor; said: Said[];
  state: PointState; /** Whose answer is awaited; null once settled. */ turn: SideActor | null; last: Said;
  /** Settled: the words both sides ended on, and the amount that goes with them. */ outcome: {text: string; amount: number | null; on: string} | null;
};
const other = (a: SideActor): SideActor => (a === 'owner' ? 'client' : 'owner');
export function pointsOf(entries: SideEntry[]): PointView[] {
  const points: PointView[] = [];
  for (const e of entries) {
    if (e.payload === null) continue;
    if (e.kind === 'point') {
      const p = e.payload as Point;
      const first: Said = {seq: e.seq, by: e.actor, name: p.name, text: p.text, amount: p.amount ?? null, reply: 'ask', on: e.created};
      points.push({seq: e.seq, topic: p.topic, amount_is: p.amount_is, wants_price: p.wants_price, options: p.options, group: p.group ?? null, opened_by: e.actor, said: [first], state: 'open', turn: other(e.actor), last: first, outcome: null});
    } else if (e.kind === 'point_reply') {
      const r = e.payload as PointReply, p = points.find(x => x.seq === r.ref_seq);
      if (!p) continue;
      const agreedTo = p.last;
      // Picking one of the answers the asker said they can live with settles it: both have then said the same.
      const picked = r.reply === 'offer' && r.amount === undefined && e.actor !== p.opened_by && p.last.seq === p.seq && p.options.includes(r.text);
      const said: Said = {seq: e.seq, by: e.actor, name: r.name, text: r.text, amount: r.amount ?? null, reply: r.reply, on: e.created};
      p.said.push(said); p.last = said;
      if (r.reply === 'agree') { p.state = 'settled'; p.turn = null; p.outcome = {text: agreedTo.text || p.said.findLast(s => s.seq < agreedTo.seq && s.text)?.text || p.topic, amount: agreedTo.amount, on: e.created}; }
      else if (picked) { p.state = 'settled'; p.turn = null; p.outcome = {text: r.text, amount: null, on: e.created}; }
      else { p.state = r.reply === 'no' ? 'refused' : 'open'; p.turn = other(e.actor); }
    }
  }
  return points;
}
/** Points waiting for `who`. */
export const pointsFor = (points: PointView[], who: SideActor) => points.filter(p => p.turn === who && p.state === 'open');

/** The middle of the last two figures, rounded to something a person would say; null when there is no gap to split. */
export function middle(p: PointView, currency: string): number | null {
  const mine = p.said.findLast(s => s.by === 'owner' && s.amount !== null)?.amount, theirs = p.said.findLast(s => s.by === 'client' && s.amount !== null)?.amount;
  if (p.state === 'settled' || mine == null || theirs == null || mine === theirs) return null;
  const gap = Math.abs(mine - theirs), step = 10 ** Math.max(0, Math.floor(Math.log10(gap)) - 1) || 1;
  const m = roundMajor(Math.round((mine + theirs) / 2 / step) * step, currency);
  return m === mine || m === theirs ? null : m;
}

/** Null when the entry may be added, else the reason in plain words. */
export function checkSide(kind: SideKind, payload: unknown, actor: SideActor, entries: SideEntry[]): string | null {
  if (kind === 'point') return pointsOf(entries).filter(p => p.state === 'open').length >= MAX_OPEN_POINTS ? `${MAX_OPEN_POINTS} questions are still open. Settle some of them first.` : null;
  if (kind === 'point_reply') {
    const r = payload as PointReply, p = pointsOf(entries).find(x => x.seq === r.ref_seq);
    if (!p) return 'That question was not found.';
    if (p.state === 'settled') return 'This is already settled.';
    if (p.last.seq !== r.to_seq) return 'They said something new in the meantime. Read it, then answer.';
    if (p.last.by === actor && r.reply === 'agree') return 'It is their turn: you cannot agree to your own words.';
    if (p.last.reply === 'no' && r.reply === 'agree') return 'There is nothing to agree to: the last answer was no. Suggest something else.';
    return null;
  }
  if (kind === 'kept') {
    const again = (payload as Kept).again_of;
    return again === undefined || keptItems(entries).some(i => i.seq === again && i.by === actor && i.files.length) ? null : 'The earlier photo was not found on this record.';
  }
  const ref = (payload as {ref_seq: number}).ref_seq, item = keptItems(entries).find(i => i.seq === ref);
  if (!item) return 'That was not found on this record.';
  if (kind === 'shown') return item.shown ? 'They can already see this.' : null;
  if (kind === 'file_removed') {
    const id = (payload as {file_id: string}).file_id;
    return !item.files.some(f => f.id === id) ? 'That file was not found.' : item.removed.includes(id) ? 'This copy was already removed.' : null;
  }
  const a = payload as KeptAnswer;
  if (item.by === actor) return 'Only the other side can answer this.';
  if (!item.shown) return 'That was not found on this record.';
  return item.answer?.answer === a.answer && item.answer.note === a.note ? 'You already said so.' : null;
}

/** One line per entry for statements, packs and the history. */
export function describeSide(e: SideEntry): string {
  const who = e.actor === 'owner' ? 'Owner' : 'Client';
  if (e.payload === null) return `${who} kept a private entry`;
  if (e.kind === 'kept') { const k = e.payload as Kept; return `${who} kept “${k.title}”${k.files.length ? ` (${k.files.length} ${k.files.length === 1 ? 'file' : 'files'})` : ''}`; }
  if (e.kind === 'kept_answer') { const a = e.payload as KeptAnswer; return `${a.signer} said entry ${a.ref_seq} is ${a.answer === 'right' ? 'right' : 'not right'}${a.note ? `: ${a.note}` : ''}`; }
  if (e.kind === 'shown') return `${who} showed entry ${(e.payload as {ref_seq: number}).ref_seq} to the other side`;
  if (e.kind === 'file_removed') return `${who} removed the stored copy of a file in entry ${(e.payload as {ref_seq: number}).ref_seq}`;
  if (e.kind === 'point') { const p = e.payload as Point; return `${who} asked about ${p.topic}: ${p.text}`; }
  const r = e.payload as PointReply;
  return `${r.name || who} ${r.reply === 'agree' ? 'agreed' : r.reply === 'no' ? 'said no' : 'suggested'} on question ${r.ref_seq}${r.text ? `: ${r.text}` : ''}${r.amount !== undefined ? ` (${r.amount})` : ''}`;
}
