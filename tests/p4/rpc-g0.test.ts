import {readFile} from 'node:fs/promises';
import {expect,it} from 'vitest';
import {database} from '../p2/database';
import {createGame,validateState} from '../../packages/game-core/src/index';
import {runtimeForVersion} from '../../packages/game-data/src/index';
import {P4_G0_GODS} from '../../packages/game-data/src/p4-gods';
import {databaseReady} from '../../packages/online/src/version';
import {commandSchema} from '../../packages/online/src/protocol';

const D='web-v0.1.24',G0='web-v0.1.25';
const migration=await readFile('database/migrations/036_p4_g0.sql','utf8');
const courses=Array.from({length:8},(_,i)=>'course-00'+(i+1));
const selected=['course-007','course-008','none','course-004'];
type Db=Awaited<ReturnType<typeof database>>;
async function q(db:Db,sql:string,...args:unknown[]){
 return (await db.query<{v:any}>(sql,args)).rows[0].v;
}
async function clock(db:Db,at=1000){
 expect(Number.isSafeInteger(at)).toBe(true);
 await db.exec("create or replace function ml_private.now_ms() returns bigint language sql as 'select "+at+"::bigint'");
}
async function rpc(db:Db,fn:'ml_room'|'ml_watch',input:object){
 await db.exec('set role anon');
 try{return await q(db,'select public.'+fn+'($1::jsonb) v',JSON.stringify(input));}
 finally{await db.exec('reset role');}
}
function success(reply:any){
 expect(reply.ok,reply.error).toBe(true);
 return reply.snapshot;
}
async function room(db:Db,index:number,version:typeof D|typeof G0,mode:'ffa'|'team'='ffa'){
 const people=Array.from({length:5},(_,i)=>({
  name:'G0Probe'+index+i,token:(index*5+i+1).toString(16).padStart(64,'0'),epoch:1
 }));
 const {roomId,code}=success(await rpc(db,'ml_room',{...people[0],op:'create',requestId:'create'}));
 const call=(seat:number,op:string,fields={})=>rpc(db,seat===4?'ml_watch':'ml_room',
  {...people[seat],roomId,op,...fields});
 const view=async(seat:number)=>success(await call(seat,'view'));
 const stored=()=>q(db,'select game v from ml_private.rooms where id=$1',roomId);
 const state=()=>q(db,`select jsonb_build_object('status',status,'mode',mode,'roomRevision',revision,
  'match',match_id,'draft',draft,'game',game,'members',members,'host',host) v from ml_private.rooms where id=$1`,roomId);
 async function reject(seat:number,op:string,fields:object){
  const saved=await state();
  const reply=await call(seat,op,fields);
  expect(reply.ok,op+' '+JSON.stringify(fields)).toBe(false);
  expect(await state()).toEqual(saved); // Rejected command receipts are allowed, gameplay changes aren't.
 }
 async function reconnect(seat:number){
  const before=await view(seat);
  success(await call(seat,'offline'));
  const after=success(await call(seat,'resume'));
  expect(after.memberId).toBe(before.memberId);
  expect(after.epoch).toBeGreaterThan(before.epoch);
  people[seat].epoch=after.epoch;
  return after;
 }
 for(let seat=1;seat<4;seat++)success(await call(seat,'join',{code,requestId:'join'}));
 if(mode==='team')success(await call(0,'mode',{mode,roomRevision:(await view(0)).roomRevision,requestId:'mode'}));
 async function begin(){
  for(let seat=0;seat<4;seat++)success(await call(seat,'ready',{roomRevision:(await view(seat)).roomRevision,ready:true,requestId:'ready'}));
  const roomRevision=(await view(0)).roomRevision;
  if(version===G0)for(const [i,body] of [{enabled:true},{godMode:true},{character:'god-001'},{candidates:['god-001']}].entries()){
   await reject(0,'start',{roomRevision,requestId:'fake-start-'+i,...body});
  }
  const start=success(await call(0,'start',{roomRevision,requestId:'start'}));
  expect(start).toMatchObject({mode,status:'drafting',draft:{catalogVersion:version,mode}});
  const teams=start.draft.teams;
  expect(mode==='team'?[...teams].sort():teams).toEqual(mode==='team'
   ?['机械猴子','机械猴子','帝汶家族','帝汶家族'].sort():['S1','S2','S3','S4']);
  return start;
 }
 async function pick(from:number,to:number){
  for(let i=from;i<to;i++){
   const {draft:{offer:{actor}},matchId}=await view(0);
   const {draft}=await view(actor);
   const {offer,revision}=draft;
   expect(draft.catalogVersion).toBe(version);
   expect(draft).not.toHaveProperty('pools');
   expect(draft).not.toHaveProperty('random');
   for(const seat of [0,1,2,3])if(seat!==actor)expect((await view(seat)).draft.offer).not.toHaveProperty('candidates');
   if(i<4){
    expect(new Set(offer.candidates).size).toBe(3);
    for(const id of offer.candidates)expect(runtimeForVersion(version).characterIds).toContain(id);
   }else expect(offer.candidates).toEqual([...courses,'none']);
   const body={matchId,offer:offer.id,revision,character:i<4?offer.candidates[0]:selected[actor],requestId:'pick-'+i};
   if(version===G0&&(i===0||i===4)){
    await reject(actor,'draft-pick',{...body,requestId:'god-'+i,character:'god-001'});
    await reject(actor,'draft-pick',{...body,requestId:'inject-'+i,candidates:['god-001']});
    await reject((actor+1)%4,'draft-pick',{...body,requestId:'wrong-'+i});
   }
   success(await call(actor,'draft-pick',body));
   expect(await call(actor,'draft-pick',body)).toMatchObject({ok:true,duplicate:true});
  }
  if(to===8){
   const s=await stored();
   expect(s).toMatchObject({mode,version,p4:{courses:selected.map(id=>id==='none'?null:id)}});
   expect(new Set(s.players.map((p:{character:string})=>p.character)).size).toBe(4);
   validateState(s);
  }
 }
 return {people,call,view,stored,state,reject,reconnect,begin,pick,roomId,code};
}
type Room=Awaited<ReturnType<typeof room>>;
async function projections(r:Room,version:string){
 const s=await r.stored();
 for(const seat of [0,1,2,3,4]){
  const {game}=await r.view(seat);
  expect(game.version).toBe(version);
  for(const k of ['deck','queue','random','cardStack'])expect(game).not.toHaveProperty(k);
  expect(game.p4).not.toHaveProperty('d');
  for(let i=0;i<4;i++){
   if(i===seat||seat===4)expect(game.players[i].hand).toEqual(s.players[i].hand);
   else expect(game.players[i]).not.toHaveProperty('hand');
  }
  if(seat===4){
   expect(game.actions).toEqual({targets:{},steps:[]});
   expect(game.p4.action).toBeNull();
  }
 }
}

async function checkG0(db:Db){
 const health=await q(db,'select public.ml_health() v');
 expect(health).toMatchObject({ok:true,schemaVersion:2,p4G0Ready:true,p4DReady:true,engineRevision:36,
  ruleVersion:G0,characterDefinitions:53,courseDefinitions:8,cardDefinitions:76,cardInstances:191,
  godDefinitions:0,godCatalogDefinitions:16});
 expect(databaseReady(health,{ruleVersion:G0,engineRevision:36,stage4:true})).toBe(true);
 const catalog=await q(db,"select value v from ml_private.catalog where key=$1",'ruleset:'+G0);
 expect(catalog.p4.batch).toBe('G0');
 expect(Object.keys(catalog.p4.courses).sort()).toEqual(courses);
 expect(catalog.p4.gods).toEqual(P4_G0_GODS);
 expect(catalog.p4.enabledGodIds).toEqual([]);
 expect(catalog.runtimeData.characterIds).toEqual(runtimeForVersion(G0).characterIds);
 expect(Object.keys(catalog.runtimeData.cards)).toHaveLength(76);
 expect(catalog.runtimeData.allCards).toEqual(runtimeForVersion(G0).allCards);
 expect(new Set(catalog.runtimeData.allCards).size).toBe(191);
 for(const role of ['anon','authenticated']){
  const blocked=await q(db,`select bool_and(not has_schema_privilege($1::name,n.oid,'usage')
   and not has_schema_privilege($1::name,n.oid,'create')
   and not has_function_privilege($1::name,p.oid,'execute')) v
   from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('ml_private','ml_p4g0')`,role);
  expect(blocked).toBe(true);
  await db.exec('set role '+role);
  try{
   expect(await q(db,'select public.ml_health() v')).toEqual(health);
   await expect(db.query('select ml_p4g0.g0_require_off(false)')).rejects.toThrow(/permission denied/);
   await expect(db.query('select count(*) from ml_private.rooms')).rejects.toThrow(/permission denied/);
  }finally{await db.exec('reset role');}
 }
}

for(const mode of ['ffa','team'] as const)it('036 anon '+mode+' ordinary start only: configure-gods is host/lobby/epoch/revision bound; no forged picks or births',async()=>{
 const db=await database(undefined,36);
 try{
  await clock(db);
  await checkG0(db);
  const forgedCreate=await rpc(db,'ml_room',{op:'create',requestId:'create',name:'InvalidG0',token:'f'.repeat(64),godMode:true});
  expect(forgedCreate.ok).toBe(false);
  expect(await q(db,'select count(*)::int v from ml_private.rooms')).toBe(0);
  const r=await room(db,1,G0,mode);
  const host=await r.reconnect(0);
  const cfg={op:'configure-gods',requestId:'off',roomRevision:host.roomRevision,enabled:false};
  expect(commandSchema.parse(cfg)).toEqual(cfg);
  const bad=[{enabled:true},{enabled:1},{enabled:'false'},{enabled:null},{enabled:undefined},{actor:0},
   {roomRevision:host.roomRevision-1},{epoch:host.epoch-1},{name:r.people[1].name},{token:r.people[1].token}];
  for(const [i,extra] of bad.entries())await r.reject(0,cfg.op,{...cfg,requestId:'invalid-'+i,...extra});
  await r.reject(0,cfg.op,{...cfg,requestId:undefined});
  await r.reject(1,cfg.op,cfg);
  const before=await r.state();
  expect(success(await r.call(0,cfg.op,cfg))).toEqual(host);
  expect(await r.call(0,cfg.op,cfg)).toMatchObject({ok:true,duplicate:true});
  await r.reject(0,cfg.op,{...cfg,enabled:true});
  expect(await r.state()).toEqual(before);
  const start=await r.begin();
  const actor=start.draft.offer.actor;
  await r.reject(0,cfg.op,{...cfg,requestId:'draft-off',roomRevision:start.roomRevision});
  const observer=success(await r.call(4,'join',{code:r.code,requestId:'watch'}));
  expect(observer.role).toBe('spectator');
  expect(observer.draft.offer).toEqual((await r.view(actor)).draft.offer);
  await r.reject(4,cfg.op,{...cfg,roomRevision:observer.roomRevision});
  const previous=(await r.view(actor)).draft;
  expect((await r.reconnect(actor)).draft).toEqual(previous);
  await r.reject(actor,'draft-pick',{matchId:start.matchId,revision:previous.revision,offer:previous.offer.id,
   epoch:r.people[actor].epoch-1,character:previous.offer.candidates[0],requestId:'stale'});
  await r.pick(0,8);
  await projections(r,G0);
  const current=await r.view(0),game=await r.stored();
  await r.reject(0,cfg.op,{...cfg,roomRevision:current.roomRevision,requestId:'playing-off'});
  for(const [i,intent] of [{type:'god-birth',cell:'r1c1'},{type:'end',god:'god-001'},
   {type:'skill',kind:'god-001'},{type:'end',actor:game.active}].entries()){
   await r.reject(game.choice?.actor??game.active,'game',{intent,matchId:start.matchId,revision:game.revision,requestId:'forged-'+i});
  }
  for(const seat of [0,1,2,3,4])expect((await r.reconnect(seat)).matchId).toBe(start.matchId);
  await projections(r,G0);
  expect(await r.stored()).toEqual(game);
  // Let ordinary startup prompts (if any) expire without editing random deals or injecting choices.
  let ready=game;
  for(let n=0;n<24&&ready.choice;n++){
   await clock(db,ready.choice.deadline);
   success(await r.call(ready.choice.actor,'heartbeat'));
   ready=await r.stored();
  }
  expect(ready.phase).toBe('action');
  const end={revision:ready.revision,matchId:start.matchId,intent:{type:'end'},requestId:'ordinary-end'};
  const ended=success(await r.call(ready.active,'game',end));
  expect(ended.game.revision).toBeGreaterThan(ready.revision);
  const saved=await r.stored();
  expect(await r.call(ready.active,'game',end)).toMatchObject({ok:true,duplicate:true});
  expect(await r.stored()).toEqual(saved);
  validateState(saved);
 }finally{await db.close();}
},90000);

// Persisted player state and old catalogs/functions are compared independently of the new version router.
async function frozen(db:Db){
 return q(db,`select jsonb_build_object(
  'rooms',(select jsonb_agg(r order by r.id) from ml_private.rooms r),
  'spectators',(select jsonb_agg(w order by w.id) from ml_private.spectators w),
  'intakes',(select jsonb_agg(i order by i.token_hash,i.request_id) from ml_private.intakes i),
  'receipts',(select jsonb_agg(r order by to_jsonb(r)::text) from ml_private.receipts r),
  'catalog',(select jsonb_object_agg(key,md5(value::text)) from ml_private.catalog where key<>'ruleset:web-v0.1.25'),
  'legacy',(select jsonb_object_agg(p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid))) from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('ml_p4a','ml_p4b','ml_p4c','ml_p4d')),
  'abi',(select jsonb_object_agg(p.oid::regprocedure::text,pg_get_function_result(p.oid)) from pg_proc p
    where p.pronamespace='public'::regnamespace and p.proname like 'ml_%')
 ) v`);
}

// One controlled ordinary D position, explicitly separate from both naturally drafted rooms.
// Open the private seat-zero consent via an actual player command, not a planted pending choice.
async function pendingD(db:Db,r:Room){
 const state=createGame({mode:'ffa',ruleVersion:D,seed:42,seats:[0,1,2,3],first:1,
  characters:['character-048','character-022','character-025','character-031'],courses:['course-007',null,null,null]},1000);
 for(const player of state.players){
  player.cell=['r4c8','r4c6','r1c2','r3c5'][player.seat];
  player.ap=6;
  state.deck.push(...player.hand.splice(player.seat===0?0:1));
 }
 state.choice=null;state.queue=[];state.phase='action';state.clock={remaining:60000,since:1000};
 validateState(state);
 await db.query('update ml_private.rooms set game=$2::jsonb where id=$1',[r.roomId,JSON.stringify(state)]);
 const {matchId}=await r.view(1);
 success(await r.call(1,'game',{matchId,revision:state.revision,requestId:'open-leave',intent:{type:'skill',kind:'dog',target:0,direction:'left'}}));
 const s=await r.stored();
 expect(s.choice).toMatchObject({kind:'course-leave',actor:0,source:1,data:{cell:'r4c7'}});
 return s;
}
it('035 → 036: late rollback, repeat install, v24 saved draft, game, watch, private pending choice all stay v24',async()=>{
 const db=await database(undefined,35);
 try{
  await clock(db);
  const old=await q(db,'select public.ml_health() v');
  expect(old).toMatchObject({ok:true,ruleVersion:D,engineRevision:35});
  const drafting=await room(db,1,D,'team');
  await drafting.begin();await drafting.pick(0,3);
  const draft=(await drafting.view(0)).draft;
  const playing=await room(db,2,D);
  await playing.begin();await playing.pick(0,8);
  const game=await playing.stored();
  const observer=success(await playing.call(4,'join',{code:playing.code,requestId:'watch'}));
  const pending=await room(db,3,D);
  await pending.begin();await pending.pick(0,8);
  const open=await pendingD(db,pending);
  success(await pending.call(4,'join',{code:pending.code,requestId:'watch'}));
  const before=await frozen(db);
  await expect(db.transaction(async tx=>{
   await tx.exec(migration);
   expect((await tx.query<{rev:string}>("select public.ml_health()->>'engineRevision' rev")).rows[0].rev).toBe('36');
   await tx.query('select 1/0');
  })).rejects.toThrow('division by zero');
  expect(await q(db,'select public.ml_health() v')).toEqual(old);
  expect(await q(db,"select to_regnamespace('ml_p4g0') v")).toBeNull();
  expect(await q(db,"select count(*)::int v from ml_private.catalog where key='ruleset:web-v0.1.25'")).toBe(0);
  expect(await frozen(db)).toEqual(before);

  await db.transaction(async tx=>{await tx.exec(migration);});
  await checkG0(db);
  expect(await frozen(db)).toEqual(before);
  const candidate=await room(db,4,G0);
  await candidate.begin();await candidate.pick(0,4);
  const mixed=await frozen(db);
  await db.transaction(async tx=>{await tx.exec(migration);});
  await checkG0(db);
  expect(await frozen(db)).toEqual(mixed);
  await candidate.pick(4,8);
  expect((await drafting.reconnect(0)).draft).toEqual(draft);
  await drafting.pick(3,8);
  expect((await playing.reconnect(0)).game.version).toBe(D);
  expect((await playing.reconnect(4)).memberId).toBe(observer.memberId);
  expect(await playing.stored()).toEqual(game);
  await projections(playing,D);
  const {id,kind,actor,deadline,source}=open.choice;
  for(const seat of [0,1,2,3,4]){
   const snapshot=await pending.reconnect(seat);
   expect(snapshot.game.version).toBe(D);
   expect(snapshot.game.choice).toEqual({id,kind,actor,deadline,source,...(seat===actor?{data:open.choice.data}:{})});
  }
  expect(await pending.stored()).toEqual(open);
  const decision={matchId:(await pending.view(0)).matchId,revision:open.revision,requestId:'consent',intent:{type:'choose',choice:id,accept:true}};
  await pending.reject(1,'game',decision);
  success(await pending.call(0,'game',decision));
  expect(await pending.call(0,'game',decision)).toMatchObject({ok:true,duplicate:true});
  const resolved=await pending.stored();
  expect(resolved).toMatchObject({version:D,choice:null,p4:{d:{pendingConsent:null}}});
  expect(resolved.players[0].cell).toBe('r4c7');
  validateState(resolved);
  await clock(db,game.choice?.deadline??game.clock.since+game.clock.remaining);
  const after=success(await playing.call(0,'heartbeat')).game;
  expect(after.revision).toBeGreaterThan(game.revision);
  expect(after.version).toBe(D);
  validateState(await playing.stored());
 }finally{await db.close();}
},240000);
