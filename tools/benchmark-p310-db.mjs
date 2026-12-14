// Run from the repo root: node tools/benchmark-p310-db.mjs
// Optional native: PERF_PG_BIN=/path/to/pgsql/bin PERF_OUTPUT=artifacts/performance-p310/native node tools/benchmark-p310-db.mjs
// Compare a local patch: PERF_DB_PATCH=database/performance/v31/apply.sql PERF_DB_REFERENCE=<original baseline.json> PERF_OUTPUT=<new folder>
// First/warmed isolated SQL observations only; never represents network latency.
import {PGlite} from '@electric-sql/pglite';
import {readFile, readdir, mkdir, writeFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const path = process.env.PERF_OUTPUT || 'artifacts/performance-p310/db';
await mkdir(path,{recursive:true});
const bundled=await build({entryPoints:['packages/game-core/src/index.ts'],platform:'node',bundle:true,write:false,format:'esm'});
const {createGame,dispatch,validateState}=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].contents).toString('base64'));
const setup={mode:'ffa',seed:42,seats:[0,1,2,3],first:0,ruleVersion:'web-v0.1.20',characters:['character-001','character-015','character-039','character-021']};
let state=createGame(setup,1000);
const states=[],commands=[];
for(let n=0;n<100;n++){
  validateState(state);
  if([1,3,5].includes(state.round)&&!states.some(s=>s.round===state.round)&&!state.choice) states.push(structuredClone(state));
  if(states.length===3)break;
  const c=state.choice,actor=c?.actor??state.active;
  const intent=c?{type:'choose',choice:c.id,...(c.kind.includes('discard')?{cards:state.players[actor].hand.slice(0,c.count)}:c.kind==='h-attract'?{cell:c.cells[0]}:c.kind==='board-tax'||c.kind==='response'?{card:c.cards?.[0]??null}:{accept:false})}:{type:'end'};
  const cmd={id:'perf-db-'+n,actor,revision:state.revision,...intent};
  const r=dispatch(state,cmd,state.time+1);if(!r.ok)throw Error(r.error);commands.push(cmd);state=r.state;
}
assert.equal(states.length,3);
await writeFile(path+'/states.json',JSON.stringify({setup,commands,states}));
const read=f=>readFile(f,'utf8');
const migrations=(await readdir('database/migrations')).filter(f=>f.endsWith('.sql')&&Number(f.slice(0,3))<=31).sort();
const migration=await read('database/migrations/031_p3_dadiwen.sql');
// Approximation from the deployment handoff; exact amended production function sources are not available.
const mitigation=`
insert into ml_private.latency_runtime(name,data)
select e.key,e.value from ml_private.catalog c cross join lateral jsonb_each(c.value->'runtimeData') e
where c.key='ruleset:web-v0.1.20' and c.value#>>'{manifest,status}' in ('playable','development')
on conflict (name) do update set data=excluded.data;
insert into ml_private.latency_runtime(name,data)
select 'profile:'||replace(key,'ruleset:',''), value from ml_private.catalog
where key in ('ruleset:web-v0.1.19','ruleset:web-v0.1.20')
on conflict (name) do update set data=excluded.data;
create or replace function ml_private.version_catalog(v text) returns jsonb language plpgsql stable
set search_path=pg_catalog,ml_private as $$ declare result jsonb; begin
 if v in ('web-v0.1.19','web-v0.1.20') then select data into result from ml_private.latency_runtime where name='profile:'||v; if found then return result; end if; end if;
 select value into result from ml_private.catalog where key='ruleset:'||v;
 perform ml_private.need(result is not null,'未知规则版本'); return result;
end $$;
`+migration.match(/create or replace function ml_private\.runtime_data\([\s\S]*?end \$\$;/i)[0].replace('profile jsonb:=ml_private.version_catalog(v); result jsonb; begin',`profile jsonb; result jsonb; begin
 if v in ('web-v0.1.19','web-v0.1.20') then select data into result from ml_private.latency_runtime where name=k; if found then return result; end if; end if;
 profile:=ml_private.version_catalog(v);`);
assert(mitigation.includes('where name=k;'), 'WorkBuddy simulation failed to install the runtime cache');
const probesFor=a=>{const base='$1::jsonb,'+a;return {version_catalog:"version_catalog($1::jsonb->>'version')",runtime_data:"runtime_data($1::jsonb->>'version','cells')",dodge_targets:"targets("+base+",'basic-009#08')",teleport_cells:'teleport_cells('+base+')',public_view_before_stage3:'public_view_before_stage3('+base+')',stage3_actions:'stage3_actions('+base+')',public_view_before_stage4:'public_view_before_stage4('+base+')',stage4_actions:'stage4_actions('+base+')',public_view:'public_view('+base+')'};};
const sampleCount=Number(process.env.PERF_DB_SAMPLES||3);
assert(Number.isSafeInteger(sampleCount)&&sampleCount>=1);
const runs=[],reference=new Map(),plans=(process.env.PERF_DB_MODES||'clean,upgrade,mitigated').split(',');
if(process.env.PERF_DB_REFERENCE){
 const previous=JSON.parse(await read(process.env.PERF_DB_REFERENCE));
 assert.deepEqual(previous.setup,setup);
 for(const round of previous.runs[0].rounds)for(const [name,p] of Object.entries(round.probes))reference.set(round.round+':'+name,p.digest);
 assert.equal(reference.size,states.length*Object.keys(probesFor(0)).length);
}
const report={environment:'PGlite in-memory, Node '+process.version,setup,sampleCount,notes:'First measurement + warmed duration in milliseconds, includes local binding and serialization; stage3/4 timing is inclusive. No network or room contention. Mitigation reconstructed, not production SQL. Probe targets basic-009 is dodgeball, not teleport.',runs};
const save=()=>writeFile(path+'/baseline.json',JSON.stringify(report,null,2)+'\n');
for(const mode of plans) {
 assert(['clean','upgrade','mitigated'].includes(mode));
 if(process.env.PERF_PG_BIN){
  const {nativeRun}=await import('./benchmark-p310-native.mjs');
  report.environment='PostgreSQL --single isolated offline cluster; JIT off';
  report.notes='Server-side PL/pgSQL assignment time in ms, excluding hashing, state transfer, gateway and network. First call and warm samples. Mitigation reconstructed, not production SQL. basic-009 is dodgeball, not teleport.';
  const commands=[];
  for(const file of migrations){
   if(file.startsWith('031')&&mode!=='clean')commands.push(await read('database/performance/apply.sql'));
   commands.push(await read('database/migrations/'+file));
  }
  if(mode==='mitigated')commands.push(mitigation);
  const run=nativeRun({bin:process.env.PERF_PG_BIN,mode,commands,states,sampleCount,probesFor,appliedPatch:process.env.PERF_DB_PATCH?await read(process.env.PERF_DB_PATCH):null});
  run.appliedPatch=process.env.PERF_DB_PATCH||null;
  for(const round of run.rounds){
   for(const [name,{digest}] of Object.entries(round.probes)){
    const key=round.round+':'+name;
    if(reference.has(key))assert.equal(digest,reference.get(key),mode+':'+key);else reference.set(key,digest);
   }
   console.log(mode,round.round,JSON.stringify(Object.fromEntries(Object.entries(round.probes).map(([n,v])=>[n,v.medianMs]))));
  }
  runs.push(run);await save();continue;
 }
 const db=new PGlite();await db.waitReady;
 try {
  await db.exec('create role anon; create role authenticated;');
  for(const file of migrations) {
   if(file.startsWith('031')&&mode!=='clean')await db.exec(await read('database/performance/apply.sql'));
   await db.exec(await read('database/migrations/'+file));
  }
  if(mode==='mitigated')await db.exec(mitigation);

  const q=async(sql,params=[])=> (await db.query(sql,params)).rows[0].v;
  const health=await q('select public.ml_health() v');assert.equal(health.engineRevision,31);
  const run={mode,appliedPatch:process.env.PERF_DB_PATCH||null,cacheKeys:mode==='clean'?null:await q('select count(*)::integer v from ml_private.latency_runtime'),rounds:[]};runs.push(run);
  if(process.env.PERF_DB_PATCH)await db.exec(await read(process.env.PERF_DB_PATCH));
  for(const s of states){
   const arg=JSON.stringify(s),a=s.active;
   const round={round:s.round,seat:a,hand:s.players[a].hand,bytes:Buffer.byteLength(arg),probes:{}};run.rounds.push(round);
   const base='$1::jsonb,'+a;
   const probes=probesFor(a);
   for(const [name,expr] of Object.entries(probes)){
    const sql='select md5(ml_private.'+expr+'::text) v';
    const times=[];let digest;
    for(let n=0;n<=sampleCount;n++){
     const t=performance.now(),hash=await q(sql,[arg]);times.push(Number((performance.now()-t).toFixed(3)));
     assert(hash);if(digest) assert.equal(hash,digest);digest=hash;
    }
    const key=s.round+':'+name;
    if(reference.has(key))assert.equal(digest,reference.get(key),mode+':'+key);else reference.set(key,digest);
    const [firstMs,...warmMs]=times;
    round.probes[name]={firstMs,warmMs,medianMs:[...warmMs].sort((a,b)=>a-b)[Math.ceil(warmMs.length/2)-1],digest};
   }
   console.log(mode,s.round,round.hand,JSON.stringify(Object.fromEntries(Object.entries(round.probes).map(([n,v])=>[n,v.medianMs]))));
   await save();
   // Profile separately, so counters cannot affect timings. Self/cumulative time may be unavailable in WASM.
   await db.exec("begin;set local track_functions='all';");
   try {
    await q('select md5(ml_private.public_view('+base+')::text) v',[arg]);
    round.callCounts=(await db.query("select funcname,calls::integer,round(total_time::numeric,3) as total_ms,round(self_time::numeric,3) as self_ms from pg_stat_xact_user_functions where schemaname='ml_private' and calls>0 order by calls desc,funcname")).rows;
   } finally {await db.exec('rollback;');}
   await save();
  }
 } finally {await db.close();}
}
console.log('Report SHA256',createHash('sha256').update(await read(path+'/baseline.json')).digest('hex'));
