// Isolated proof for the *delivered* owner SQL shapes. Never writes an archive
// or changes the rollout predicate. Opt in with the exact active 040 SHA.
import {PGlite} from '@electric-sql/pglite';
import {readFile,readdir} from 'node:fs/promises';
import {expect,it} from 'vitest';
import {database} from '../p2/database';
import {deriveP4Profile,p4Hash,P4_FINAL_TARGET} from '../../tools/p4-delivery-inputs.mjs';
import {p4DatabasePackagePlan,p4UpgradeFile} from '../../tools/p4-database-package-plan.mjs';

const pin=process.env.P4_V28_RESTART_040_SHA256;
const v39='web-v0.1.28';
const last39='311b36458e11a5339d8737f63ebf9bbb34d5f652f71949aeb1522d6c5bb6ab8f';
const test=it.skipIf(!pin);
async function scalar<T=any>(db:PGlite,statement:string,...args:unknown[]):Promise<T>{
 return (await db.query<{v:T}>(statement,args)).rows[0].v;
}
let sqls:Promise<{install:string;upgrade:string}>|undefined;
const statements=()=>sqls??=(async()=>{
 expect(pin).toMatch(/^[a-f0-9]{64}$/);
 const dir='database/migrations',m=await Promise.all((await readdir(dir)).filter(f=>/^\d{3}_.+\.sql$/.test(f)).sort()
  .map(async file=>({file,body:await readFile(dir+'/'+file,'utf8')})));
 expect(m[39].file).toBe('039_p4_g3.sql');expect(p4Hash(m[39].body)).toBe(last39);
 expect(m[40].file).toBe('040_p4_g4.sql');expect(p4Hash(m[40].body)).toBe(pin);
 const match=m[40].body.match(/values\('ruleset:web-v0\.1\.29','((?:[^']|'')*)'::jsonb\)/i);
 expect(match).not.toBeNull();
 const catalog=JSON.parse(match![1].replaceAll("''","'")),profile=deriveP4Profile({...P4_FINAL_TARGET,catalog});
 expect(profile).toMatchObject({characterDefinitions:53,cardDefinitions:76,cardInstances:191,courseDefinitions:8,godDefinitions:16});
 return {install:p4DatabasePackagePlan(profile,m).files['install-one-statement.sql'],
  upgrade:p4DatabasePackagePlan(profile,m,{upgrade:true}).files[p4UpgradeFile(profile,39)]};
})();
const health=(db:PGlite)=>scalar(db,'select public.ml_health() v');
const graph=(db:PGlite)=>scalar(db,
 "select md5(string_agg(pg_get_functiondef(p.oid),':' order by p.oid)) v from pg_proc p where pronamespace='ml_p4g3'::regnamespace");
const state=(db:PGlite)=>scalar(db,`select jsonb_build_object(
 'room',(select jsonb_agg(t order by id) from ml_private.rooms t),
 'receipt',(select jsonb_agg(t order by room_id,member_id,request_id) from ml_private.receipts t),
 'intake',(select jsonb_agg(t order by token_hash,request_id) from ml_private.intakes t),
 'rules',(select value from ml_private.catalog where key='ruleset:web-v0.1.28')
 ) v`);
async function assert40(db:PGlite){
 expect(await health(db)).toMatchObject({ok:true,schemaVersion:2,engineRevision:40,ruleVersion:P4_FINAL_TARGET.ruleVersion,
  p4G3Ready:true,p4G4Ready:true,godDefinitions:16,godCatalogDefinitions:16,characterDefinitions:53,cardDefinitions:76,cardInstances:191});
 expect(await scalar(db,'select ml_p4g4.g4_authority_complete() v')).toBe(true);
 const results=(await db.exec(await readFile('database/verify-p4-g4.sql','utf8'))).flatMap(r=>r.rows) as Record<string,unknown>[];
 const checks=results.flatMap(row=>Object.entries(row).filter(([key])=>key.endsWith('_must_be_true')));
 expect(checks.length).toBeGreaterThan(0);
 for(const [key,value] of checks)expect(value,key).toBe(true);
 expect(results.find(r=>Object.hasOwn(r,'rollout_enabled'))?.rollout_enabled).toBe(true);
}
const players=Array.from({length:4},(_,i)=>({name:'Delivery040 '+i,token:(i+41).toString(16).repeat(32),epoch:1}));
async function anonymous(db:PGlite,body:object){
 await db.exec('set role anon');
 try{return await scalar(db,'select public.ml_room($1::jsonb) v',JSON.stringify(body));}
 finally{await db.exec('reset role');}
}
async function ok(db:PGlite,body:object){
 const r=await anonymous(db,body);expect(r.ok,r.error).toBe(true);return r.snapshot;
}
let saved:Promise<{image:Blob;before:unknown;beforeGraph:string;create:object;pick:object;view:object}>|undefined;
const frozen39=()=>saved??=(async()=>{
 await statements();
 const db=await database(undefined,39);
 try{
  expect(await health(db)).toMatchObject({ok:true,engineRevision:39,ruleVersion:v39,godDefinitions:12});
  // Like the restart flow, freeze only the fixture clock: legitimate duplicate
  // RPCs may touch lastSeen, but must not advance game state or stored receipts.
  await db.exec("create or replace function ml_private.now_ms() returns bigint language sql as 'select 1000::bigint'");
  const create={...players[0],op:'create',requestId:'install-040-create'};
  const {roomId,code}=await ok(db,create);
  const body=(a:number,op:string,extra:object={})=>({...players[a],roomId,op,...extra});
  for(let a=1;a<4;a++)await ok(db,body(a,'join',{code,requestId:'join-'+a}));
  const configure=body(0,'configure-gods',{roomRevision:(await ok(db,body(0,'view'))).roomRevision,enabled:true,requestId:'opts'});
  await ok(db,configure);
  for(let a=0;a<4;a++)await ok(db,body(a,'ready',{ready:true,roomRevision:(await ok(db,body(a,'view'))).roomRevision,requestId:'ready'+a}));
  const started=await ok(db,body(0,'start',{roomRevision:(await ok(db,body(0,'view'))).roomRevision,requestId:'start'}));
  expect(started).toMatchObject({status:'drafting',draft:{catalogVersion:v39}});
  const actor=started.draft.offer.actor,current=await ok(db,body(actor,'view')),offer=current.draft.offer;
  const pick=body(actor,'draft-pick',{matchId:started.matchId,revision:current.draft.revision,offer:offer.id,character:offer.candidates[0],requestId:'pick-before-040'});
  await ok(db,pick);
  const view=body(0,'view');
  return {image:await db.dumpDataDir('none'),before:await state(db),beforeGraph:await graph(db),create,pick,view};
 }finally{await db.close();}
})();
const old=async (fn:(db:PGlite,x:Awaited<ReturnType<typeof frozen39>>)=>Promise<void>)=>{
 const x=await frozen39(),db=new PGlite({loadDataDir:x.image});
 try{await db.waitReady;expect(await state(db)).toEqual(x.before);await fn(db,x);}
 finally{await db.close();}
};
test('040 package owner fresh install executes the exact single prepared statement',async()=>{
 const {install}=await statements(),db=new PGlite();
 try{
  await db.waitReady;await db.exec('create role anon; create role authenticated;');
  await db.query(install);
  await assert40(db);
  expect(await ok(db,{...players[0],op:'create',requestId:'fresh'})).toHaveProperty('roomId');
 }finally{await db.close();}
},120000);
test('040 package prepared owner upgrade applies 039 to 040 transactionally with real frozen v28 room and draft',async()=>old(async(db,x)=>{
 const {upgrade}=await statements();
 await db.transaction(async tx=>{await tx.query(upgrade);});
 await assert40(db);
 expect(await state(db)).toEqual(x.before);expect(await graph(db)).toBe(x.beforeGraph);
 expect(await ok(db,x.view)).toMatchObject({draft:{catalogVersion:v39}});
}),120000);
test('040 package prepared reapplication preserves old graph and stored room/draft/idempotency receipts',async()=>old(async(db,x)=>{
 const {upgrade}=await statements();await db.query(upgrade);await assert40(db);await db.query(upgrade);await assert40(db);
 expect(await state(db)).toEqual(x.before);expect(await graph(db)).toBe(x.beforeGraph);
 for(const request of [x.create,x.pick])expect(await anonymous(db,request)).toMatchObject({ok:true,duplicate:true});
 expect(await state(db)).toEqual(x.before);
}),120000);
test('040 package late failure inside prepared owner upgrade atomically rolls back schema and old state',async()=>old(async(db,x)=>{
 const {upgrade}=await statements();
 const failing=upgrade.replace(/; END (\$ml_outer_[a-f0-9]+\$);\n$/,'; PERFORM 1/0; END $1;\n');
 expect(failing).not.toBe(upgrade);
 await expect(db.query(failing)).rejects.toThrow(/division by zero/);
 expect(await scalar(db,"select to_regnamespace('ml_p4g4') v")).toBeNull();
 expect(await scalar(db,"select count(*)::int v from ml_private.catalog where key='ruleset:web-v0.1.29'")).toBe(0);
 expect(await health(db)).toMatchObject({ok:true,engineRevision:39,ruleVersion:v39,godDefinitions:12});
 expect(await state(db)).toEqual(x.before);expect(await graph(db)).toBe(x.beforeGraph);
}),120000);
