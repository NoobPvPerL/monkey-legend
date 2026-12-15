// 038 v27 opt-in, real G2 draft and private Echo in flight. Reopen the actual isolated PostgreSQL image.
// Fixed entropy only makes the ordinary authenticated RPC picks repeatable; no planted state.
import {createHash,randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {expect,it} from 'vitest';
import {database} from '../p2/database';
const V='web-v0.1.27',N='web-v0.1.25',G2=['god-005','god-007','god-013','god-014'];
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
  if(i<4)expect(gods?G2.includes(character):character.startsWith('character-')).toBe(true);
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
async function choice(db:PGlite,r:Room,id:string,kind:'god-birth'|'g2-echo'){
 const {game:{choice:{actor}}}=await r.view(db,0), {game}=await r.view(db,actor), c=game.choice;
 expect(game.version).toBe(V);expect(c.kind).toBe(kind);
 if(kind==='god-birth')expect(c.cells.length).toBeGreaterThan(0);
 else expect(c.data.identity.startsWith('skill:')).toBe(true);
 for(let i=0;i<5;i++)if(i!==actor){
  const other=await r.view(db,i);
  expect(other.game.choice).toEqual({kind:c.kind,id:c.id,actor,deadline:c.deadline});
 }
 return r.body(actor,'game',{matchId:r.matchId,revision:game.revision,requestId:id,intent:{type:'choose',choice:c.id,...(kind==='god-birth'?{cell:c.cells[0]}:{accept:false})}});
}
async function fingerprint(db:PGlite){
 return sha(Buffer.from(await query(db,`select jsonb_build_object(
  'rooms',(select jsonb_agg(r order by id) from ml_private.rooms r),
  'memberships',(select jsonb_agg(r order by id) from ml_private.spectators r),
  'intakes',(select jsonb_agg(x order by token_hash,request_id) from ml_private.intakes x),
  'receipts',(select jsonb_agg(x order by room_id,member_id,request_id) from ml_private.receipts x where request_id not in ('no-g3','no-g3-ordinary','wrong-actor')),
  'settings',(select jsonb_agg(x order by room_id) from ml_private.p4g1_rooms x),
  'rule',(select value from ml_private.catalog where key='ruleset:web-v0.1.27')
 )::text v`)));
}
async function saved(){
 expect(sha(await readFile(dir+'038_p4_g2.sql'))).toBe('862517f27e0183c419e5df784681a4fc741d64ee193849dd63fabb53592beee8');
 const db=await database(undefined,38);
 try{
  expect(await query(db,'select public.ml_health() v')).toMatchObject({ok:true,ruleVersion:V,engineRevision:38,godDefinitions:8});
  await db.exec("create or replace function ml_private.now_ms() returns bigint language sql as 'select 1000::bigint'");
  await db.exec("create or replace function ml_p4g2.entropy(n bigint) returns bigint language sql volatile set search_path=pg_catalog as 'select n-1'");
  const drafting=await room(db,'Draft'),playing=await room(db,'Playing'),ordinary=await room(db,'Ordinary',false);
  let lastPick:object=drafting.cfg;
  for(let i=0;i<3;i++)lastPick=await drafting.pick(db,i);
  for(let i=0;i<8;i++)await playing.pick(db,i);
  for(let i=0;i<4;i++)await success(db,await choice(db,playing,'birth-'+i,'god-birth'));
  const board=(await playing.view(db,0)).game, xi=board.active as number;
  const dada=board.players.findIndex((p:{character:string})=>p.character==='god-007');
  expect(board.players[xi].character).toBe('god-014');
  const g2Action=playing.body(xi,'game',{matchId:playing.matchId,revision:board.revision,requestId:'xi-contest',intent:{type:'skill',kind:'g2-xi-contest',targets:[dada]}});
  await success(db,g2Action);
  const pending=await choice(db,playing,'echo-0','g2-echo');
  expect((await playing.view(db,0)).game.choice.actor).toBe(dada);
  const game=await query(db,'select game v from ml_private.rooms where id=$1',playing.roomId);
  expect(game.players.map((p:{character:string})=>p.character).sort()).toEqual(G2);
  expect(game.random.secure).toBe(true);
  const before=await fingerprint(db);
  return {before,image:await db.dumpDataDir('none'),drafting,playing,ordinary,lastPick,g2Action,pending,dada};
 }finally{await db.close();}
}
async function exercise(migration?:Buffer){
 const {before,image,drafting,playing,ordinary,lastPick,g2Action,pending,dada}=await saved();
 const db=new PGlite({loadDataDir:image});
 try{
  await db.waitReady;expect(await fingerprint(db)).toBe(before);
  if(migration){
   await db.transaction(async tx=>{await tx.exec(migration.toString('utf8'));});
   expect(await query(db,'select public.ml_health() v')).toMatchObject({ok:true,ruleVersion:'web-v0.1.28',engineRevision:39,godDefinitions:12});
  }
  expect(await fingerprint(db)).toBe(before);
  // A lobby-only configuration remains phase-bound; its persisted receipt is checked by the fingerprint.
  expect(await rpc(db,drafting.cfg)).toMatchObject({ok:false,error:'仅房主可在大厅配置神牌'});
  for(const cmd of [lastPick,g2Action]){
   expect(await rpc(db,cmd)).toMatchObject({ok:true,duplicate:true});
  }
  expect(await rpc(db,{...lastPick,character:'god-012'})).toMatchObject({ok:false,error:'同一请求编号不能更换内容'});
  expect(await choice(db,playing,'echo-0','g2-echo')).toEqual(pending);
  const witness=await drafting.view(db,0), a=witness.draft.offer.actor, actor=await drafting.view(db,a);
  expect(actor.draft.catalogVersion).toBe(V);
  expect(actor.draft.offer.candidates.includes('god-012')).toBe(false);
  expect(await rpc(db,drafting.body(a,'draft-pick',{matchId:drafting.matchId,revision:actor.draft.revision,offer:actor.draft.offer.id,character:'god-012',requestId:'no-g3'}))).toMatchObject({ok:false});
  const plain=await ordinary.view(db,0),p=await ordinary.view(db,plain.draft.offer.actor);
  expect(p.draft.catalogVersion).toBe(N);
  expect(p.draft.offer.candidates.every((x:string)=>x.startsWith('character-'))).toBe(true);
  expect(await rpc(db,ordinary.body(p.draft.offer.actor,'draft-pick',{matchId:ordinary.matchId,revision:p.draft.revision,offer:p.draft.offer.id,character:'god-012',requestId:'no-g3-ordinary'}))).toMatchObject({ok:false});
  expect(await rpc(db,{...pending,...playing.body((dada+1)%4,'game'),requestId:'wrong-actor'})).toMatchObject({ok:false});
  expect(await fingerprint(db)).toBe(before);
  expect(await query(db,"select bool_and(outcome->>'ok'='false') and count(*)=3 v from ml_private.receipts where request_id in ('no-g3','no-g3-ordinary','wrong-actor')")).toBe(true);
  await playing.reconnect(db,dada);
  await playing.reconnect(db,4);
  expect(await choice(db,playing,'echo-0','g2-echo')).toEqual({...pending,epoch:pending.epoch+1});
  for(let i=3;i<8;i++)await drafting.pick(db,i);
  for(let i=0;i<5&&(await playing.view(db,0)).game.choice?.kind==='g2-echo';i++){
   await success(db,await choice(db,playing,'echo-'+i,'g2-echo'));
  }
  const after=await query(db,'select game v from ml_private.rooms where id=$1',playing.roomId);
  expect(after.choice?.kind==='g2-echo').toBe(false);
  expect(after.version).toBe(V);expect(after.players.map((p:{character:string})=>p.character).sort()).toEqual(G2);
  expect(after.players.every((p:{godBirth:string})=>p.godBirth)).toBe(true);
  expect((await drafting.view(db,0)).game.version).toBe(V);
 }finally{await db.close();}
}
it('038: G2 pending draft and actor-only Xi contest / Dada Echo survive isolated restart',async()=>exercise(),120000);
const pin=process.env.P4_V27_RESTART_039_SHA256;
it.skipIf(!pin)('039 preserves opted-in v27 rooms, draft, in-flight Echo and receipts without G3 role injection',async()=>{
 const migration=await readFile(dir+'039_p4_g3.sql');
 expect(sha(migration)).toBe(pin);
 await exercise(migration);
},120000);
