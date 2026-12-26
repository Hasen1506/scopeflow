import {db} from './server';
import {lockKey} from '@/db/client';
import {cleanLegacyPhantomGuests, eventAmount, type EventCollection} from './event-collections';

// Event collections and advisor history, on the same database layer as everything else (ARC): one
// pool, one schema rule, one transaction helper.

export type SaveResult = 'saved' | 'not_found' | 'limit';
export const MAX_COLLECTIONS = 50;
const whole = (n: unknown) => Math.min(2_000_000_000, Math.max(0, Math.round(Number(n) || 0)));

export async function listCollections(owner: string): Promise<EventCollection[]> {
  const [cols, subs, vendors] = await db().batch([
    db().prepare('SELECT id,kind,title,jurisdiction,currency,start_date AS "startDate",end_date AS "endDate",city,primary_contact_name AS "primaryContactName",primary_contact_phone AS "primaryContactPhone",notes FROM scopeflow.event_collections WHERE owner_uid=? ORDER BY updated_at DESC').bind(owner),
    db().prepare('SELECT id,collection_id AS "collectionId",sort_order AS "sortOrder",title,event_date AS "eventDate",time_slot AS "timeSlot",venue_name AS "venueName",venue_address AS "venueAddress",guest_count AS "guestCount",coordinator_name AS "coordinatorName",coordinator_phone AS "coordinatorPhone",status,notes FROM scopeflow.sub_events WHERE owner_uid=? ORDER BY sort_order,created_at').bind(owner),
    db().prepare('SELECT id,collection_id AS "collectionId",sub_event_id AS "subEventId",category,vendor_name AS "vendorName",contact_person AS "contactPerson",contact_phone AS "contactPhone",contact_email AS "contactEmail",whatsapp_number AS "whatsappNumber",agreed_fee AS "agreedFee",advance_paid AS "advancePaid",payment_due_date AS "paymentDueDate",utr_reference AS "utrReference",CASE WHEN EXISTS (SELECT 1 FROM scopeflow.versions v WHERE v.project_id=event_vendors.project_id AND v.status=\'approved\') THEN \'confirmed\' WHEN agreement_status=\'draft\' AND EXISTS (SELECT 1 FROM scopeflow.versions v WHERE v.project_id=event_vendors.project_id) THEN \'whatsapp-sent\' ELSE agreement_status END AS "agreementStatus",clause_summary AS "clauseSummary",deliverables,project_id AS "projectId" FROM scopeflow.event_vendors WHERE owner_uid=? ORDER BY created_at').bind(owner),
  ]);
  const text = (row: Record<string, unknown>) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v === null && k !== 'subEventId' && k !== 'projectId' ? '' : v]));
  return cols.results.map(c => cleanLegacyPhantomGuests({
    ...text(c),
    subEvents: subs.results.filter(s => s.collectionId === c.id).map(text),
    vendors: vendors.results.filter(v => v.collectionId === c.id).map(v => ({...text(v), agreedFee: Number(v.agreedFee), advancePaid: Number(v.advancePaid)})),
  } as unknown as EventCollection));
}

/**
 * Creates or replaces one collection. The owner is part of the upsert's condition (K2): an id that
 * belongs to someone else changes nothing and reads as "not found". The rows are written in one
 * statement per table, all in one transaction, only when the collection is the caller's.
 */
export async function saveCollection(owner: string, c: EventCollection): Promise<SaveResult> {
  const mine = 'EXISTS (SELECT 1 FROM scopeflow.event_collections WHERE id=? AND owner_uid=?)';
  const subIds = new Set(c.subEvents.map(s => s.id));
  const subs = c.subEvents.map((s, i) => ({...s, guestCount: whole(s.guestCount), sortOrder: i}));
  // An older page that does not know about the link must not undo it: a vendor sent without one keeps what it had.
  const linked = new Map((await db().prepare('SELECT id,project_id FROM scopeflow.event_vendors WHERE collection_id=? AND owner_uid=? AND project_id IS NOT NULL').bind(c.id, owner).all<{id: string; project_id: string}>()).results.map(r => [r.id, r.project_id]));
  const vendors = c.vendors.map(v => ({...v, projectId: v.projectId === undefined ? linked.get(v.id) ?? null : v.projectId, agreedFee: eventAmount(v.agreedFee, c.currency), advancePaid: eventAmount(v.advancePaid, c.currency), subEventId: v.subEventId && subIds.has(v.subEventId) ? v.subEventId : null}));
  let result;
  try {
    result = await db().batch<{id: string}>([
      db().prepare(`INSERT INTO scopeflow.event_collections (id,owner_uid,kind,title,jurisdiction,currency,start_date,end_date,city,primary_contact_name,primary_contact_phone,notes,updated_at)
        SELECT ?,?,?,?,?,?,?,?,?,?,?,?,now() WHERE ${mine} OR (SELECT COUNT(*) FROM scopeflow.event_collections WHERE owner_uid=?) < ${MAX_COLLECTIONS}
        ON CONFLICT (id) DO UPDATE SET kind=excluded.kind,title=excluded.title,jurisdiction=excluded.jurisdiction,currency=excluded.currency,start_date=excluded.start_date,end_date=excluded.end_date,city=excluded.city,
          primary_contact_name=excluded.primary_contact_name,primary_contact_phone=excluded.primary_contact_phone,notes=excluded.notes,updated_at=now()
        WHERE event_collections.owner_uid=excluded.owner_uid RETURNING id`)
        .bind(c.id, owner, c.kind, c.title, c.jurisdiction, c.currency, c.startDate, c.endDate, c.city, c.primaryContactName, c.primaryContactPhone, c.notes, c.id, owner, owner),
      db().prepare('DELETE FROM scopeflow.event_vendors WHERE collection_id=? AND owner_uid=?').bind(c.id, owner),
      db().prepare('DELETE FROM scopeflow.sub_events WHERE collection_id=? AND owner_uid=?').bind(c.id, owner),
      db().prepare(`INSERT INTO scopeflow.sub_events (id,collection_id,owner_uid,sort_order,title,event_date,time_slot,venue_name,venue_address,guest_count,coordinator_name,coordinator_phone,status,notes)
        SELECT r.id,?,?,r."sortOrder",r.title,r."eventDate",r."timeSlot",r."venueName",r."venueAddress",r."guestCount",r."coordinatorName",r."coordinatorPhone",r.status,r.notes
        FROM jsonb_to_recordset(?::jsonb) AS r(id text,"sortOrder" int,title text,"eventDate" text,"timeSlot" text,"venueName" text,"venueAddress" text,"guestCount" int,"coordinatorName" text,"coordinatorPhone" text,status text,notes text) WHERE ${mine}`)
        .bind(c.id, owner, JSON.stringify(subs), c.id, owner),
      db().prepare(`INSERT INTO scopeflow.event_vendors (id,collection_id,owner_uid,sub_event_id,category,vendor_name,contact_person,contact_phone,contact_email,whatsapp_number,agreed_fee,advance_paid,payment_due_date,utr_reference,agreement_status,clause_summary,deliverables,project_id)
        SELECT r.id,?,?,r."subEventId",r.category,r."vendorName",r."contactPerson",r."contactPhone",r."contactEmail",r."whatsappNumber",r."agreedFee",r."advancePaid",r."paymentDueDate",r."utrReference",r."agreementStatus",r."clauseSummary",r.deliverables,(SELECT p.id FROM scopeflow.projects p WHERE p.id=r."projectId" AND p.owner=?)
        FROM jsonb_to_recordset(?::jsonb) AS r(id text,"subEventId" text,category text,"vendorName" text,"contactPerson" text,"contactPhone" text,"contactEmail" text,"whatsappNumber" text,"agreedFee" numeric,"advancePaid" numeric,"paymentDueDate" text,"utrReference" text,"agreementStatus" text,"clauseSummary" text,deliverables text,"projectId" text) WHERE ${mine}`)
        .bind(c.id, owner, owner, JSON.stringify(vendors), c.id, owner),
    ], {lock: lockKey('owner', owner)});
  } catch (e) {
    // A sub-event or vendor id already used in someone else's collection: nothing was written.
    if (String(e).includes('UNIQUE constraint violation')) return 'not_found';
    throw e;
  }
  if (result[0].results.length) return 'saved';
  const taken = await db().prepare('SELECT 1 AS ok FROM scopeflow.event_collections WHERE id=?').bind(c.id).first();
  return taken ? 'not_found' : 'limit';
}

export async function deleteCollection(owner: string, id: string): Promise<boolean> {
  return (await db().prepare('DELETE FROM scopeflow.event_collections WHERE id=? AND owner_uid=?').bind(id, owner).run()).meta.changes > 0;
}

export async function listAdvisorMessages(owner: string, limit = 40) {
  const rows = await db().prepare('SELECT id,role,content,persona,model FROM scopeflow.advisor_messages WHERE owner_uid=? ORDER BY id DESC LIMIT ?').bind(owner, limit).all<{id: number; role: string; content: string; persona: string; model: string | null}>();
  return rows.results.reverse();
}
export async function appendAdvisorTurn(owner: string, question: string, answer: string, o: {persona: string; model: string; collectionId: string | null}) {
  await db().prepare("INSERT INTO scopeflow.advisor_messages (owner_uid,collection_id,persona,role,content,model) VALUES (?,?,?,'user',?,?),(?,?,?,'assistant',?,?)")
    .bind(owner, o.collectionId, o.persona, question, o.model, owner, o.collectionId, o.persona, answer, o.model).run();
}
export async function clearAdvisorMessages(owner: string) {
  await db().prepare('DELETE FROM scopeflow.advisor_messages WHERE owner_uid=?').bind(owner).run();
}
/** Account deletion: the profile row goes, and events, vendors and advisor history cascade with it. */
export async function forgetOwner(owner: string) {
  await db().batch([
    db().prepare('DELETE FROM scopeflow.users WHERE uid=?').bind(owner),
    db().prepare('DELETE FROM scopeflow.web_sessions WHERE owner=?').bind(owner),
  ]);
}
