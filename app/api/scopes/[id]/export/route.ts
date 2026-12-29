import {db,json,ownerAuth,allowRead,parseRow,failure} from '@/lib/server';
import {anchorOf} from '@/lib/ledger-server';
import {decisionFacts} from '@/lib/decision-seal';
import {sideFileSection} from '@/lib/side-record-server';
type Ctx={params:Promise<{id:string}>};
export async function GET(request:Request,ctx:Ctx){try{
 const auth=await ownerAuth(request);if(!auth)return json({error:'Sign in or provide a valid API token.'},401);const user=auth.user;
 if(!await allowRead('owner:'+user,60))return json({error:'Too many requests. Try again in a minute.'},429);
 const {id}=await ctx.params;
 // Read authorization and all project records in one database snapshot.
 const [projects,versions,entries]=await db().batch<Record<string,unknown>>([
  db().prepare('SELECT id FROM projects WHERE id=? AND owner=? AND owner_deleted IS NULL').bind(id,user),
  db().prepare('SELECT v.* FROM versions v JOIN projects p ON p.id=v.project_id WHERE p.id=? AND p.owner=? AND p.owner_deleted IS NULL ORDER BY v.version DESC').bind(id,user),
  db().prepare('SELECT e.* FROM ledger_entries e JOIN projects p ON p.id=e.project_id WHERE p.id=? AND p.owner=? AND p.owner_deleted IS NULL ORDER BY e.seq').bind(id,user),
 ]);
 if(!projects.results.length)return json({error:'Project not found.'},404);
 // LED-06: the seals used to be left out, so an export could not be checked. `anchor` is what the seal covers.
 const sealed=await Promise.all(versions.results.map(async row=>({...parseRow(row,{withToken:auth.via==='session'}),...(row.status!=='pending'&&row.decided?{anchor:await anchorOf(row as never),signature:row.signature??null,decision_facts:decisionFacts(row as never)}:{})})));
 return json({exported_at:new Date().toISOString(),format_version:1,project_id:id,versions:sealed,ledger_entries:entries.results.map(e=>({...e,payload:JSON.parse(e.payload as string)})),side:await sideFileSection(id,{forClient:false})});
}catch(e){return failure(e);}}
