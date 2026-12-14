import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {afterAll,expect,it} from 'vitest';
import {database} from '../p2/database';
import {databaseReady} from '../../packages/online/src/version';

const db=await database(undefined,39);
afterAll(()=>db.close());
const q=async (sql:string,...args:unknown[])=>(await db.query<{v:any}>('select '+sql+' v',args)).rows[0].v;
const digest=(x:string|Buffer)=>createHash('sha256').update(x).digest('hex');
const migration=await readFile('database/migrations/040_p4_g4.sql','utf8');
const oldGraph=()=>q("(select md5(string_agg(pg_get_functiondef(p.oid),':' order by p.oid)) from pg_proc p where pronamespace='ml_p4g3'::regnamespace)");
let counter=0;

it('040 refuses a partial 039, rolls back atomically, and loads twice without touching any saved prior function or state',async()=>{
 expect(digest(await readFile('database/migrations/037_p4_g1.sql'))).toBe('4481e2f526a63f650a3e1efbe955b3b0f651c2078acad1c5bbe9dea95d1d5414');
 expect(digest(await readFile('database/migrations/038_p4_g2.sql'))).toBe('862517f27e0183c419e5df784681a4fc741d64ee193849dd63fabb53592beee8');
 expect(digest(await readFile('database/migrations/039_p4_g3.sql'))).toBe('311b36458e11a5339d8737f63ebf9bbb34d5f652f71949aeb1522d6c5bb6ab8f');
 const before=await oldGraph();
 const versions=['web-v0.1.25','web-v0.1.26','web-v0.1.27','web-v0.1.28'];
 const cast=async(s:any,cmd:object)=>q('ml_private.dispatch($1::jsonb,$2::jsonb,$3)',JSON.stringify(s),JSON.stringify({
  id:'older-replay-'+counter,actor:s.choice?.actor??s.active,revision:s.revision,...cmd}),s.time+1);
 const samples=[];
 for(let i=0;i<versions.length;i++){
  const setup={ruleVersion:versions[i],mode:'ffa',seed:42,seats:[0,1,2,3],first:0,
   characters:i===3?['god-001','god-002','god-012','god-015']:i===2?['god-005','god-007','god-013','god-014']:i===1?['god-003','god-006','god-009','god-010']:
    ['character-013','character-025','character-048','character-035']};
  let state=await q('ml_private.create_game($1::jsonb,1000)',JSON.stringify(setup));
  while(state.choice?.kind==='god-birth'||state.choice?.kind==='h-birth'){
   ++counter;const selected=await cast(state,{type:'choose',choice:state.choice.id,cell:state.choice.cells[0]});
   expect(selected.ok,selected.error).toBe(true);state=selected.state;
  }
  const cmd={type:'end'};++counter;
  const next=await cast(state,cmd);
  expect(next.ok,next.error).toBe(true);
  samples.push({setup,state,expected:next,counter,view:await q('ml_private.public_view($1::jsonb,0)',JSON.stringify(state))});
 }
 await db.exec("begin;create or replace function ml_p4g3.g3_authority_complete() returns boolean language sql immutable set search_path=pg_catalog as 'select false';");
 try{await expect(db.exec(migration)).rejects.toThrow(/Apply complete 039/);}finally{await db.exec('rollback;');}
 expect(await q("to_regnamespace('ml_p4g4')")).toBeNull();
 expect(await oldGraph()).toBe(before);
 await expect(db.exec('begin;'+migration+';select 1/0;commit;')).rejects.toThrow(/division by zero/);await db.exec('rollback;');
 expect(await q("to_regnamespace('ml_p4g4')")).toBeNull();expect(await oldGraph()).toBe(before);
 for(let run=0;run<2;run++)await db.exec(migration);
 expect(await oldGraph()).toBe(before);
 for(const x of samples){
  counter=x.counter;
  expect(await cast(x.state,{type:'end'})).toEqual(x.expected);
  expect(await q('ml_private.public_view($1::jsonb,0)',JSON.stringify(x.state))).toEqual(x.view);
  expect(x.expected.state.p4.g4).toBeUndefined();
 }
 const rows=(await db.exec(await readFile('database/verify-p4-g4.sql','utf8'))).flatMap(x=>x.rows);
 const assertions=rows.flatMap(row=>Object.entries(row as object).filter(([k])=>k.endsWith('_must_be_true')));
 expect(assertions).toHaveLength(6);for(const [key,value]of assertions)expect(value,key).toBe(true);
 expect(rows.find(row=>Object.hasOwn(row as object,'rollout_enabled'))).toHaveProperty('rollout_enabled',true);
 const health=await q('public.ml_health()');
 expect(health).toMatchObject({ok:true,p4G1Ready:true,p4G2Ready:true,p4G3Ready:true,p4G4Ready:true,
  engineRevision:40,ruleVersion:'web-v0.1.29',godDefinitions:16,godCatalogDefinitions:16,cardInstances:191});
 expect(databaseReady(health)).toBe(true);
},120000);

const roster=['god-003','god-006','god-009','god-010','god-005','god-007','god-013','god-014','god-001','god-002','god-012','god-015','god-004','god-008','god-011','god-016'];
const must=(x:any)=>{expect(x.ok,x.error).toBe(true);return x.snapshot;};
async function rpc(a:number,tag:string,op:string,fields:object={}){
 await db.exec('set role anon');
 try{return await q('public.'+(a===4?'ml_watch':'ml_room')+'($1::jsonb)',JSON.stringify({
  name:'G4'+tag+a,token:(1000+tag.charCodeAt(0)*10+a).toString(16).padStart(64,'0'),epoch:1,op,...fields}));}
 finally{await db.exec('reset role');}
}
async function inRoom(tag:string,run:(r:{
 roomId:string,code:string,call:(a:number,op:string,fields?:object)=>Promise<any>,
 configure:object,start:()=>Promise<any>,
})=>Promise<void>){
 await db.exec("begin;create or replace function ml_private.now_ms() returns bigint language sql as 'select 1000::bigint'");
 try{
  const {roomId,code}=must(await rpc(0,tag,'create',{requestId:'create'}));
  const call=(a:number,op:string,body:object={})=>rpc(a,tag,op,{roomId,...body});
  for(let a=1;a<4;a++)must(await call(a,'join',{requestId:'join',code}));
  const initial=must(await call(0,'view'));
  expect(initial.godsEnabled).toBe(false);
  const configure={requestId:'g4-opt',roomRevision:initial.roomRevision,enabled:true};
  const start=async()=>{
   for(let a=0;a<4;a++){
    const view=must(await call(a,'view'));
    must(await call(a,'ready',{requestId:'ready',ready:true,roomRevision:view.roomRevision}));
   }
   const ready=must(await call(0,'view'));
   return must(await call(0,'start',{requestId:'start',roomRevision:ready.roomRevision}));
  };
  await run({roomId,code,call,configure,start});
 }finally{await db.exec('rollback;');}
}

it('040 active candidate forced-disabled rollback seam blocks anonymous opt-in; ordinary v25 starts',async()=>{
 expect(await q("ml_p4g4.g4_authority_complete()")).toBe(true);
 await inRoom('X',async({call,configure,start})=>{
  await db.exec("create or replace function ml_p4g4.g4_authority_complete() returns boolean language sql immutable set search_path=pg_catalog as 'select false'");
  const inactive=await q('public.ml_health()');
  expect(inactive).toMatchObject({ok:false,engineRevision:40,p4G3Ready:true,p4G4Ready:false,godDefinitions:16,godCatalogDefinitions:16});
  expect(databaseReady(inactive)).toBe(false);
  expect((await call(0,'configure-gods',configure)).ok).toBe(false);
  expect(must(await call(0,'view')).godsEnabled).toBe(false);
  expect(await start()).toMatchObject({godsEnabled:false,draft:{catalogVersion:'web-v0.1.25'}});
 });
 expect(databaseReady(await q('public.ml_health()'))).toBe(true);
},120000);

it('040 real anon rooms still use v25 and ordinary pools unless the host explicitly opts in',async()=>{
 await inRoom('Z',async({start,roomId})=>{
  expect(await start()).toMatchObject({godsEnabled:false,draft:{catalogVersion:'web-v0.1.25'}});
  const raw=await q("(select draft from ml_private.rooms where id=$1)",roomId);
  expect(Object.values(raw.pools).flat().every(id=>typeof id==='string'&&!id.startsWith('god-'))).toBe(true);
 });
},120000);

it('040 actual active candidate real anon v29 all 16, secure private offers and ordinary HP effect',async()=>{
 await inRoom('Y',async({call,configure,start,roomId,code})=>{
  const active=await q('public.ml_health()');
  expect(active).toMatchObject({p4G4Ready:true,ok:true,godDefinitions:16,godCatalogDefinitions:16});
  expect(databaseReady(active)).toBe(true);
  expect((await call(1,'configure-gods',configure)).ok).toBe(false);
  expect((await call(0,'configure-gods',{...configure,enabled:'true'})).ok).toBe(false);
  expect(must(await call(0,'configure-gods',configure)).godsEnabled).toBe(true);
  expect(await call(0,'configure-gods',configure)).toMatchObject({ok:true,duplicate:true});
  const draft=await start();
  expect(draft).toMatchObject({godsEnabled:true,draft:{catalogVersion:'web-v0.1.29'}});
  const raw=await q("(select draft from ml_private.rooms where id=$1)",roomId);
  expect(raw.random.secure).toBe(true);
  expect([...new Set(Object.values(raw.pools).flat().filter((x:any)=>x.startsWith('god-')))].sort()).toEqual(roster.slice().sort());
  const spectator=must(await call(4,'join',{requestId:'watch',code}));
  expect(spectator.draft.offer).not.toHaveProperty('candidates');
  for(let i=0;i<8;i++){
   const view=must(await call(0,'view'));const seat=view.draft.offer.actor;
   const current=must(await call(seat,'view'));
   if(i===0){
    expect(must(await call((seat+1)%4,'view')).draft.offer).not.toHaveProperty('candidates');
    const pick={matchId:draft.matchId,offer:current.draft.offer.id,revision:current.draft.revision,
     character:current.draft.offer.candidates[0],requestId:'pick-0'};
    expect((await call((seat+1)%4,'draft-pick',pick)).ok).toBe(false);
    expect((await call(seat,'draft-pick',{...pick,highest:true})).ok).toBe(false);
   }
   const pick={matchId:draft.matchId,offer:current.draft.offer.id,revision:current.draft.revision,
    character:i<4?current.draft.offer.candidates[0]:'none',requestId:'pick-'+i};
   must(await call(seat,'draft-pick',pick));
   expect(await call(seat,'draft-pick',pick)).toMatchObject({ok:true,duplicate:true});
  }
  const readState=()=>q("(select game from ml_private.rooms where id=$1)",roomId);
  expect(await readState()).toMatchObject({version:'web-v0.1.29',p4:{g4:{zeros:[],actionTurn:null}}});
  // This fixture seeds a legal midgame for real RPC identity / effect tests,
  // without touching the completed secure live-draft or public configuration.
  let s=await q('ml_private.create_game($1::jsonb,1000)',JSON.stringify({ruleVersion:'web-v0.1.29',mode:'ffa',seed:42,seats:[0,1,2,3],first:0,
   characters:['god-008','character-048','god-004','character-025']}));
  for(let i=0;s.choice&&i<24;i++){
   const c=s.choice;const choose=c.kind==='god-birth'||c.kind==='h-birth';
   const step=await q('ml_private.dispatch($1::jsonb,$2::jsonb,$3)',JSON.stringify(s),JSON.stringify({id:'g4-seed-'+i,
    actor:c.actor,revision:s.revision,...(choose?{type:'choose',choice:c.id,cell:c.cells[0]}:{type:'tick'})}),choose?s.time+1:c.deadline);
   expect(step.ok,step.error).toBe(true);s=step.state;
  }
  expect(s.phase).toBe('action');expect(s.active).toBe(0);
  s.players[0].hp=2;s.p4.g4.roles[0].howl=3;
  const n=s.time+1;expect(Number.isSafeInteger(n)).toBe(true);
  await db.query('update ml_private.rooms set game=$2::jsonb where id=$1',[roomId,JSON.stringify(s)]);
  await db.exec("create or replace function ml_private.now_ms() returns bigint language sql as 'select "+n+"::bigint'");
  const body={matchId:draft.matchId,revision:s.revision,requestId:'real-howl-heal',intent:{type:'skill',kind:'g4-howl-heal'}};
  const vis=must(await call(0,'view')).game;
  expect(vis.actions.stage4.g4.howl).toMatchObject({healAvailable:true});
  const watch=must(await call(4,'view')).game;
  expect(watch.g4).toMatchObject({howl:[3,null,null,null],dying:[],board:{tokens:[]}});
  for(const k of ['zeros','extraReturn','roles','actionTurn','serial'])expect(watch.g4).not.toHaveProperty(k);
  for(const [i,extra] of [{cost:0},{target:2},{card:s.players[0].hand[0]},{raw:6},{uncapped:true}].entries()){
   expect((await call(0,'game',{...body,requestId:'forged-'+i,intent:{...body.intent,...extra}})).ok).toBe(false);
  }
  expect((await call(1,'game',body)).ok).toBe(false);
  expect(await readState()).toEqual(s);
  must(await call(0,'game',body));
  const result=await readState();
  expect(result.players[0].hp).toBe(3);
  expect(result.p4.g4.roles[0].howl).toBe(0);
  expect(await call(0,'game',body)).toMatchObject({ok:true,duplicate:true});
  expect(await readState()).toEqual(result);
 });
 expect(databaseReady(await q('public.ml_health()'))).toBe(true);
},120000);

it('040 canonical real anon watch preserves v29 public draft without private candidate access on resume',async()=>{
 await inRoom('W',async({call,configure,start,code})=>{
  must(await call(0,'configure-gods',configure));
  const draft=await start();
  const joined=must(await call(4,'join',{requestId:'watch',code}));
  expect(joined).toMatchObject({role:'spectator',seat:null,godsEnabled:true,matchId:draft.matchId,draft:{catalogVersion:'web-v0.1.29'}});
  expect(joined.draft.offer).not.toHaveProperty('candidates');
  await call(4,'offline');
  const resumed=must(await call(4,'resume'));
  expect(resumed.epoch).toBeGreaterThan(joined.epoch);
  expect(resumed.memberId).toBe(joined.memberId);
  expect((await call(4,'view',{epoch:joined.epoch})).ok).toBe(false);
  const viewed=must(await call(4,'view',{epoch:resumed.epoch}));
  expect(viewed.draft).toEqual(joined.draft);
  expect(viewed.draft.offer).not.toHaveProperty('candidates');
 });
},120000);

it('040 real anon reconnect preserves v29 draft offer, rejects a stale connection and repeats a receipt once',async()=>{
 await inRoom('R',async({call,configure,start,roomId})=>{
  must(await call(0,'configure-gods',configure));
  const draft=await start();
  const seat=draft.draft.offer.actor;
  const before=must(await call(seat,'view'));
  must(await call(seat,'offline'));
  const resumed=must(await call(seat,'resume'));
  expect(resumed.memberId).toBe(before.memberId);
  expect(resumed.epoch).toBeGreaterThan(before.epoch);
  expect(resumed.draft.offer).toEqual(before.draft.offer);
  const pick={matchId:draft.matchId,offer:resumed.draft.offer.id,revision:resumed.draft.revision,
   character:resumed.draft.offer.candidates[0],requestId:'resume-pick'};
  expect((await call(seat,'draft-pick',{...pick,epoch:before.epoch})).ok).toBe(false);
  must(await call(seat,'draft-pick',{...pick,epoch:resumed.epoch}));
  const stored=()=>q("(select draft from ml_private.rooms where id=$1)",roomId);
  const after=await stored();
  expect(await call(seat,'draft-pick',{...pick,epoch:resumed.epoch})).toMatchObject({ok:true,duplicate:true});
  expect(await stored()).toEqual(after);
 });
},120000);
