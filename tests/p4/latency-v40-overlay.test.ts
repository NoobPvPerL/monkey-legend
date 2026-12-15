// This test targets only a fresh, disposable WASM PostgreSQL database.
// Negative DDL probes run inside transactions that are always rolled back.
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {expect,it} from 'vitest';
import {database} from '../p2/database';

const read=(name:string)=>readFile('database/performance/v40/'+name+'.sql','utf8');
const [apply,verify,rollback]=await Promise.all(['041_p4_performance','verify','rollback'].map(read));

it('041: versioned cache invalidation, fallback, protected DDL, player view reuse after authoritative refresh',async()=>{
 const db=await database(undefined,40);
 const scalar=async<T=unknown>(expr:string,...args:unknown[])=>(await db.query<{v:T}>('select '+expr+' as v',args)).rows[0].v;
 // Include an intentional failure or corruption in the script's own transaction;
 // even if the assertion fails, these probes must never commit.
 const guard=async(script:string,probe:string,message:RegExp)=>{
  const sql=script.replace(/begin( read only)?;/,'begin;\n'+probe+';\n').replace(/commit;\s*$/,'rollback;');
  expect(sql.endsWith('rollback;')).toBe(true);
  try{await expect(db.exec(sql)).rejects.toThrow(message);}finally{await db.exec('rollback');}
 };
 const cache='ml_private.lat40_cache';
 try{
  await guard(apply,'create table ml_private.lat31_cache(k text)',/Unexpected v31/);
  await guard(apply,"create or replace function ml_p4g0.version_catalog(v text) returns jsonb language sql as 'select null::jsonb'",/Original routine differs/);
  expect(await scalar("to_regclass('ml_private.lat40_original') is null")).toBe(true);
  await db.exec(apply);
  await db.exec(verify);
  const original=await scalar("(select jsonb_object_agg(signature,original_md5) from ml_private.lat40_original)");
  await db.exec(apply);
  expect(await scalar("(select jsonb_object_agg(signature,original_md5) from ml_private.lat40_original)")).toEqual(original);
  await guard(verify,'alter table ml_private.catalog disable trigger lat40_refresh',/triggers missing/);
  await guard(verify,'grant select on '+cache+' to authenticated',/privileges/);
  await guard(verify,"delete from "+cache+" where bucket='map'",/stale latency cache/);
  await guard(rollback,"alter function ml_p4g4.public_view(jsonb,integer) volatile",/signature drift/);
  await guard(rollback,"update ml_private.lat40_original set original=null where original is not null",/signature drift/);
  await guard(apply,"update ml_private.lat40_original set build='wrong'",/signature drift/);
  await db.exec(verify);

  for(const [engine,version,other] of [['ml_p4g0',25,29],['ml_p4g4',29,25]] as const){
   const v='web-v0.1.'+version;
   const catalog=`(select value from ml_private.catalog where key='ruleset:${v}')`;
   const checks=async()=>{
    expect(await scalar(`${engine}.version_catalog('${v}')=${catalog}`)).toBe(true);
    expect(await scalar(`${engine}.runtime_data('${v}','cards')=${catalog}#>'{runtimeData,cards}'`)).toBe(true);
    expect(await scalar(`${engine}.rule_card('{"version":"${v}"}','basic-001#01')=${catalog}#>'{runtimeData,cards,basic-001}'`)).toBe(true);
    expect(await scalar(`${engine}.p4d_cell('${v}','r1c1')=${catalog}#>'{mapDefinition,map,r1c1}'`)).toBe(true);
   };
   await checks();
   await expect(scalar(`${engine}.runtime_data('${v}','missing-key')`)).rejects.toThrow(/未知版本数据键/);
   await expect(scalar(`${engine}.version_catalog('missing-version')`)).rejects.toThrow(/未知规则版本/);
   const intact=`(select md5(jsonb_agg(c order by bucket,item)::text) from ${cache} c where version='web-v0.1.${other}')`;
   const before=await scalar(intact);
   await db.exec(`begin; delete from ${cache} where version='${v}';`);
   await checks();
   await db.exec(`update ml_private.catalog set value=jsonb_set(value,'{runtimeData,cards,basic-001,probe}','true') where key='ruleset:${v}'`);
   expect(await scalar(`${engine}.lat40_card('${v}','basic-001')->'probe'`)).toBe(true);
   expect(await scalar(`(select data->'probe' from ${cache} where version='${v}' and bucket='card' and item='basic-001')`)).toBe(true);
   await db.exec(`delete from ml_private.catalog where key='ruleset:${v}'`);
   expect(await scalar(`not exists(select 1 from ${cache} where version='${v}')`)).toBe(true);
   expect(await scalar(intact)).toEqual(before);
   await db.exec('rollback');
  }
  await db.exec('begin; truncate ml_private.catalog');
  expect(await scalar('not exists(select 1 from '+cache+')')).toBe(true);
  await db.exec('rollback');
  await db.exec(verify);

  // Replay an explicit, validated game fixture under an authenticated room
  // identity, not direct calls to the new projection helpers.
  const time=(at:number)=>db.exec(`create or replace function ml_private.now_ms() returns bigint language sql as 'select ${at}::bigint'`);
  type Reply={ok:boolean;reuseGame?:boolean;snapshot:{roomId:string;roomRevision:number;matchId:string;game:{revision:number;version:string}}};
  const rpc=(body:object)=>scalar<Reply>('public.ml_room($1::jsonb)',JSON.stringify(body));
  for(const version of [25,29]){
   await time(1000);
   const identity={name:'tester',epoch:1,token:randomBytes(32).toString('hex')};
   const {roomId}=(await rpc({...identity,op:'create',requestId:'create'})).snapshot;
   const setup={mode:'ffa',seed:43,ruleVersion:'web-v0.1.'+version,seats:[0,1,2,3],first:0,
    characters:version===25?['character-001','character-015','character-039','character-021']:['god-004','god-008','god-011','god-016'],
    courses:[null,null,null,null]};
   await db.query("update ml_private.rooms set game=ml_private.create_game($1::jsonb,1000),status='playing',match_id=gen_random_uuid(),revision=revision+1 where id=$2",[JSON.stringify(setup),roomId]);
   const request={...identity,op:'view',roomId};
   const full=await rpc(request);
   expect(full.ok).toBe(true);expect(full.snapshot.game.version).toBe(setup.ruleVersion);
   const {roomRevision,matchId,game:{revision}}=full.snapshot;
   const known={...request,roomRevision,matchId,revision};
   expect(await rpc(known)).toEqual({ok:true,reuseGame:true,snapshot:{...full.snapshot,game:null}});
   for(const diff of [{matchId:'different'},{roomRevision:roomRevision-1},{revision:revision+1}]){
    expect(await rpc({...known,...diff})).toEqual(full);
   }
   const expired=await rpc({...known,epoch:0});
   expect(expired.ok).toBe(false);expect(expired).not.toHaveProperty('reuseGame');
   await time(61001);
   const advanced=await rpc(known);
   expect(advanced.ok).toBe(true);
   expect(advanced).not.toHaveProperty('reuseGame');
   expect(advanced.snapshot.game.revision).toBeGreaterThan(revision);
  }
  await db.exec(rollback);
  expect(await scalar("to_regclass('ml_private.lat40_original') is null")).toBe(true);
 }finally{await db.close();}
},180000);
