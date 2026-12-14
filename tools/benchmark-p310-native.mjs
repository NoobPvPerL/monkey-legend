// Native optional backend. Only fresh, disposable local PostgreSQL clusters in single-user mode.
// No sockets, user-supplied host, database URL, application secrets or live database.
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import assert from 'node:assert/strict';
export function nativeRun({bin,mode,commands,states,sampleCount,probesFor,appliedPatch}){
 const dir=mkdtempSync(join(tmpdir(),'p310-db-bench-'));
 const runBin=(name,args,input)=>{
  const proc=spawnSync(resolve(bin,name),args,{encoding:'utf8',input,maxBuffer:32*1024*1024});
  if(proc.error)throw proc.error;
  if(proc.status!==0||/ERROR:|FATAL:|PANIC:/.test(proc.stderr))throw Error(name+' failed: '+proc.stderr.slice(0,1800));
  return proc.stdout;
 };
 try{
  runBin('initdb',['-D',dir,'-U','perf_owner','--locale=C','-E','UTF8','--no-sync']);
  const statements=['create role anon; create role authenticated;',...commands,
   'set jit=off;',
   'create temporary table timings(payload jsonb);',
   'create temporary table before_probe as select * from pg_stat_xact_user_functions with no data;',
   "select current_setting('server_version') as pgversion;",
   "select public.ml_health()->>'engineRevision' as health;",
   "select "+(mode==='clean'?"'absent'":"(select count(*)::text from ml_private.latency_runtime)")+" as old_cache_keys;"];
  if(appliedPatch)statements.push(appliedPatch);
  for(const s of states){
   const a=s.active, probes=probesFor(a);
   const state="'"+JSON.stringify(s).replaceAll("'","''")+"'::jsonb";
   for(const [name,expr] of Object.entries(probes)){
    const body=expr.replaceAll('$1','bench_state');
    statements.push(`do $bench$
    declare
     bench_state jsonb := ${state}; v jsonb; hash text; first_hash text; t timestamptz; elapsed numeric;
    begin
     for i in 0..${sampleCount} loop
      t:=clock_timestamp();
      v:=ml_private.${body};
      elapsed:=round(1000*extract(epoch from clock_timestamp()-t),4);
      hash:=md5(v::text);
      if hash is null or (i>0 and first_hash is distinct from hash) then raise exception 'Probe result changed: ${name}';end if;
      first_hash:=hash;
      insert into timings values(jsonb_build_object('round',${s.round},'name','${name}','ms',elapsed,'hash',hash,'i',i));
     end loop;
    end $bench$;`);
   }
   for(const key of ['public_view','teleport_cells','dodge_targets']){
    const probe=probes[key].replaceAll('$1',state);
    statements.push(`begin;
    set local track_functions='all';
    truncate before_probe;
    insert into before_probe select * from pg_stat_xact_user_functions where schemaname='ml_private';
    select md5(ml_private.${probe}::text);
    insert into timings select jsonb_build_object('round',${s.round},'profile','${key}','calls',jsonb_agg(jsonb_build_object('funcname',funcname,'calls',calls,'self_ms',round(self_time::numeric,4),'total_ms',round(total_time::numeric,4)) order by calls desc,funcname))
    from (
     select f.funcname, f.calls-coalesce(p.calls,0) as calls, f.total_time-coalesce(p.total_time,0) as total_time, f.self_time-coalesce(p.self_time,0) as self_time
     from pg_stat_xact_user_functions f left join before_probe p using(funcid) where f.schemaname='ml_private' and f.calls>coalesce(p.calls,0)
    ) delta;
    commit;`);
   }
  }
  statements.push('select payload::text as probe from timings;');
  const sql=statements.map(s=>s.trim().replace(/;\r?\n(?:[ \t]*\r?\n)+/g,';\n')).join('\n\n')+'\n\n';
  const res=runBin('postgres',['--single','-j','-D',dir,'postgres'],sql);
  assert.match(res,/health = "31"/);
  const version=res.match(/pgversion = "([^"]+)"/)[1],cache=res.match(/old_cache_keys = "([^"]+)"/)[1];
  const rows=Array.from(res.matchAll(/probe = "(\{[^\n]+\})"\s+\(typeid/g),m=>JSON.parse(m[1]));
  const rounds=states.map(s=>{
   const selected=rows.filter(r=>r.round===s.round);
   const probes={};
   for(const k of Object.keys(probesFor(s.active))){
    const measured=selected.filter(r=>r.name===k).sort((a,b)=>a.i-b.i);
    assert.equal(measured.length,sampleCount+1,k);
    const [first,...warmMs]=measured.map(x=>x.ms);
    probes[k]={firstMs:first,warmMs,medianMs:[...warmMs].sort((a,b)=>a-b)[Math.ceil(sampleCount/2)-1],digest:measured[0].hash};
   }
   const profile=Object.fromEntries(selected.filter(r=>r.profile).map(r=>[r.profile,r.calls]));
   assert.equal(Object.keys(profile).length,3);
   for(const [key,fn] of [['public_view','public_view'],['teleport_cells','teleport_cells'],['dodge_targets','targets']])assert.equal(profile[key]?.find(row=>row.funcname===fn)?.calls,1,'unexpected profile '+key);
   assert(!profile.teleport_cells.some(row=>row.funcname==='public_view'));
   assert(!profile.dodge_targets.some(row=>row.funcname==='teleport_cells'));
   return {round:s.round,seat:s.active,hand:s.players[s.active].hand,bytes:Buffer.byteLength(JSON.stringify(s)),probes,callCounts:profile.public_view,teleportCalls:profile.teleport_cells,dodgeCalls:profile.dodge_targets};
  });
  return {version,mode,cacheKeys:cache==='absent'?null:Number(cache),rounds};
 }finally{
  // Only the directory created by this invocation, never a caller-supplied data directory.
  rmSync(dir,{recursive:true,force:true});
 }
}
