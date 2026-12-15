// Owner-only migrations in a disposable WASM PostgreSQL. Rehearse a real 031+v31
// upgrade with a persisted, disconnected game and a saved draft; no live services.
import {deepStrictEqual} from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {expect,it} from 'vitest';
import {database} from '../p2/database';
import {createGame,dispatch,validateState} from '../../packages/game-core/src/index';
import type {GameState,Command} from '../../packages/game-core/src/types';
import {databaseReady} from '../../packages/online/src/version';

const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
const read=(name:string)=>readFile('database/'+name+'.sql','utf8');
const run=async(db:PGlite,path:string)=>db.exec(await read(path));
const apply='performance/v40/041_p4_performance',verify='performance/v40/verify',rollback='performance/v40/rollback';
async function q(db:PGlite,sql:string,...args:unknown[]){
 return (await db.query<{v:any}>(sql,args)).rows[0].v;
}
const health=(db:PGlite)=>q(db,'select public.ml_health() v');
async function records(db:PGlite){
 return hash(await q(db,`select jsonb_build_object(
  'rooms',(select jsonb_agg(t order by id) from ml_private.rooms t),
  'watch',(select jsonb_agg(t order by id) from ml_private.spectators t),
  'intake',(select jsonb_agg(t order by token_hash,request_id) from ml_private.intakes t),
  'receipt',(select jsonb_agg(t order by room_id,member_id,request_id) from ml_private.receipts t),
  'v20',(select value from ml_private.catalog where key='ruleset:web-v0.1.20'))::text v`));
}
async function graph(db:PGlite){
 return hash(await q(db,`select jsonb_agg(jsonb_build_array(p.oid,pg_get_functiondef(p.oid),p.proacl::text)
  order by p.oid)::text v from pg_proc p join pg_namespace n on p.pronamespace=n.oid
  where (n.nspname in ('public','ml_private') or n.nspname like 'ml_p4%') and p.prokind='f'`));
}
async function rpc(db:PGlite,seat:number,body:object,ok=true){
 await db.exec('set role anon');
 try{
  const result=await q(db,'select public.'+(seat===4?'ml_watch':'ml_room')+'($1::jsonb) v',JSON.stringify(body));
  expect(result.ok,result.error).toBe(ok);
  return result;
 }finally{await db.exec('reset role');}
}
async function lobby(db:PGlite,expected:20|25|29){
 const people=Array.from({length:5},(_,i)=>({token:randomBytes(32).toString('hex'),name:'test'+i,epoch:1}));
 const {roomId,code}=(await rpc(db,0,{...people[0],op:'create',requestId:'new'})).snapshot;
 const body=(seat:number,op:string,fields:object={})=>({...people[seat],roomId,op,...fields});
 const call=async(d:PGlite,seat:number,op:string,fields?:object)=>(await rpc(d,seat,body(seat,op,fields))).snapshot;
 const revision=async()=>(await call(db,0,'view')).roomRevision;
 const game=(d:PGlite):Promise<GameState>=>q(d,'select game v from ml_private.rooms where id=$1',roomId);
 for(let i=1;i<5;i++)await call(db,i,'join',{code,requestId:'join'});
 if(expected===29)await call(db,0,'configure-gods',{enabled:true,roomRevision:await revision(),requestId:'god'});
 for(let seat=0;seat<4;seat++)await call(db,seat,'ready',{ready:true,roomRevision:await revision(),requestId:'ready'});
 const start=await call(db,0,'start',{requestId:'start',roomRevision:await revision()});
 const matchId=start.matchId;
 expect(start.draft.catalogVersion).toBe('web-v0.1.'+expected);
 const pick=async(d:PGlite,index:number)=>{
  const {draft:{offer:{actor}}}=await call(d,0,'view');
  const {draft}=await call(d,actor,'view');
  const packet=body(actor,'draft-pick',{matchId,revision:draft.revision,offer:draft.offer.id,
   character:index<4?draft.offer.candidates[0]:'none',requestId:'pick-'+index});
  const reply=await rpc(d,actor,packet);
  return {actor,packet,reply};
 };
 async function resume(d:PGlite,seat:number){
  const before=people[seat].epoch;
  const after=await call(d,seat,'resume');
  expect(after.epoch).toBeGreaterThan(before);people[seat].epoch=after.epoch;return after;
 }
 return {call,body,pick,resume,game,roomId,matchId};
}
type Room=Awaited<ReturnType<typeof lobby>>;
async function views(db:PGlite,r:Room){
 const actual=await r.game(db),out=[];
 validateState(actual);
 for(let seat=0;seat<5;seat++){
  const snapshot=await r.call(db,seat,'view'),g=snapshot.game;
  expect(snapshot.seat).toBe(seat===4?null:seat);
  expect(g.version).toBe(actual.version);
  for(const key of ['deck','random','queue','cardStack'])expect(g).not.toHaveProperty(key);
  for(let j=0;j<4;j++){
   if(seat===4||seat===j)expect(g.players[j].hand).toEqual(actual.players[j].hand);
   else expect(g.players[j]).not.toHaveProperty('hand');
  }
  if(seat===4){
   expect(g.actions).toEqual({targets:{},steps:[]});
   if(g.p4)expect(g.p4.action).toBeNull();
  }
  if(actual.choice?.kind==='god-birth'&&seat!==actual.choice.actor){
   for(const key of ['cells','targets','data','options'])expect(g.choice).not.toHaveProperty(key);
  }
  out.push(snapshot);
 }
 return out;
}
// Match all five views and all authoritative fields on the very same IDs, including
// the request receipt, by reverting only this simulation's transaction.
async function sample(db:PGlite,r:Room){
 await db.exec('begin');
 try{
  const s=await r.game(db),pre=await views(db,r);
  const actor=s.choice?.actor??s.active;
  const intent=s.choice?{type:'choose',choice:s.choice.id,cell:s.choice.cells![0]}:{type:'move'};
  const request=r.body(actor,'game',{matchId:r.matchId,revision:s.revision,requestId:'measure',intent});
  // A non-actor must never settle another seat's move or pending choice.
  const other=(actor+1)%4;
  const rejected=await rpc(db,other,r.body(other,'game',{matchId:r.matchId,revision:s.revision,requestId:'reject',intent}),false);
  expect(rejected.error).toBeTruthy();
  expect(await r.game(db)).toEqual(s);
  const result=await rpc(db,actor,request);
  const after=await r.game(db),post=await views(db,r);
  const command={...intent,actor,revision:s.revision,id:r.matchId+':'+pre[actor].memberId+':measure'} as Command;
  const ts=dispatch(s,command,1000);
  expect(ts.ok,ts.error).toBe(true);
  deepStrictEqual(after,JSON.parse(JSON.stringify(ts.state)));
  const duplicate=await rpc(db,actor,request);
  expect(duplicate.duplicate).toBe(true);
  expect(await r.game(db)).toEqual(after);
  return {pre,rejected,result,post,after,duplicate};
 }finally{await db.exec('rollback');}
}
async function source031(){
 const db=await database(undefined,31);
 try{
  await db.exec("create or replace function ml_private.now_ms() returns bigint language sql as 'select 1000::bigint'");
  expect(hash(await read('performance/v31/apply'))).toBe('8d7df6bad9d63bbae97d0f48ee97163be4d47b3f06ff5648b5d7cac5a03927e6');
  const pristine=await graph(db);
  await run(db,'performance/v31/apply');await run(db,'performance/v31/verify');
  expect(await health(db)).toMatchObject({ok:true,engineRevision:31,ruleVersion:'web-v0.1.20'});
  const playing=await lobby(db,20),drafting=await lobby(db,20);
  for(let i=0;i<4;i++)await playing.pick(db,i);
  const last=await drafting.pick(db,0);
  const original=await playing.game(db);expect(original.version).toBe('web-v0.1.20');
  const baseline=await views(db,playing);
  for(const r of [playing,drafting])for(let i=0;i<5;i++)await r.call(db,i,'offline');
  return {playing,drafting,original,baseline,last,pristine,stored:await records(db),image:await db.dumpDataDir('none')};
 }finally{await db.close();}
}

it('031+v31 restored rooms → rollback → 032–040 → 041: version routing, private views, replay and rollback',async()=>{
 const src=await source031(),db=new PGlite({loadDataDir:src.image});
 await db.waitReady;
 try{
  expect(await records(db)).toBe(src.stored);
  await run(db,'performance/v31/verify');
  await run(db,'performance/v31/rollback');
  expect(await graph(db)).toBe(src.pristine);
  expect(await records(db)).toBe(src.stored);
  const upgrades=(await readdir('database/migrations')).filter(f=>/^0(?:3[2-9]|40)_.+\.sql$/.test(f)).sort();
  expect(upgrades).toHaveLength(9);
  for(const f of upgrades)await db.transaction(async tx=>{await tx.exec(await readFile('database/migrations/'+f,'utf8'));});
  expect(await records(db)).toBe(src.stored);
  const h=await health(db);expect(databaseReady(h)).toBe(true);
  expect(h).toMatchObject({engineRevision:40,ruleVersion:'web-v0.1.29'});
  expect(await q(db,"select to_regclass('ml_private.lat31_original') is null and to_regclass('ml_private.lat31_cache') is null v")).toBe(true);
  const ordinary=await lobby(db,25),gods=await lobby(db,29);
  // Saved fixtures are valid deterministic factory starts: no hidden hands,
  // deck order or gameplay fields are edited after creation.
  for(const [r,version] of [[ordinary,25],[gods,29]] as const){
   const s=createGame({mode:'ffa',ruleVersion:version===25?'web-v0.1.25':'web-v0.1.29',first:0,seed:43,
    seats:[0,1,2,3],courses:['course-007','course-008','course-005',null],
    characters:version===25?['character-008','character-015','character-039','character-021']:['god-004','god-008','god-011','god-016']},1000);
   validateState(s);
   await db.query("update ml_private.rooms set game=$1::jsonb,status='playing',draft=null,revision=revision+1 where id=$2",[JSON.stringify(s),r.roomId]);
  }
  const graph40=await graph(db),data40=await records(db);
  const clean=[await sample(db,ordinary),await sample(db,gods)];
  expect(await records(db)).toBe(data40);
  await run(db,apply);await run(db,verify);
  expect(await health(db)).toEqual(h);
  expect(await records(db)).toBe(data40);
  const patched=[await sample(db,ordinary),await sample(db,gods)];
  deepStrictEqual(patched,clean);
  await run(db,rollback);
  expect(await graph(db)).toBe(graph40);
  expect(await records(db)).toBe(data40);
  expect(await q(db,"select to_regclass('ml_private.lat40_original') is null and to_regclass('ml_private.lat40_cache') is null v")).toBe(true);
  await run(db,apply);await run(db,verify);
  for(const r of [src.playing,src.drafting,ordinary,gods])for(let i=0;i<5;i++)await r.resume(db,i);
  expect(await src.playing.game(db)).toEqual(src.original);
  const restored=await views(db,src.playing);
  for(let i=0;i<5;i++)expect(restored[i].game).toEqual(src.baseline[i].game);
  const retry={...src.last.packet,epoch:(await src.drafting.call(db,src.last.actor,'view')).epoch};
  expect((await rpc(db,src.last.actor,retry)).duplicate).toBe(true);
  for(let i=1;i<4;i++)await src.drafting.pick(db,i);
  expect((await src.drafting.game(db)).version).toBe('web-v0.1.20');
  await views(db,src.drafting);
  for(const r of [ordinary,gods])await views(db,r);
 }finally{await db.close();}
},240000);
