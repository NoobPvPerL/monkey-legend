// 039 v28 opt-in, real G3 draft and private dice decision in flight. Reopen the actual isolated PostgreSQL image.
// Fixed entropy only makes the ordinary authenticated RPC picks repeatable; no planted state.
import {createHash,randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {expect,it} from 'vitest';
import {database} from '../p2/database';
const V='web-v0.1.28',N='web-v0.1.25',G3=['god-001','god-002','god-012','god-015'];
const dir='database/migrations/';
const sha=(value:Buffer)=>createHash('sha256').update(value).digest('hex');
async function query(db:PGlite,sql:string,...args:unknown[]){
 return (await db.query<{v:any}>(sql,args)).rows[0].v;
}
async function rpc(db:PGlite,body:object,name:'ml_room'|'ml_watch'='ml_room'){
 await db.exec('set role anon');
 try{return await query(db,'select public.'+name+'($1::jsonb) v',JSON.stringify(body));}
 finally{await db.exec('reset role');}
}
async function success(db:PGlite,body:object,name:'ml_room'|'ml_watch'='ml_room'){
 const reply=await rpc(db,body,name);
 expect(reply.ok,reply.error).toBe(true);
 return reply.snapshot;
}
async function room(db:PGlite,tag:string,gods=true){
 const p=Array.from({length:5},(_,i)=>({name:'Compat'+tag+i,token:randomBytes(32).toString('hex'),epoch:1}));
 const {roomId,code}=await success(db,{...p[0],op:'create',requestId:'create'});
 const body=(i:number,op:string,extra={})=>({...p[i],op,roomId,...extra});
 const view=(d:PGlite,i:number)=>success(d,body(i,'view'),i===4?'ml_watch':'ml_room');
 for(let i=1;i<4;i++)await success(db,body(i,'join',{code,requestId:'join'}));
 await success(db,body(4,'join',{code,requestId:'watch'}),'ml_watch');
 const cfg=body(0,'configure-gods',{enabled:true,roomRevision:(await view(db,0)).roomRevision,requestId:'g1-enable'});
 if(gods)expect((await success(db,cfg)).godsEnabled).toBe(true);
 for(let i=0;i<4;i++)await success(db,body(i,'ready',{ready:true,roomRevision:(await view(db,i)).roomRevision,requestId:'ready'}));
 const start=await success(db,body(0,'start',{roomRevision:(await view(db,0)).roomRevision,requestId:'start'}));
 expect(start).toMatchObject({status:'drafting',godsEnabled:gods,draft:{catalogVersion:gods?V:N}});
 async function pick(d:PGlite,i:number){
  const a=(await view(d,0)).draft.offer.actor,v=await view(d,a),o=v.draft.offer;
  expect(v.draft.catalogVersion).toBe(gods?V:N);
  for(let j=0;j<5;j++)if(j!==a)expect((await view(d,j)).draft.offer).not.toHaveProperty('candidates');
  const character=i<4?o.candidates[0]:'none';
  if(i<4)expect(gods?G3.includes(character):character.startsWith('character-')).toBe(true);
  expect(o.candidates).toContain(character);
  const cmd=body(a,'draft-pick',{matchId:start.matchId,revision:v.draft.revision,offer:o.id,character,requestId:'pick-'+i});
  await success(d,cmd);return cmd;
 }
 async function reconnect(d:PGlite,i:number){
  const before=await view(d,i);
  const {epoch,...who}=p[i];
  const after=await success(d,{...who,roomId,op:'resume'},i===4?'ml_watch':'ml_room');
  expect(after.memberId).toBe(before.memberId);
  expect(after.matchId).toBe(before.matchId);
  expect(after.epoch).toBe(epoch+1);
  p[i].epoch=after.epoch;
 }
 return {roomId,matchId:start.matchId,body,view,pick,cfg,reconnect};
}
type Room=Awaited<ReturnType<typeof room>>;
async function choice(db:PGlite,r:Room,id:string,kind:'god-birth'|'g3-jerry',cell?:string){
 const {game:{choice:{actor}}}=await r.view(db,0), {game}=await r.view(db,actor), c=game.choice;
 expect(game.version).toBe(V);expect(c.kind).toBe(kind);
 if(kind==='god-birth')expect(c.cells.length).toBeGreaterThan(0);
 else expect(typeof c.data.reason).toBe('string');
 if(cell)expect(c.cells).toContain(cell);
 for(let i=0;i<5;i++)if(i!==actor){
  const other=await r.view(db,i);
  expect(other.game.choice).toEqual({kind:c.kind,id:c.id,actor,deadline:c.deadline});
 }
 return r.body(actor,'game',{matchId:r.matchId,revision:game.revision,requestId:id,intent:{type:'choose',choice:c.id,...(kind==='god-birth'?{cell:cell??c.cells[0]}:{})}});
}
async function fingerprint(db:PGlite){
 return sha(Buffer.from(await query(db,`select jsonb_build_object(
  'rooms',(select jsonb_agg(r order by id) from ml_private.rooms r),
  'memberships',(select jsonb_agg(r order by id) from ml_private.spectators r),
  'intakes',(select jsonb_agg(x order by token_hash,request_id) from ml_private.intakes x),
  'receipts',(select jsonb_agg(x order by room_id,member_id,request_id) from ml_private.receipts x where request_id not in ('no-g4','no-g4-ordinary','wrong-actor')),
  'settings',(select jsonb_agg(x order by room_id) from ml_private.p4g1_rooms x),
  'rule',(select value from ml_private.catalog where key='ruleset:web-v0.1.28')
 )::text v`)));
}
async function saved(){
 expect(sha(await readFile(dir+'039_p4_g3.sql'))).toBe('311b36458e11a5339d8737f63ebf9bbb34d5f652f71949aeb1522d6c5bb6ab8f');
 const db=await database(undefined,39);
 try{
  expect(await query(db,'select public.ml_health() v')).toMatchObject({ok:true,ruleVersion:V,engineRevision:39,godDefinitions:12});
  await db.exec("create or replace function ml_private.now_ms() returns bigint language sql as 'select 1000::bigint'");
  await db.exec("create or replace function ml_p4g3.entropy(n bigint) returns bigint language sql volatile set search_path=pg_catalog as 'select n-1'");
  const drafting=await room(db,'Draft'),playing=await room(db,'Playing'),ordinary=await room(db,'Ordinary',false);
  let lastPick:object=drafting.cfg;
  for(let i=0;i<3;i++)lastPick=await drafting.pick(db,i);
  for(let i=0;i<8;i++)await playing.pick(db,i);
  for(const [i,cell] of ['r1c4','r1c5','r2c5','r2c6'].entries())await success(db,await choice(db,playing,'birth-'+i,'god-birth',cell));
  const initial=(await playing.view(db,0)).game, octopus=initial.active as number;
  expect(initial.players[octopus].character).toBe('god-015');
  await success(db,playing.body(octopus,'game',{matchId:playing.matchId,revision:initial.revision,requestId:'octopus-end',intent:{type:'end'}}));
  for(let i=0;i<4;i++){
   const waiting=(await playing.view(db,0)).game;
   if(!waiting.choice)break;
   const a=waiting.choice.actor as number, g=(await playing.view(db,a)).game;
   expect(g.choice.kind).toBe('discard');
   const cards=g.players[a].hand.slice(0,g.choice.count);
   await success(db,playing.body(a,'game',{matchId:playing.matchId,revision:g.revision,requestId:'end-discard-'+i,intent:{type:'choose',choice:g.choice.id,cards}}));
  }
  const ancestor=(await playing.view(db,0)).game.active as number, {game}=await playing.view(db,ancestor);
  const jerry=game.players.findIndex((p:{character:string})=>p.character==='god-002');
  const target=game.players.findIndex((p:{character:string})=>p.character==='god-001');
  expect(game.players[ancestor].character).toBe('god-012');
  expect(game.actions.stage4.g3Cards.ballTargets).toContain(target);
  const g3Action=playing.body(ancestor,'game',{matchId:playing.matchId,revision:game.revision,requestId:'ancestor-ball',intent:{type:'play',as:'g3-ball',card:game.players[ancestor].hand[0],targets:[target]}});
  await success(db,g3Action);
  const pending=await choice(db,playing,'jerry-0','g3-jerry');
  expect((await playing.view(db,0)).game.choice.actor).toBe(jerry);
  const stored=await query(db,'select game v from ml_private.rooms where id=$1',playing.roomId);
  expect(stored.players.map((p:{character:string})=>p.character).sort()).toEqual(G3);
  expect(stored.random.secure).toBe(true);
  const before=await fingerprint(db);
  return {before,image:await db.dumpDataDir('none'),drafting,playing,ordinary,lastPick,g3Action,pending,jerry};
 }finally{await db.close();}
}
async function exercise(migration?:Buffer){
 const {before,image,drafting,playing,ordinary,lastPick,g3Action,pending,jerry}=await saved();
 const db=new PGlite({loadDataDir:image});
 try{
  await db.waitReady;expect(await fingerprint(db)).toBe(before);
  if(migration){
   await db.transaction(async tx=>{await tx.exec(migration.toString('utf8'));});
   expect(await query(db,'select public.ml_health() v')).toMatchObject({ok:true,ruleVersion:'web-v0.1.29',engineRevision:40,godDefinitions:16});
  }
  expect(await fingerprint(db)).toBe(before);
  // A lobby-only configuration remains phase-bound; its persisted receipt is checked by the fingerprint.
  expect(await rpc(db,drafting.cfg)).toMatchObject({ok:false,error:'仅房主可在大厅配置神牌'});
  for(const cmd of [lastPick,g3Action]){
   expect(await rpc(db,cmd)).toMatchObject({ok:true,duplicate:true});
  }
  expect(await rpc(db,{...lastPick,character:'god-004'})).toMatchObject({ok:false,error:'同一请求编号不能更换内容'});
  expect(await choice(db,playing,'jerry-0','g3-jerry')).toEqual(pending);
  const witness=await drafting.view(db,0), a=witness.draft.offer.actor, actor=await drafting.view(db,a);
  expect(actor.draft.catalogVersion).toBe(V);
  expect(actor.draft.offer.candidates.includes('god-004')).toBe(false);
  expect(await rpc(db,drafting.body(a,'draft-pick',{matchId:drafting.matchId,revision:actor.draft.revision,offer:actor.draft.offer.id,character:'god-004',requestId:'no-g4'}))).toMatchObject({ok:false});
  const plain=await ordinary.view(db,0),p=await ordinary.view(db,plain.draft.offer.actor);
  expect(p.draft.catalogVersion).toBe(N);
  expect(p.draft.offer.candidates.every((x:string)=>x.startsWith('character-'))).toBe(true);
  expect(await rpc(db,ordinary.body(p.draft.offer.actor,'draft-pick',{matchId:ordinary.matchId,revision:p.draft.revision,offer:p.draft.offer.id,character:'god-004',requestId:'no-g4-ordinary'}))).toMatchObject({ok:false});
  expect(await rpc(db,{...pending,...playing.body((jerry+1)%4,'game'),requestId:'wrong-actor'})).toMatchObject({ok:false});
  expect(await fingerprint(db)).toBe(before);
  expect(await query(db,"select bool_and(outcome->>'ok'='false') and count(*)=3 v from ml_private.receipts where request_id in ('no-g4','no-g4-ordinary','wrong-actor')")).toBe(true);
  await playing.reconnect(db,jerry);
  await playing.reconnect(db,4);
  expect(await choice(db,playing,'jerry-0','g3-jerry')).toEqual({...pending,epoch:pending.epoch+1});
  for(let i=3;i<8;i++)await drafting.pick(db,i);
  for(let i=0;i<5&&(await playing.view(db,0)).game.choice?.kind==='g3-jerry';i++){
   await success(db,await choice(db,playing,'jerry-'+i,'g3-jerry'));
  }
  const after=await query(db,'select game v from ml_private.rooms where id=$1',playing.roomId);
  expect(after.choice?.kind==='g3-jerry').toBe(false);
  expect(after.version).toBe(V);expect(after.players.map((p:{character:string})=>p.character).sort()).toEqual(G3);
  expect(after.players.every((p:{godBirth:string})=>p.godBirth)).toBe(true);
  expect((await drafting.view(db,0)).game.version).toBe(V);
 }finally{await db.close();}
}
it('039: G3 pending draft and actor-only Jerry dice decision survive isolated restart',async()=>exercise(),120000);
const pin=process.env.P4_V28_RESTART_040_SHA256;
it.skipIf(!pin)('040 preserves opted-in v28 rooms, draft, in-flight Jerry decision and receipts without G4 role injection',async()=>{
 const migration=await readFile(dir+'040_p4_g4.sql');
 expect(sha(migration)).toBe(pin);
 await exercise(migration);
},120000);
