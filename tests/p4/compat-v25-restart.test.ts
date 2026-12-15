// Isolated 036 baseline, NOT a G1 acceptance result. The second test is opt-in:
// supply P4_V25_RESTART_037_SHA256 only for a reviewed, real 037 migration.
// Neither database images, test tokens nor private snapshots are written to disk.
import {createHash, randomBytes} from 'node:crypto';
import {readFile, readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {expect, it} from 'vitest';
import {validateState} from '../../packages/game-core/src/index';
import {validateDraft} from '../../packages/game-core/src/draft';
import {runtimeForVersion} from '../../packages/game-data/src/index';
import {database} from '../p2/database';

const version = 'web-v0.1.25';
const candidates = [...Array.from({length:8}, (_,i) => 'course-00'+(i+1)), 'none'];
const hash = (s: string|Buffer) => createHash('sha256').update(s).digest('hex');
const sqlDir = 'database/migrations/';
const mustBe036 = '14f4fafa9f91a360c613fc7842d20e07286b8dae6a291cf4825c0ee48048aed6';

async function scalar(db:PGlite, sql:string, ...params:unknown[]) {
 return (await db.query<{v:any}>(sql,params)).rows[0].v;
}
async function request(db:PGlite, body:object) {
 await db.exec('set role anon');
 try { return await scalar(db,'select public.ml_room($1::jsonb) v',JSON.stringify(body)); }
 finally { await db.exec('reset role'); }
}
async function ok(db:PGlite, body:object) {
 const reply = await request(db,body);
 expect(reply.ok, reply.error).toBe(true);
 return reply.snapshot;
}

type Room = Awaited<ReturnType<typeof lobby>>;
async function lobby(db:PGlite, mode:'ffa'|'team') {
 const people = Array.from({length:4}, (_,seat) => ({
  token:randomBytes(32).toString('hex'), name:'Restart'+mode+seat, epoch:1
 }));
 const {roomId,code} = await ok(db,{...people[0],op:'create',requestId:'create'});
 const body = (seat:number,op:string,fields={}) => ({...people[seat],roomId,op,...fields});
 const view = (d:PGlite,seat:number) => ok(d,body(seat,'view'));
 for(let i=1;i<4;i++) await ok(db,body(i,'join',{code,requestId:'join'}));
 const revision = async () => (await view(db,0)).roomRevision;
 if(mode==='team') await ok(db,body(0,'mode',{mode,requestId:'team',roomRevision:await revision()}));
 for(let i=0;i<4;i++) await ok(db,body(i,'ready',{ready:true,requestId:'ready',roomRevision:await revision()}));
 const {draft,matchId} = await ok(db,body(0,'start',{requestId:'start',roomRevision:await revision()}));
 expect(draft.catalogVersion).toBe(version);
 return {roomId,matchId,body,view};
}
async function pick(db:PGlite,r:Room,i:number) {
 const actor = (await r.view(db,0)).draft.offer.actor;
 const {draft} = await r.view(db,actor);
 expect(draft.catalogVersion).toBe(version);
 const {offer,revision} = draft;
 if(i<4) {
  expect(offer.candidates).toHaveLength(3);
  for(const id of offer.candidates) expect(runtimeForVersion(version).characterIds).toContain(id);
 } else expect(offer.candidates).toEqual(candidates);
 const character = i<4 ? offer.candidates[0] : candidates[i-4];
 const cmd = r.body(actor,'draft-pick',{matchId:r.matchId,revision,offer:offer.id,character,requestId:'pick-'+i});
 await ok(db,cmd);
 return cmd;
}

// Ordered JSONB includes server-side RNG, expiry times, card order and accepted
// request bodies, not just the projections or the membership of the deck.
async function fingerprint(db:PGlite) {
 const text = await scalar(db,`select jsonb_build_object(
  'rooms',(select jsonb_agg(r order by id) from ml_private.rooms r),
  'receipts',(select jsonb_agg(r order by room_id,member_id,request_id) from ml_private.receipts r),
  'intakes',(select jsonb_agg(i order by token_hash,request_id) from ml_private.intakes i),
  'rules',(select value from ml_private.catalog where key='ruleset:web-v0.1.25')
 )::text v`);
 return hash(text);
}
async function assertPrivate(db:PGlite) {
 for(const role of ['anon','authenticated']) {
  expect(await scalar(db,`select count(distinct n.oid)=2 and bool_and(
    not has_schema_privilege($1::name,n.oid,'usage')
    and not has_schema_privilege($1::name,n.oid,'create')
    and not has_function_privilege($1::name,p.oid,'execute')) v
   from pg_namespace n join pg_proc p on p.pronamespace=n.oid
   where n.nspname in ('ml_private','ml_p4g0')`,role)).toBe(true);
 }
}
async function checkGame(db:PGlite,r:Room) {
 const state = await scalar(db,'select game v from ml_private.rooms where id=$1',r.roomId);
 expect(state.version).toBe(version);
 expect(new Set(runtimeForVersion(version).allCards).size).toBe(191);
 validateState(state); // Includes exact physical ledger, split equipment and pending birth.
 for(let i=0;i<4;i++){
  const v = await r.view(db,i);
  expect(v.matchId).toBe(r.matchId);
  expect(v.game.version).toBe(version);
  for(const key of ['deck','random','queue','cardStack']) expect(v.game).not.toHaveProperty(key);
  for(let j=0;j<4;j++) {
   if(i===j) expect(v.game.players[j].hand).toEqual(state.players[j].hand);
   else expect(v.game.players[j]).not.toHaveProperty('hand');
  }
 }
}
async function checkDraft(db:PGlite,r:Room) {
 const draft = await scalar(db,'select draft v from ml_private.rooms where id=$1',r.roomId);
 validateDraft(draft);
 expect(draft).toMatchObject({status:'courses',catalogVersion:version,courses:{cursor:1}});
 for(let i=0;i<4;i++){
  const v = await r.view(db,i);
  expect(v.matchId).toBe(r.matchId);
  expect(v.draft.catalogVersion).toBe(version);
  if(i===draft.offer.actor) expect(v.draft.offer).toEqual(draft.offer);
  else expect(v.draft.offer).not.toHaveProperty('candidates');
 }
}

async function save036() {
 expect(hash(await readFile(sqlDir+'036_p4_g0.sql'))).toBe(mustBe036);
 const db = await database(undefined,36);
 try {
  expect(await scalar(db,'select public.ml_health() v')).toMatchObject({ok:true,ruleVersion:version,engineRevision:36});
  await db.exec("create or replace function ml_private.now_ms() returns bigint language sql as 'select 1000::bigint'");
  await assertPrivate(db);
  const playing = await lobby(db,'ffa'), drafting = await lobby(db,'team');
  for(let i=0;i<7;i++) await pick(db,playing,i);
  const lastGamePick = await pick(db,playing,7);
  for(let i=0;i<4;i++) await pick(db,drafting,i);
  const lastDraftPick = await pick(db,drafting,4);
  await checkGame(db,playing); await checkDraft(db,drafting);
  const before = await fingerprint(db);
  const image = await db.dumpDataDir('none');
  return {playing,drafting,lastGamePick,lastDraftPick,before,image};
 } finally { await db.close(); }
}
async function restored(migration?:string) {
 const {image,playing,drafting,lastGamePick,lastDraftPick,before} = await save036();
 const db = new PGlite({loadDataDir:image});
 try {
  await db.waitReady;
  expect(await fingerprint(db)).toBe(before);
  if(migration) {
   await db.transaction(async tx=>{await tx.exec(migration);});
   expect(await scalar(db,'select public.ml_health() v')).toMatchObject({
    ok:true,engineRevision:37,ruleVersion:'web-v0.1.26'
   });
  }
  expect(await fingerprint(db)).toBe(before);
  await assertPrivate(db);
  await checkDraft(db,drafting); await checkGame(db,playing);
  for(const cmd of [lastGamePick,lastDraftPick]) {
   expect(await request(db,cmd)).toMatchObject({ok:true,duplicate:true});
   const changed = await request(db,{...cmd,character:'none'});
   expect(changed).toMatchObject({ok:false,error:'同一请求编号不能更换内容'});
   expect(await fingerprint(db)).toBe(before);
  }
  // The saved course prompt must remain usable, not merely readable.
  for(let i=5;i<8;i++) await pick(db,drafting,i);
  await checkGame(db,drafting); await checkGame(db,playing);
  expect(await fingerprint(db)).not.toBe(before);
 } finally { await db.close(); }
}

it('036 only: restart v25 course draft + match, replay saved receipts and finish old draft',async()=>{
 await restored();
},120000);

const candidateHash = process.env.P4_V25_RESTART_037_SHA256;
if(candidateHash!==undefined) it('explicit 037: preserve restored v25 draft, match, receipts and privacy',async()=>{
 expect(candidateHash).toMatch(/^[a-f0-9]{64}$/);
 const matches = (await readdir(sqlDir,{withFileTypes:true})).filter(f=>f.isFile()&&/^037_[\w-]+\.sql$/.test(f.name));
 expect(matches).toHaveLength(1);
 const file = await readFile(sqlDir+matches[0].name);
 expect(hash(file)).toBe(candidateHash);
 await restored(file.toString('utf8'));
},180000);
