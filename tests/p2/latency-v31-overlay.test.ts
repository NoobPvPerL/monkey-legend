import {readFile} from 'node:fs/promises';
import {it,expect} from 'vitest';
import {database} from './database';

const file=(name:string)=>readFile('database/'+name,'utf8');
const overlay=(name:string)=>file('performance/v31/'+name+'.sql');
const originals=`select n.nspname,p.proname,pg_get_functiondef(p.oid) ddl,p.proacl::text acl
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('ml_private','public') and p.prokind='f' order by p.oid`;
// Reconstruct only the *documented* temporary mitigation, not live production DDL.
// Its latency_runtime table is intentionally keyed by item alone; installation
// must rebuild each version independently from catalog instead of copying it.
const mitigation=`
insert into ml_private.latency_runtime(name,data)
select e.key,e.value from ml_private.catalog c cross join lateral jsonb_each(c.value->'runtimeData') e
 where c.key='ruleset:web-v0.1.20';
insert into ml_private.latency_runtime(name,data)
select 'profile:'||replace(key,'ruleset:',''),value from ml_private.catalog
 where key in ('ruleset:web-v0.1.19','ruleset:web-v0.1.20');
create or replace function ml_private.version_catalog(v text) returns jsonb language plpgsql stable
 set search_path=pg_catalog,ml_private as $$ declare x jsonb; begin
 select data into x from ml_private.latency_runtime where name='profile:'||v;
 if not found then select value into x from ml_private.catalog where key='ruleset:'||v; end if;
 perform ml_private.need(x is not null,'未知规则版本'); return x; end $$;
create or replace function ml_private.runtime_data(v text,k text) returns jsonb language plpgsql stable
 set search_path=pg_catalog,ml_private as $$ declare x jsonb; begin
 if v in ('web-v0.1.19','web-v0.1.20') then select data into x from ml_private.latency_runtime where name=k;
 if found then return x; end if; end if;
 x:=ml_private.version_catalog(v)->'runtimeData'->k;
 perform ml_private.need(x is not null,'未知版本数据键'); return x; end $$;`;

it.each(['clean','upgrade','mitigated'])('v31: %s database, version isolation, cache lifecycle and exact rollback',async mode=>{
 const db=await database(undefined,30);
 try{
  const run=async(name:string)=>db.exec(await overlay(name));
  const scalar=async(sql:string)=>(await db.query<{v:unknown}>('select '+sql+' as v')).rows[0].v;
  if(mode==='clean'){
   await expect(run('apply')).rejects.toThrow(/Requires complete/);
   await db.exec('rollback');
  }else await db.exec(await file('performance/apply.sql'));
  await db.exec(await file('migrations/031_p3_dadiwen.sql'));
  if(mode==='mitigated')await db.exec(mitigation);
  const before=(await db.query(originals)).rows;
  const health=await scalar('public.ml_health()');
  const legacy=mode==='clean'?null:(await db.query('select * from ml_private.latency_runtime order by name')).rows;
  await run('apply');await run('verify');await run('apply');await run('verify');
  expect(await scalar('public.ml_health()')).toEqual(health);
  const ids=(v:number)=>scalar(`jsonb_array_length(ml_private.runtime_data('web-v0.1.${v}','characterIds'))`);
  expect(await ids(19)).toBe(52);expect(await ids(20)).toBe(53);
  expect(await scalar(`ml_private.rule_card('{"version":"web-v0.1.20"}','basic-001#01')=ml_private.runtime_data('web-v0.1.20','cards')->'basic-001'`)).toBe(true);
  expect(await scalar(`ml_private.lat31_map_cell('web-v0.1.20','r1c1')=ml_private.version_catalog('web-v0.1.20')#>'{mapDefinition,map,r1c1}'`)).toBe(true);
  expect(await scalar(`ml_private.lat31_part('web-v0.1.20','mapDefinition')=ml_private.version_catalog('web-v0.1.20')->'mapDefinition'`)).toBe(true);
  await expect(scalar("ml_private.runtime_data('web-v0.1.20','not-a-key')")).rejects.toThrow(/未知版本数据键/);
  await expect(scalar("ml_private.version_catalog('unknown-version')")).rejects.toThrow(/未知规则版本/);
  await db.exec(`begin;delete from ml_private.lat31_cache where version='web-v0.1.20';`);
  expect(await ids(20)).toBe(53);expect(await ids(19)).toBe(52);
  await db.exec(`update ml_private.catalog set value=jsonb_set(value,'{runtimeData,characterIds}','["test"]') where key='ruleset:web-v0.1.20'`);
  expect(await ids(20)).toBe(1);expect(await ids(19)).toBe(52);
  expect(await scalar(`(select data from ml_private.lat31_cache where version='web-v0.1.20' and bucket='runtime' and item='characterIds')`)).toEqual(['test']);
  await db.exec(`delete from ml_private.catalog where key='ruleset:web-v0.1.20'`);
  expect(await scalar(`(select count(*)::int from ml_private.lat31_cache where version='web-v0.1.20')`)).toBe(0);
  expect(await ids(19)).toBe(52);
  await db.exec('rollback;');await run('verify');
  await db.exec('begin;truncate ml_private.catalog;');
  expect(await scalar('(select count(*)::int from ml_private.lat31_cache)')).toBe(0);
  await db.exec('rollback');await run('verify');
  expect(await scalar(`(select bool_and(not has_function_privilege(r.rolname,p.oid,'EXECUTE')) from pg_proc p join pg_namespace n on n.oid=p.pronamespace cross join pg_roles r where n.nspname='ml_private' and p.proname like 'lat31_%' and r.rolname in ('anon','authenticated'))`)).toBe(true);
  await run('rollback');
  expect((await db.query(originals)).rows).toEqual(before);
  expect(await scalar('public.ml_health()')).toEqual(health);
  expect(await scalar(`to_regclass('ml_private.lat31_cache') is null and to_regclass('ml_private.lat31_original') is null`)).toBe(true);
  if(legacy)expect((await db.query('select * from ml_private.latency_runtime order by name')).rows).toEqual(legacy);
 }finally{await db.close();}
},90000);
