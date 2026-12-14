import {readFile} from "node:fs/promises";
import {afterAll,expect,it} from 'vitest';
import {database} from '../p2/database';
import {give} from '../p2/p3-fixture';
import {databaseReady} from '../../packages/online/src/version';
const historicalDatabaseReady=(health:unknown)=>databaseReady(health,{ruleVersion:'web-v0.1.27',engineRevision:38,stage4:true});
import {createGame,dispatch,validateState,publicView} from '../../packages/game-core/src/index';
import type {GameState,Setup,Command} from '../../packages/game-core/src/types';

const db=await database(undefined,38);
afterAll(()=>db.close());
async function q<T=any>(sql:string,...args:unknown[]){
 try{return (await db.query<{v:T}>('select '+sql+' v',args)).rows[0].v;}
 catch(e:any){throw Error(e.message+' '+e.where);}
}
let n=0;
async function run(_:typeof db,s:GameState,body:object,ok=true,at=s.time+1) {
 const command={id:'sql-g2-'+ ++n,actor:s.choice?.actor??s.active,revision:s.revision,...body} as Command;
 const ts=dispatch(s,command,at);
 const pg=await q<ReturnType<typeof dispatch>>('ml_private.dispatch($1::jsonb,$2::jsonb,$3)',JSON.stringify(s),JSON.stringify(command),at);
 expect(ts.ok,ts.error).toBe(ok);expect(pg.ok,pg.error).toBe(ok);
 expect(pg.state).toEqual(JSON.parse(JSON.stringify(ts.state)));if(ok)validateState(ts.state);
 return ts.state;
}
const gods:Setup['characters']=['god-013','god-007','god-003','god-005'];
async function born(characters:Setup['characters']=gods,mode:'team'|'ffa'='team',first=0){
 const setup:Setup={ruleVersion:'web-v0.1.27',mode,seed:42,seats:[0,1,2,3],first,characters,teams:['A','B','A','B']};
 let s=createGame(setup,1000);
 expect(await q('ml_private.create_game($1::jsonb,1000)',JSON.stringify(setup))).toEqual(s);
 while(s.choice?.kind==='god-birth'||s.choice?.kind==='h-birth')s=await run(db,s,{type:'choose',choice:s.choice.id,cell:s.choice.cells![0]});
 return s;
}
const choose=(s:GameState,fields:object)=>run(db,s,{type:'choose',choice:s.choice!.id,...fields});
function clearHands(s:GameState){
 for(const p of s.players){s.deck.push(...p.hand);p.hand=[];p.ap=20;p.cell=['r2c4','r1c3','r2c2','r2c6'][p.seat];}
}
it('038 complete opportunity skip bypasses old resources, guard expiry and does not retroactively clear old marks',async()=>{
 let s=await born();
 s.players[0].hp=1;s.players[0].shield=2;await run(db,s,{type:'skill',kind:'g2-seal'},false);
 s.players[0].hp=1.5;s.stage3!.h!.frozenBy[3]=1;s.stage3!.coffeeUntilStart[3]=1;
 s=await run(db,s,{type:'skill',kind:'g2-seal'});expect(s.choice?.kind).toBe('g2-echo');
 s=await choose(s,{accept:false});
 expect(s.players[0].hp).toBe(0.5);expect(s.players[0].shield).toBe(2);
 await run(db,s,{type:'skill',kind:'g2-seal'},false);
 s=await run(db,s,{type:'end'});
 while(s.choice)s=await run(db,s,{type:'tick'},true,s.choice.deadline);
 expect(s.active).toBe(2);
 expect(s.p4!.g2!.opportunities).toEqual([1,1,1,0]);expect(s.stage3!.starts).toEqual([1,0,1,0]);
 expect(s.p4!.g2!.skip[1]).toBeNull();
});
it('038 one guard protects a distinct allied seat and preserves independent extra shield',async()=>{
 let s=await born();s=await run(db,s,{type:'skill',kind:'g2-guard'});
 expect(s.p4!.g2!.guards[2]).toEqual([{root:1,source:0,until:2}]);
 expect(await q('ml_p4g2.g2_protected($1::jsonb,2,1)',JSON.stringify(s))).toBe(true);
 expect(await q('ml_p4g2.g2_protected($1::jsonb,2,1,true)',JSON.stringify(s))).toBe(false);
 s.p4!.courses[0]='course-008';s.p4!.g2!.fallShield[0]=6;s.p4!.g2!.skip[0]={root:2,source:1,at:2};
 s=await run(db,s,{type:'course',kind:'bath'});
 expect(s.p4!.g2!.fallShield[0]).toBe(6);expect(s.p4!.g2!.skip[0]).toBeNull();
});
it('038 contest pays 2 AP, preserves original ranking groups and moves real hand resources once',async()=>{
 let s=await born(['god-014','character-013','god-005','character-025'],'ffa');clearHands(s);
 give(s,1,'basic-001#01');give(s,3,'basic-005#01');s.random.dice=[6,1,1,6,3,1,1,1,1,2];
 s=await run(db,s,{type:'skill',kind:'g2-xi-contest',targets:[1,2,3]});
 expect(s.players[1].hand).toEqual(['basic-001#01','basic-005#01']);expect(s.players[3].hand).toEqual([]);
 expect(s.players[3].ap).toBe(0);expect(s.players[1].ap).toBe(40);
});
it('038 Strong independent shields block half-points before ordinary and preserve true damage',async()=>{
 const s=await born();s.players[3].shield=1;s.p4!.g2!.fallShield[3]=6;
 const a=await q('ml_p4g2.g2_block($1::jsonb,3,2.5)',JSON.stringify(s));
 expect(a._g2Blocked).toBe(2.5);expect(a.players[3].shield).toBe(1);expect(a.p4.g2.fallShield[3]).toBe(3.5);
 const b=await q('ml_p4g2.g2_block($1::jsonb,3,4)',JSON.stringify(a));
 expect(b._g2Blocked).toBe(4);expect(b.players[3].shield).toBe(0.5);expect(b.p4.g2.fallShield[3]).toBe(0);
 const view=await q('ml_private.public_view($1::jsonb,2)',JSON.stringify(s));
 expect(view.players[3]).toMatchObject({shield:1,fallShield:6,effectiveShield:7});
 expect(view.g2).toEqual(publicView(s,2).g2);
 validateState(s);
});

it('038 Strong real confirmed death queues dice once before terminal checks and preserves both shield layers',async()=>{
 let s=await born(['god-013','god-005','god-003','character-048']);
 s.players[1].hp=1;s.players[3].shield=2;s.random.dice=[6];s.p4!.courses[0]='course-001';
 s=await run(db,s,{type:'course',kind:'execute',target:1});
 expect(s.players[1].godState).toMatchObject({confirmedDeaths:1,settled:[1],snapshots:[{shield:0,fallShield:0}]});
 expect(s.p4!.g2!.fallShield[3]).toBe(6);expect(s.players[3].shield).toBe(2);
});
it('038 Strong marks card identity only on positive loss; another entity of same type on new root fails',async()=>{
 let s=await born(['character-013','god-005','character-025','character-048'],'ffa');clearHands(s);
 s.players[1].cell='r2c3';
 for(const c of ['basic-004#01','basic-004#02'])give(s,0,c);
 s.players[1].ap=0;s.random.dice=[6];
 s=await run(db,s,{type:'play',card:'basic-004#01',targets:[1]});
 expect(s.players[1].hp).toBe(1);
 expect(s.p4!.g2!.memory[1]).toEqual([{identity:'card:basic-004',root:'card:1'}]);
 s=await run(db,s,{type:'play',card:'basic-004#02',targets:[1]});
 expect(s.players[1].hp).toBe(1);
 expect(s.p4!.g2!.memory[1]).toHaveLength(1);
});
it('038 Xi confirms death before public return, hides candidates from other seats and preserves exact birth',async()=>{
 let s=await born(['character-013','god-014','character-025','character-048'],'ffa');
 s.players[1].hp=1;s.p4!.courses[0]='course-001';const b=s.p4!.g2!.births![2];
 const original=s.players[2].cell;s.players[2].cell='r4c2';
 s=await run(db,s,{type:'course',kind:'execute',target:1});
 expect(s.choice?.kind).toBe('g2-xi-return');
 const other=await q('ml_private.public_view($1::jsonb,0)',JSON.stringify(s));
 const actor=await q('ml_private.public_view($1::jsonb,1)',JSON.stringify(s));
 expect(other.choice).not.toHaveProperty('targets');expect(actor.choice.targets).toContain(2);
 await run(db,s,{type:'choose',choice:s.choice!.id,actor:0,targets:[2]},false);
 s=await choose(s,{targets:[2]});expect(s.players[2].cell).toBe(original);expect(s.players[2].cell).toBe(b);
});

// Rooms, fixture clock, and the simulated disabled branch must not outlive a test.
async function withRpcRoom(runRoom:(room:{
 call:(a:number,op:string,body?:object)=>Promise<any>,must:(x:any)=>any,
 roomId:string,code:string,configure:{requestId:string,roomRevision:number,enabled:boolean},
 start:()=>Promise<any>,
})=>Promise<void>){
 const people=Array.from({length:5},(_,i)=>({name:'SqlG2'+i,token:(300+i).toString(16).padStart(64,'0'),epoch:1}));
 await db.exec("begin;create or replace function ml_private.now_ms() returns bigint language sql as 'select 1000::bigint'");
 try{
  async function rpc(a:number,op:string,fields:object={}){
   await db.exec('set role anon');
   try{return await q('public.'+(a===4?'ml_watch':'ml_room')+'($1::jsonb)',JSON.stringify({...people[a],op,...fields}));}
   finally{await db.exec('reset role');}
  }
  const must=(x:any)=>{expect(x.ok,x.error).toBe(true);return x.snapshot;};
  const {roomId,code}=must(await rpc(0,'create',{requestId:'create'}));
  const call=(a:number,op:string,body:object={})=>rpc(a,op,{roomId,...body});
  for(let a=1;a<4;a++)must(await call(a,'join',{code,requestId:'join'}));
  const initial=must(await call(0,'view'));
  expect(initial.godsEnabled).toBe(false);
  const configure={requestId:'enable-g2',roomRevision:initial.roomRevision,enabled:true};
  const start=async()=>{
   for(let a=0;a<4;a++){
    const snap=must(await call(a,'view'));
    must(await call(a,'ready',{roomRevision:snap.roomRevision,ready:true,requestId:'ready'}));
   }
   const ready=must(await call(0,'view'));
   return must(await call(0,'start',{roomRevision:ready.roomRevision,requestId:'start'}));
  };
  await runRoom({call,must,roomId,code,configure,start});
 }finally{await db.exec('rollback;');}
}

it('038 forced-disabled isolated gate rejects readiness and anon opt-in without changing the actual active default',async()=>{
 expect(await q('ml_p4g2.g2_authority_complete()')).toBe(true);
 await withRpcRoom(async({call,must,configure})=>{
  await db.exec("create or replace function ml_p4g2.g2_authority_complete() returns boolean language sql immutable set search_path=pg_catalog as 'select false'");
  const inactive=await q('public.ml_health()');
  expect(inactive).toMatchObject({ok:false,engineRevision:38,p4G1Ready:true,p4G2Ready:false,ruleVersion:'web-v0.1.27',godDefinitions:8});
  expect(historicalDatabaseReady(inactive)).toBe(false); // same gate used by the HTTP /ready handler
  expect((await call(0,'configure-gods',configure)).ok).toBe(false);
  expect(must(await call(0,'view')).godsEnabled).toBe(false);
 });
 expect(await q('ml_p4g2.g2_authority_complete()')).toBe(true);
 expect(historicalDatabaseReady(await q('public.ml_health()'))).toBe(true);
},120000);

it('038 actually active migration retains v25 for ordinary rooms under the real anon RPC',async()=>{
 const active=await q('public.ml_health()');
 expect(active).toMatchObject({ok:true,engineRevision:38,p4G1Ready:true,p4G2Ready:true,ruleVersion:'web-v0.1.27',godDefinitions:8});
 expect(historicalDatabaseReady(active)).toBe(true);
 await withRpcRoom(async({start,roomId})=>{
  const draft=await start();expect(draft.godsEnabled).toBe(false);
  expect(draft.draft.catalogVersion).toBe('web-v0.1.25');
  const raw=await q("(select draft from ml_private.rooms where id=$1::uuid)",roomId);
  expect(Object.values(raw.pools).flat().every(id=>typeof id==='string'&&!id.startsWith('god-'))).toBe(true);
 });
},120000);

it('038 active migration uses v27 only after explicit host opt-in, real anon draft and private offer',async()=>{
 expect(await q("has_function_privilege('anon','ml_p4g2.g2_skill(jsonb,jsonb)','execute')")).toBe(false);
 await withRpcRoom(async({call,must,roomId,code,configure,start})=>{
  const cfg={...configure,requestId:'enable-g2-fixture'};
  expect((await call(1,'configure-gods',cfg)).ok).toBe(false);
  expect((await call(0,'configure-gods',{...cfg,requestId:'bad',enabled:'true'})).ok).toBe(false);
  const updated=must(await call(0,'configure-gods',cfg));
  expect(updated.godsEnabled).toBe(true);
  expect(await call(0,'configure-gods',cfg)).toMatchObject({ok:true,duplicate:true});
  const draft=await start();
  expect(draft.draft.catalogVersion).toBe('web-v0.1.27');
  const raw=await q("(select draft from ml_private.rooms where id=$1::uuid)",roomId);
  expect(raw.random.secure).toBe(true);
  expect(Object.values(raw.pools).flat()).toEqual(expect.arrayContaining(['god-005','god-007','god-013','god-014']));
  const spectator=must(await call(4,'join',{code,requestId:'watch'}));
  expect(spectator.draft.offer).not.toHaveProperty('candidates');
  const seat=draft.draft.offer.actor;
  const seatView=must(await call(seat,'view'));
  const pick={matchId:draft.matchId,offer:seatView.draft.offer.id,revision:seatView.draft.revision,character:seatView.draft.offer.candidates[0],requestId:'pick'};
  expect((await call((seat+1)%4,'draft-pick',pick)).ok).toBe(false);
  expect((await call(seat,'draft-pick',{...pick,enabled:true})).ok).toBe(false);
  must(await call(seat,'draft-pick',pick));
  expect(await call(seat,'draft-pick',pick)).toMatchObject({ok:true,duplicate:true});
 });
},120000);

it('038 repeat install is deterministic, read-only gates pass and 037 live graph fingerprints are unchanged',async()=>{
 const digest=()=>q("(select md5(string_agg(pg_get_functiondef(p.oid),':' order by p.oid)) from pg_proc p where pronamespace='ml_p4g1'::regnamespace)");
 const before=await digest(),migration=await readFile('database/migrations/038_p4_g2.sql','utf8');
 await expect(db.exec('begin;'+migration+';select 1/0;commit;')).rejects.toThrow(/division by zero/);
 await db.exec('rollback;');
 expect(await digest()).toBe(before);
 await db.exec(migration);expect(await digest()).toBe(before);
 const results=await db.exec(await readFile('database/verify-p4-g2.sql','utf8'));
 const assertions=results.flatMap(res=>Object.entries(res.rows[0] as object).filter(([key])=>key.endsWith('_must_be_true')));
 expect(assertions).toHaveLength(6);for(const [k,v] of assertions)expect(v,k).toBe(true);
},120000);
