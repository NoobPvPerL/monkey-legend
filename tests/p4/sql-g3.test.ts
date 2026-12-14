import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {afterAll,expect,it} from 'vitest';
import {database} from '../p2/database';
import {databaseReady} from '../../packages/online/src/version';
const historicalDatabaseReady=(health:unknown)=>databaseReady(health,{ruleVersion:'web-v0.1.28',engineRevision:39,stage4:true});

const db=await database(undefined,38);
afterAll(()=>db.close());
const q=async (sql:string,...args:unknown[])=>(await db.query<{v:any}>('select '+sql+' v',args)).rows[0].v;
const digest=(x:string|Buffer)=>createHash('sha256').update(x).digest('hex');
const migration=await readFile('database/migrations/039_p4_g3.sql','utf8');
const oldGraph=()=>q("(select md5(string_agg(pg_get_functiondef(p.oid),':' order by p.oid)) from pg_proc p where pronamespace='ml_p4g2'::regnamespace)");
let counter=0;

it('039 refuses a partial 038, rolls back atomically, and loads twice without touching any saved prior function or state',async()=>{
 expect(digest(await readFile('database/migrations/037_p4_g1.sql'))).toBe('4481e2f526a63f650a3e1efbe955b3b0f651c2078acad1c5bbe9dea95d1d5414');
 expect(digest(await readFile('database/migrations/038_p4_g2.sql'))).toBe('862517f27e0183c419e5df784681a4fc741d64ee193849dd63fabb53592beee8');
 const before=await oldGraph();
 const versions=['web-v0.1.25','web-v0.1.26','web-v0.1.27'];
 const cast=async(s:any,cmd:object)=>q('ml_private.dispatch($1::jsonb,$2::jsonb,$3)',JSON.stringify(s),JSON.stringify({
  id:'older-replay-'+counter,actor:s.choice?.actor??s.active,revision:s.revision,...cmd}),s.time+1);
 const samples=[];
 for(let i=0;i<versions.length;i++){
  const setup={ruleVersion:versions[i],mode:'ffa',seed:42,seats:[0,1,2,3],first:0,
   characters:i===2?['god-005','god-007','god-013','god-014']:i===1?['god-003','god-006','god-009','god-010']:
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
 await db.exec("begin;create or replace function ml_p4g2.g2_authority_complete() returns boolean language sql immutable set search_path=pg_catalog as 'select false';");
 try{await expect(db.exec(migration)).rejects.toThrow(/Apply complete 038/);}finally{await db.exec('rollback;');}
 expect(await q("to_regnamespace('ml_p4g3')")).toBeNull();
 expect(await oldGraph()).toBe(before);
 await expect(db.exec('begin;'+migration+';select 1/0;commit;')).rejects.toThrow(/division by zero/);await db.exec('rollback;');
 expect(await q("to_regnamespace('ml_p4g3')")).toBeNull();expect(await oldGraph()).toBe(before);
 for(let run=0;run<2;run++)await db.exec(migration);
 expect(await oldGraph()).toBe(before);
 for(const x of samples){
  counter=x.counter;
  expect(await cast(x.state,{type:'end'})).toEqual(x.expected);
  expect(await q('ml_private.public_view($1::jsonb,0)',JSON.stringify(x.state))).toEqual(x.view);
  expect(x.expected.state.p4.g3).toBeUndefined();
 }
 const rows=(await db.exec(await readFile('database/verify-p4-g3.sql','utf8'))).flatMap(x=>x.rows);
 const assertions=rows.flatMap(row=>Object.entries(row as object).filter(([k])=>k.endsWith('_must_be_true')));
 expect(assertions).toHaveLength(6);for(const [key,value]of assertions)expect(value,key).toBe(true);
 const health=await q('public.ml_health()');
 expect(health).toMatchObject({ok:true,p4G1Ready:true,p4G2Ready:true,p4G3Ready:true,
  engineRevision:39,ruleVersion:'web-v0.1.28',godDefinitions:12,godCatalogDefinitions:16,cardInstances:191});
 expect(historicalDatabaseReady(health)).toBe(true);
},120000);

const roster=['god-003','god-006','god-009','god-010','god-005','god-007','god-013','god-014','god-001','god-002','god-012','god-015'];
const must=(x:any)=>{expect(x.ok,x.error).toBe(true);return x.snapshot;};
async function rpc(a:number,tag:string,op:string,fields:object={}){
 await db.exec('set role anon');
 try{return await q('public.'+(a===4?'ml_watch':'ml_room')+'($1::jsonb)',JSON.stringify({
  name:'G3'+tag+a,token:(1000+tag.charCodeAt(0)*10+a).toString(16).padStart(64,'0'),epoch:1,op,...fields}));}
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
  const configure={requestId:'g3-opt',roomRevision:initial.roomRevision,enabled:true};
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

it('039 temporarily failcloses an otherwise active candidate and rejects real anon opt-in',async()=>{
 expect(await q('ml_p4g3.g3_authority_complete()')).toBe(true);
 await inRoom('X',async({call,configure,start})=>{
  await db.exec("create or replace function ml_p4g3.g3_authority_complete() returns boolean language sql immutable set search_path=pg_catalog as 'select false'");
  const inactive=await q('public.ml_health()');
  expect(inactive).toMatchObject({ok:false,engineRevision:39,p4G2Ready:true,p4G3Ready:false,godDefinitions:12,godCatalogDefinitions:16});
  expect(historicalDatabaseReady(inactive)).toBe(false);
  expect((await call(0,'configure-gods',configure)).ok).toBe(false);
  expect(must(await call(0,'view')).godsEnabled).toBe(false);
  expect(await start()).toMatchObject({godsEnabled:false,draft:{catalogVersion:'web-v0.1.25'}});
 });
 expect(await q('ml_p4g3.g3_authority_complete()')).toBe(true);
 expect(historicalDatabaseReady(await q('public.ml_health()'))).toBe(true);
},120000);

it('039 real anon rooms still use v25 and ordinary pools unless the host explicitly opts in',async()=>{
 await inRoom('Z',async({start,roomId})=>{
  expect(await start()).toMatchObject({godsEnabled:false,draft:{catalogVersion:'web-v0.1.25'}});
  const raw=await q("(select draft from ml_private.rooms where id=$1)",roomId);
  expect(Object.values(raw.pools).flat().every(id=>typeof id==='string'&&!id.startsWith('god-'))).toBe(true);
 });
},120000);

it('039 active anon v28 has exactly 12 playable gods, secure actor-only offers and v28 command routing',async()=>{
 await inRoom('Y',async({call,configure,start,roomId,code})=>{
  expect((await call(1,'configure-gods',configure)).ok).toBe(false);
  expect((await call(0,'configure-gods',{...configure,enabled:'true'})).ok).toBe(false);
  expect(must(await call(0,'configure-gods',configure)).godsEnabled).toBe(true);
  expect(await call(0,'configure-gods',configure)).toMatchObject({ok:true,duplicate:true});
  const draft=await start();
  expect(draft).toMatchObject({godsEnabled:true,draft:{catalogVersion:'web-v0.1.28'}});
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
  expect(await readState()).toMatchObject({version:'web-v0.1.28',p4:{g3:{flooded:false,jerryBackdrop:false}}});
  // Server-created deterministic fixture includes Jerry with a straight-line opponent.
  // The registered public seats, tokens, and completed v28 room above remain real.
  let s=await q('ml_private.create_game($1::jsonb,1000)',JSON.stringify({ruleVersion:'web-v0.1.28',mode:'ffa',seed:42,seats:[0,1,2,3],first:0,
   characters:['god-002','character-048','god-015','character-025']}));
  for(let i=0;s.choice&&i<24;i++){
   const c=s.choice;const choose=c.kind==='god-birth'||c.kind==='h-birth';
   const step=await q('ml_private.dispatch($1::jsonb,$2::jsonb,$3)',JSON.stringify(s),JSON.stringify({id:'g3-seed-'+i,
    actor:c.actor,revision:s.revision,...(choose?{type:'choose',choice:c.id,cell:c.cells[0]}:{type:'tick'})}),choose?s.time+1:c.deadline);
   expect(step.ok,step.error).toBe(true);s=step.state;
  }
  expect(s.phase).toBe('action');expect(s.active).toBe(0);
  s.players.forEach((p:any,i:number)=>p.cell=['r1c1','r1c7','r3c8','r4c2'][i]);
  const card=s.players[0].hand[0],hp=s.players[1].hp,n=s.time+1;
  expect(Number.isSafeInteger(n)).toBe(true);
  await db.query('update ml_private.rooms set game=$2::jsonb where id=$1',[roomId,JSON.stringify(s)]);
  await db.exec("create or replace function ml_private.now_ms() returns bigint language sql as 'select "+n+"::bigint'");
  const body={matchId:draft.matchId,revision:s.revision,requestId:'real-bad-luck',intent:{type:'skill',kind:'g3-bad-luck',card}};
  const vis=must(await call(0,'view')).game;
  expect(vis.actions.stage4.g3BadLuck).toMatchObject({available:true,targets:[1]});
  expect(must(await call(4,'view')).game).not.toHaveProperty('p4.g3');
  for(const [i,extra] of [{raw:6},{target:2},{highest:true},{waterOnly:true},{sixBA:true}].entries()){
   expect((await call(0,'game',{...body,requestId:'inject-'+i,intent:{...body.intent,...extra}})).ok).toBe(false);
  }
  expect(await readState()).toEqual(s);
  must(await call(0,'game',body));
  const result=await readState();
  expect(result.players[1].hp).toBe(hp-1);
  expect(result.discard).toContain(card);
  expect(await call(0,'game',body)).toMatchObject({ok:true,duplicate:true});
  expect(await readState()).toEqual(result);
 });
},120000);
