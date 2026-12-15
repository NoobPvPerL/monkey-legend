import {afterAll,expect,it} from 'vitest';
import {readFile} from 'node:fs/promises';
import {database} from './database';
import {createGame,dispatch,publicView} from '../../packages/game-core/src/index';
import {createStage3Draft} from '../../packages/game-core/src/draft';
import {databaseReady as currentDatabaseReady} from '../../packages/online/src/version';
// Frozen P3 v20 readiness remains explicit even when the application default advances.
const databaseReady=(h:unknown)=>currentDatabaseReady(h,{ruleVersion:'web-v0.1.20',engineRevision:31,stage4:true});
import {dwFixture} from './p3-dadiwen-fixture';
import {commandSchema} from '../../packages/online/src/protocol';
const db=await database(undefined,30);afterAll(()=>db.close());
const q=async(sql:string,args:unknown[]=[])=>((await db.query<{v:any}>(sql,args)).rows[0].v);
const sql=await readFile('database/migrations/031_p3_dadiwen.sql','utf8');
const atomic=(body:string)=>`DO $dw_outer$BEGIN EXECUTE $dw_body$${body}$dw_body$;END $dw_outer$;`;
const people=Array.from({length:4},(_,a)=>({name:'大帝汶审核'+a,token:String(a+1).repeat(64),epoch:1}));
const call=(a:number,op:string,extra={})=>q('select public.ml_room($1::jsonb) v',[JSON.stringify({...people[a],op,...extra})]);
let roomId:string,matchId:string;
it('030→031 is atomic/repeatable and retains old room/draft/credentials/receipts/catalogs byte-for-byte',async()=>{
 await db.exec("create or replace function ml_private.now_ms() returns bigint language sql as 'select 1000::bigint';");
 const first=await call(0,'create',{requestId:'dw-create'});expect(first.ok).toBe(true);roomId=first.snapshot.roomId;
 for(let a=1;a<4;a++)expect((await call(a,'join',{requestId:'dw-join',code:first.snapshot.code})).ok).toBe(true);
 for(let a=0;a<4;a++){const v=(await call(a,'view',{roomId})).snapshot;expect((await call(a,'ready',{roomId,requestId:'dw-ready',roomRevision:v.roomRevision,ready:true})).ok).toBe(true);}
 const v=(await call(0,'view',{roomId})).snapshot;const started=await call(0,'start',{roomId,requestId:'dw-start',roomRevision:v.roomRevision});expect(started.ok).toBe(true);matchId=started.snapshot.matchId;
 const before=await q('select to_jsonb(r) v from ml_private.rooms r where id=$1',[roomId]);expect(before.draft.catalogVersion).toBe('web-v0.1.19');
 const profiles=await db.query('select key,value from ml_private.catalog order by key'),intakes=await db.query('select * from ml_private.intakes order by token_hash,request_id');
 await expect(db.query(atomic(sql+'\nselect 1/0;'))).rejects.toThrow('division by zero');expect((await q('select public.ml_health() v')).engineRevision).toBe(30);expect(await q("select count(*)::int v from ml_private.catalog where key='ruleset:web-v0.1.20'")).toBe(0);
 await db.query(atomic(sql));await db.query(atomic(sql));expect(databaseReady(await q('select public.ml_health() v'))).toBe(true);
 expect(await q('select to_jsonb(r) v from ml_private.rooms r where id=$1',[roomId])).toEqual(before);expect(await db.query("select key,value from ml_private.catalog where key<>'ruleset:web-v0.1.20' order by key")).toEqual(profiles);expect(await db.query('select * from ml_private.intakes order by token_hash,request_id')).toEqual(intakes);
 for(let i=0;i<4;i++){const d=await q('select draft v from ml_private.rooms where id=$1',[roomId]);expect((await call(d.offer.actor,'draft-pick',{roomId,requestId:'dw-old-pick-'+i,matchId,revision:d.revision,offer:d.offer.id,character:d.offer.candidates[0]})).ok).toBe(true);}
 expect((await call(0,'view',{roomId})).snapshot.game.version).toBe('web-v0.1.19');
},60000);
it('v20 readiness requires Dadiwen functions/catalog flag and denies private access to public roles',async()=>{
 const health=await q('select public.ml_health() v');for(const flag of ['dadiwenReady','batchHReady','batchGReady','batchFReady','batchEReady','batchDReady','batchCReady'])expect(databaseReady({...health,[flag]:false}),flag).toBe(false);
 await db.exec('begin;drop function ml_private.p3dw_choose(jsonb,jsonb,double precision,boolean);');try{expect(databaseReady(await q('select public.ml_health() v'))).toBe(false);}finally{await db.exec('rollback;');}
 await db.exec("begin;update ml_private.catalog set value=jsonb_set(value,'{p3,dadiwen}','false') where key='ruleset:web-v0.1.20';");try{await expect(db.query(atomic(sql))).rejects.toThrow('Dadiwen catalog conflict');}finally{await db.exec('rollback;');}
 for(const role of ['anon','authenticated']){await db.exec('set role '+role);await expect(db.query('select ml_private.p3dw_strong($1::jsonb,0,1)',[JSON.stringify(dwFixture())])).rejects.toThrow('permission denied');await db.exec('reset role');}
});
it('authenticated Yuwen click validates actor, choice, payload, idempotence, privacy and timeout',async()=>{
 let s=dwFixture(['character-052','character-008','character-048','character-025']);s.players.forEach((p,a)=>p.cell=['r1c2','r1c3','r2c2','r2c3'][a]);s=dispatch(s,{id:'dw-prepare',revision:s.revision,actor:0,type:'skill',kind:'magma'},1001).state;expect(s.choice?.kind).toBe('dadiwen-ap');
 await db.query('update ml_private.rooms set game=$2::jsonb where id=$1',[roomId,JSON.stringify(s)]);await db.exec("create or replace function ml_private.now_ms() returns bigint language sql as 'select 1002::bigint';");
 const body={roomId,matchId,revision:s.revision,requestId:'dw-accept',intent:{type:'choose',choice:s.choice!.id,accept:true}};
 expect((await call(0,'game',{...body,requestId:'dw-wrong'})).ok).toBe(false);
 for(const field of ['ap','gain','actor','state','cost']){const packet={op:'game',...body,intent:{...body.intent,[field]:2}};expect(commandSchema.safeParse(packet).success).toBe(false);expect((await call(1,'game',{...packet,requestId:'dw-forged-'+field})).ok).toBe(false);}
 const accepted=await call(1,'game',body);expect(accepted.ok,accepted.error).toBe(true);expect(accepted.snapshot.game.players[1].ap).toBe(s.players[1].ap+2);expect((await call(1,'game',body)).duplicate).toBe(true);expect((await call(1,'game',{...body,requestId:'dw-stale'})).ok).toBe(false);
 const peer=(await call(0,'view',{roomId})).snapshot.game;expect(peer.players[1]).not.toHaveProperty('hand');expect(peer).not.toHaveProperty('random');expect(peer).not.toHaveProperty('queue');
});

it.each([30,31])('revision %i initializes P3.C before the opening xiao-overflow choice',async(revision)=>{
 const old=await database(undefined,revision);
 try{
  const setup={mode:'ffa',ruleVersion:'web-v0.1.14',seed:1,first:1,seats:[0,1,2,3],
   characters:['character-043','character-005','character-045','character-031']};
  const result=await old.query<{v:{version:string;phase:string;choice:{kind:string};stage3:{c:Record<string,boolean[]>}}}>(
   'select ml_private.create_game($1::jsonb,1000) v',[JSON.stringify(setup)]);
  const game=result.rows[0].v, reset=[false,false,false,false];
  expect(game.version).toBe('web-v0.1.14');
  expect(game.phase).toBe('choice');
  expect(game.choice.kind).toBe('xiao-overflow');
  expect(game.stage3.c).toEqual({feather:reset,blocked:reset,used:reset,sleep:reset});
 }finally{await old.close();}
},30000);
