import {readFile} from 'node:fs/promises';
import {afterAll,beforeAll,expect,it} from 'vitest';
import {database} from '../p2/database';
import {createGame,validateState} from '../../packages/game-core/src/index';
import {mapForVersion,runtimeForVersion} from '../../packages/game-data/src/index';
import {give,run} from '../p2/p3-fixture';
import type {GameState,Setup} from '../../packages/game-core/src/types';
import {databaseReady} from '../../packages/online/src/version';


const V='web-v0.1.26',G0='web-v0.1.25';
const migration=await readFile('database/migrations/037_p4_g1.sql','utf8');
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
async function room(db:Db,index:number,version:typeof V|typeof G0,mode:'ffa'|'team'='ffa'){
 const people=Array.from({length:5},(_,i)=>({
  name:'G1Probe'+index+i,token:(index*5+i+1).toString(16).padStart(64,'0'),epoch:1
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
  for(const [i,body] of [{enabled:true},{godMode:true},{character:'god-001'},{candidates:['god-001']}].entries()){
   await reject(0,'start',{roomRevision,requestId:'fake-start-'+i,...body});
  }
  const start=success(await call(0,'start',{roomRevision,requestId:'start'}));
  expect(start).toMatchObject({mode,status:'drafting',draft:{catalogVersion:version,mode}});
  expect(start.godsEnabled).toBe(version===V);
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
   if(i===0||i===4){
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
const db=await database(undefined,36);
afterAll(()=>db.close());
await clock(db);
const fingerprint=()=>q(db,`select md5(jsonb_agg(c order by key)::text) v from ml_private.catalog c
 where key<>'ruleset:web-v0.1.26'`);
const before=await fingerprint();

beforeAll(async()=>{
 await expect(db.exec('begin;'+migration+';select 1/0;commit;')).rejects.toThrow(/division by zero/);
 await db.exec('rollback;');
 expect(await q(db,"select to_regnamespace('ml_p4g1') v")).toBeNull();
 expect(await q(db,'select public.ml_health() v')).toMatchObject({engineRevision:36,ruleVersion:G0});
 expect(await fingerprint()).toBe(before);
 await db.exec(migration);
},120000);

it('037 is replayable, catalog pinned and private by default',async()=>{
 const health=await q(db,'select public.ml_health() v');
 expect(databaseReady(health,{ruleVersion:V,engineRevision:37,stage4:true})).toBe(true);
 await db.exec(migration);
 expect(await q(db,'select public.ml_health() v')).toEqual(health);
 expect(await fingerprint()).toBe(before);
 const report=await db.exec(await readFile('database/verify-p4-g1.sql','utf8'));
 const checks=report.flatMap(r=>Object.entries(r.rows[0] as object).filter(([k])=>k.endsWith('_must_be_true')));
 expect(checks.length).toBeGreaterThanOrEqual(7);
 for(const [k,v] of checks)expect(v,k).toBe(true);
 await db.exec("begin;update ml_private.catalog set value=value#-'{p4,gods,god-010}' where key='ruleset:web-v0.1.26';");
 try{expect(await q(db,'select public.ml_health() v')).toMatchObject({ok:false,p4G1Ready:false});}finally{await db.exec('rollback;');}
},120000);

it('037 ordinary rooms stay v25 and opt-out clears explicit god preference',async()=>{
 const r=await room(db,1,G0);
 const initial=await r.view(0);expect(initial.godsEnabled).toBe(false);
 const on=success(await r.call(0,'configure-gods',{requestId:'on',enabled:true,roomRevision:initial.roomRevision}));
 expect(on.godsEnabled).toBe(true);
 const off=success(await r.call(0,'configure-gods',{requestId:'off',enabled:false,roomRevision:on.roomRevision}));
 expect(off.godsEnabled).toBe(false);
 await r.begin();
 expect((await r.state()).draft.catalogVersion).toBe(G0);
});

for(const mode of ['ffa','team'] as const)it('037 anon '+mode+': authenticated opt-in, independent real draft, idempotent and private',async()=>{
 const r=await room(db,mode==='ffa'?2:3,V,mode);
 const host=await r.reconnect(0);
 const cfg={op:'configure-gods',requestId:'enable',roomRevision:host.roomRevision,enabled:true};
 for(const [i,extra] of [{enabled:'true'},{enabled:1},{enabled:null},{actor:0},{roomRevision:host.roomRevision-1},
  {epoch:host.epoch-1},{name:r.people[1].name},{token:r.people[1].token}].entries()){
  await r.reject(0,cfg.op,{...cfg,requestId:'invalid-'+i,...extra});
 }
 await r.reject(0,cfg.op,{...cfg,requestId:undefined});
 await r.reject(1,cfg.op,cfg);
 const on=success(await r.call(0,cfg.op,cfg));
 expect(on.godsEnabled).toBe(true);
 expect(await r.call(0,cfg.op,cfg)).toMatchObject({ok:true,duplicate:true});
 await r.reject(0,cfg.op,{...cfg,enabled:false});
 const start=await r.begin();
 expect((await r.state()).draft.random.secure).toBe(true);
 await r.reject(0,cfg.op,{...cfg,roomRevision:start.roomRevision,requestId:'late'});
 const watcher=success(await r.call(4,'join',{code:r.code,requestId:'watch'}));
 expect(watcher.draft.offer).not.toHaveProperty('candidates');
 await r.pick(0,4);
 expect((await r.view(4)).draft.offer).not.toHaveProperty('candidates');
 await r.pick(4,8);
 const game=await r.stored();
 expect(game.random.secure).toBe(true);
 if(mode!=='ffa')return;
 await controlled(r,start.matchId);
},120000);


// The above secure draft is never rigged. The following deterministic private fixture
// is deliberately installed only after the actual secure public draft completed.
async function controlled(r:Awaited<ReturnType<typeof room>>,matchId:string){
 const setup:Parameters<typeof createGame>[0]={mode:'ffa',ruleVersion:V,seed:42,seats:[0,1,2,3],first:0,
  characters:['character-013','god-010','character-025','character-048']};
 let state=createGame(setup,1000);
 expect(await q(db,'select ml_private.create_game($1::jsonb,1000) v',JSON.stringify(setup))).toEqual(state);
 const install=async()=>db.query('update ml_private.rooms set game=$2::jsonb where id=$1',[r.roomId,JSON.stringify(state)]);
 await install();
 async function privacy(kind:string,actor:number){
  for(const seat of [0,1,2,3,4]){
   const {game}=await r.view(seat);
   expect(game.choice).toMatchObject({kind,actor});
   expect(game.g1).toEqual({allPoison:false,banned:[[],[],[],[]]});
   for(const player of game.players){
    expect(player).not.toHaveProperty('godState');expect(player).not.toHaveProperty('godBirth');
   }
   if(seat!==actor)for(const key of ['source','cells','data','cards','targets'])expect(game.choice).not.toHaveProperty(key);
   else expect(game.choice).toHaveProperty(kind==='god-birth'?'cells':'data');
  }
 }
 await privacy('god-birth',1);
 const birth={requestId:'birth',matchId,revision:state.revision,
  intent:{type:'choose',choice:state.choice!.id,cell:state.choice!.cells![0]}};
 await r.reject(0,'game',birth);
 await r.reject(1,'game',{...birth,requestId:'extra',intent:{...birth.intent,accept:true}});
 await r.reject(1,'game',{...birth,requestId:'badcell',intent:{...birth.intent,cell:'r0c0'}});
 await r.reconnect(1);
 await r.reject(1,'game',{...birth,requestId:'expired',epoch:r.people[1].epoch-1});
 success(await r.call(1,'game',birth));
 expect(await r.call(1,'game',birth)).toMatchObject({ok:true,duplicate:true});
 state=await r.stored();validateState(state);
 for(const p of state.players){
  state.deck.push(...p.hand);p.hand=[];p.cell=['r2c4','r1c3','r2c2','r2c6'][p.seat];p.ap=20;
 }
 give(state,0,'basic-004#01');
 await install();
 success(await r.call(0,'game',{requestId:'attack',matchId,revision:state.revision,
  intent:{type:'play',card:'basic-004#01',targets:[1,2]}}));
 await privacy('god-reclaim',1);
 const {game}=await r.reconnect(1);
 expect(game.choice).toMatchObject({source:0,data:{card:'basic-004#01'}});
 const claim={requestId:'accept',matchId,revision:game.revision,intent:{type:'choose',choice:game.choice.id,accept:true}};
 await r.reject(0,'game',claim);
 await r.reject(1,'game',{...claim,requestId:'claim-extra',intent:{...claim.intent,card:'basic-004#01'}});
 await r.reject(1,'game',{...claim,requestId:'claim-rev',revision:game.revision-1});
 success(await r.call(1,'game',claim));
 expect(await r.call(1,'game',claim)).toMatchObject({ok:true,duplicate:true});
 const closed=await r.stored();validateState(closed);
 expect(closed.players[1].hand).toEqual(['basic-004#01']);
 expect(closed.players[2].ap).toBe(18);
 await install();
 success(await r.call(0,'game',{requestId:'again',matchId,revision:state.revision,intent:{type:'play',card:'basic-004#01',targets:[1]}}));
 const offered=await r.stored();
 await clock(db,offered.choice.deadline);
 try{
  const after=await r.view(1);
  expect(after.game.choice).toBeNull();
  expect((await r.stored()).discard).toContain('basic-004#01');
 }finally{await clock(db);}
 // Verify the actual public skill command, not only the private dispatcher.
 state=await born(open(['god-010','character-013','character-025','character-048']));
 for(const player of state.players){
  state.deck.push(...player.hand);player.hand=[];player.ap=20;
  player.cell=['r2c4','r1c3','r2c2','r2c6'][player.seat];
 }
 const cards=['basic-015#01','basic-045#01','basic-056#01','basic-049#01'];
 for(const c of cards)give(state,0,c);
 await clock(db,state.time);await install();await r.view(1);
 try{
  const intent={type:'skill',kind:'imagine',cards,targets:[1,2,3]};
  const body={matchId,requestId:'imagine',revision:state.revision,intent};
  const action=(await r.view(0)).game.actions.stage4.imagine;
  expect(action).toMatchObject({available:true,targets:[1,2,3]});
  await r.reject(1,'game',body);
  for(const [i,extra] of [{actor:0},{x:1},{choice:2},{cards:[]},{cards:[cards[0],cards[0]]},
   {targets:[0]},{targets:[1,1]},{targets:[1,'2']},{targets:[3.5]},{cards:['basic-005#01']}].entries())
   await r.reject(0,'game',{...body,requestId:'bad-skill-'+i,intent:{...intent,...extra}});
  await r.reject(0,'game',{...body,requestId:'forged-offer',offer:4});
  success(await r.call(0,'game',body));
  expect(await r.call(0,'game',body)).toMatchObject({ok:true,duplicate:true});
  const played=await r.stored();validateState(played);
  expect(played.players.map((p:{ap:number})=>p.ap)).toEqual([18,15,15,15]);
  expect(played.discard).toEqual(cards);expect(played.resolving).toEqual([]);
  expect(played.p4.g1.declarations).toEqual([]);
  expect((await r.view(0)).game.actions.stage4.imagine.available).toBe(false);
 }finally{await clock(db);}
}

const gods:Setup['characters']=['god-003','god-006','god-009','god-010'];
const open=(characters:Setup['characters']=gods,mode:GameState['mode']='ffa',first=0)=>
 createGame({mode,ruleVersion:V,seed:2026,seats:[0,1,2,3],first,characters,teams:['A','B','A','B']},1000);
async function born(s:GameState){
 for(let i=0;i<5&&(s.choice?.kind==='god-birth'||s.choice?.kind==='h-birth');i++)
  s=await run(db,s,{type:'choose',choice:s.choice.id,cell:s.choice.cells![0]});
 return s;
}
async function eliminate(s:GameState,a:number):Promise<GameState>{
 const next=structuredClone(s);next.players[a].hp=0;next.batch++;
 return q(db,"select ml_p4g1.p3f_complete_damage(ml_p4g1.g0_record_loss($1::jsonb,$2),'[]',false,true) v",JSON.stringify(next),a);
}

it('037 validates birth ownership, zone, event IDs, resolved deaths, bans, cards and declaration seats',async()=>{
 const state=open();
 const valid=(s:GameState)=>q(db,'select ml_p4g1.g1_valid($1::jsonb) v',JSON.stringify(s));
 expect(await valid(state)).toBe(true);
 for(const mutate of [
  (s:GameState)=>s.choice!.actor=1,
  (s:GameState)=>s.choice!.cells!.pop(),
  (s:GameState)=>s.stage4!.offMap[1]=false,
  (s:GameState)=>s.p4!.g1!.banned[3]=['外星','外星'],
  (s:GameState)=>s.p4!.g1!.selfReclaims[0].push('virtual'),
  (s:GameState)=>s.p4!.g1!.declarations.push({serial:1,card:'basic-003#01',actor:3,accepted:[2,2]}),
  (s:GameState)=>s.players[0].godState!.events.push({id:2,kind:'death'}),
  (s:GameState)=>s.players[0].godState!.settled.push(1)
 ]){
  const s=structuredClone(state);mutate(s);expect(await valid(s)).toBe(false);
 }
});
for(const [id,tag] of [['god-006','帝汶'],['god-009','外星'],['god-010','搏击操']] as const)
 it('037 '+id+' exact identity bans, immunity, revival and independently settled second death',async()=>{
  let s=await born(open([id,'character-025','character-026','character-048'],'ffa',1));
  s=await eliminate(s,0);
  expect(s.p4!.g1!.banned).toEqual([[],[tag],[],[tag]]);
  const definitions=await q(db,`select jsonb_agg(k order by k) v from jsonb_object_keys(ml_p4g1.game_data($1::jsonb,'cards')) k
    where ml_p4g1.g1_banned($1::jsonb,1,k)`,JSON.stringify(s));
  expect(definitions).toEqual(Object.entries(runtimeForVersion(V).cardTags).filter(([,tags])=>tags.includes(tag)).map(([k])=>k).sort());
  const cell=await q(db,'select ml_p4g1.stage3_revival_cells($1::jsonb,0,false)->>0 v',JSON.stringify(s));
  expect(cell).toBeTruthy();
  s=await q(db,'select ml_p4g1.stage3_revive($1::jsonb,0,$2,false) v',JSON.stringify(s),cell);
  validateState(s);expect(s.p4!.g1!.banned[1]).toEqual([tag]);
  s=await eliminate(s,0);expect(s.players[0].godState!.settled).toEqual([3,5]);
  expect(s.p4!.g1!.banned).toEqual([[],[tag],[],[tag]]);
  expect(await q(db,'select ml_p4g1.g1_valid($1::jsonb) v',JSON.stringify(s))).toBe(true);
 });

it('037 direct elimination and rescue use the ordinary finalizer exactly once',async()=>{
 const s=await born(open(gods,'ffa',1));s.p4!.courses[1]='course-001';s.players[0].hp=2;
 const killed=await run(db,s,{type:'course',kind:'execute',actor:1,target:0});
 expect(killed.players[0].godState).toMatchObject({confirmedDeaths:1,eliminated:true,settled:[1]});
 expect(killed.p4!.g1!.allPoison).toBe(true);
 const t=await born(open(gods,'team',3));
 t.classic!.poison=[mapForVersion(V).map[t.players[0].cell].region];
 t.players[0].hp=1;t.p4!.courses[2]='course-006';t.cursor=3;t.active=t.order[3];
 let next=await run(db,t,{type:'end'});
 for(let i=0;i<10&&next.choice&&next.choice.kind!=='course-rescue';i++)
  next=await run(db,next,{type:'tick'},true,next.choice.deadline);
 expect(next.choice?.kind).toBe('course-rescue');
 next=await run(db,structuredClone(next),{type:'choose',choice:next.choice!.id,accept:true});
 expect(next.players[0].godState).toMatchObject({dying:false,firstZero:true,confirmedDeaths:0,settled:[]});
 expect(next.p4!.g1!.allPoison).toBe(false);
});

it('037 inherited ban applies to dead opponents, bath removes only personal bans and does not clear global poison',async()=>{
 let s=await born(open(gods,'team',1));
 s.p4!.courses[1]='course-008';
 for(const a of [3,2,0])s=await eliminate(s,a);
 expect(s.p4!.g1!.banned).toEqual([['搏击操'],['外星'],['搏击操'],['外星']]);
 s=await run(db,s,{type:'course',kind:'bath',actor:1});
 expect(s.p4!.g1!.banned).toEqual([['搏击操'],[],['搏击操'],['外星']]);
 expect(s.p4!.g1!.allPoison).toBe(true);
});

it('037 personal-start bonuses count only currently alive on-board affiliates, not teammates or original faction',async()=>{
 const s=await born(open(gods,'team',0));
 for(const [actor,family] of [[1,'帝汶家族'],[2,'机械猴子']] as const){
  for(const p of s.players)p.faction=family;
  s.stage4!.offMap[0]=true;s.players[3].hp=0;
  for(const n of [2,1]){
   if(n===1)s.players[actor].faction='中立';
   const next=await q(db,'select ml_p4g1.g1_gifts($1::jsonb,$2,true) v',JSON.stringify(s),actor);
   expect(next.players[actor].ap).toBe(s.players[actor].ap+n);
   expect(next.players[actor].hand).toHaveLength(s.players[actor].hand.length+n);
   expect(next.players[0].hand).toEqual(s.players[0].hand);
  }
 }
});


// A second matching role cannot occur in the G1 roster. Check only the isolated
// internal event branch, with one legal matching recipient, never a synthetic card.
it('037 virtual identity can grant self-immunity, never physical ownership',async()=>{
 const s=await born(open(['character-013','god-010','character-025','character-048']));
 const c={definition:'basic-004',card:'',serial:1,actor:0,g1Power:2,cancelled:[]};
 const pending=await q(db,'select ml_p4g1.g1_submission($1::jsonb,$2::jsonb) v',JSON.stringify(s),JSON.stringify(c));
 expect(pending._g1Jobs).toMatchObject([{actor:1,action:'g1-claim'}]);
 expect(pending.p4.g1.declarations).toEqual([]);
 pending.cardStack.stack=[c];pending.choice={kind:'god-reclaim',actor:1,source:0,data:{card:''}};
 const accepted=await q(db,'select ml_p4g1.g1_accept($1::jsonb,1) v',JSON.stringify(pending));
 expect(accepted.cardStack.stack[0].cancelled).toEqual([1]);
 expect(await q(db,'select ml_p4g1.g1_close($1::jsonb,$2::jsonb) v',JSON.stringify(accepted),JSON.stringify(c))).toEqual(accepted);
 expect(accepted.players).toEqual(s.players);
});
