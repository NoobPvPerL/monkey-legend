import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import assert from 'node:assert/strict';

const version='web-v0.1.25', file='database/migrations/036_p4_g0.sql';
const sql=async p=>(await readFile(p,'utf8')).replaceAll('\r\n','\n');
const hash=s=>createHash('sha256').update(s).digest('hex');
const before=await sql('database/migrations/035_p4_courses_d.sql');
assert.equal(hash(before),'5cfe1ad0bbe0080a8eba21704192f3aa1c15da42a4a88cebca4dc146c29d68c0','Expected frozen D3 graph');
const helper=await sql('database/engine/p4-g0.sql');
const functions=new Map();
for(const m of before.matchAll(/create or replace function ((?:ml_p4d|ml_private|public)\.\w+)\([\s\S]*?\$\$;/gi)){
 const key=m[0].slice(0,m[0].search(/\breturns\b/i)).replace(/\s+/g,' ').trim();
 functions.set(key,{name:m[1],raw:m[0]});
}
const latest=name=>{
 const matches=[...functions.values()].filter(f=>f.name===name);
 assert.equal(matches.length,1,'Unambiguous '+name);
 return matches[0].raw;
};
const replace=(s,from,to)=>{
 assert.equal(s.split(from).length,2,'Missing or ambiguous SQL anchor: '+from);
 return s.replace(from,()=>to);
};
const bundle=await build({entryPoints:['packages/game-data/src/index.ts'],bundle:true,write:false,format:'esm',platform:'node'});
const d=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const old=JSON.parse(before.match(/values\('ruleset:web-v0\.1\.24','((?:[^']|'')*)'::jsonb\)/)[1].replaceAll("''","'"));
const runtime=d.runtimeForVersion(version),gods=d.godCatalogForVersion(version),enabledGodIds=d.enabledGodIdsForVersion(version);
assert.equal(version,d.P4_G0_RULE_VERSION);
assert.equal(runtime.characterIds.length,53);
assert.equal(runtime.allCards.length,191);
assert.equal(Object.keys(runtime.cards).length,76);
assert.deepEqual(enabledGodIds,[]);
assert.deepEqual(Object.values(gods).map(g=>g.hp),[3,4,4,3,3,4,3,3,4,4,2,3,3,3,3,2]);
for(const [id,g] of Object.entries(gods)){
 assert.equal(g.id,id);assert.equal(g.enabled,false);assert.equal(g.hp,g.maxHp);
 assert.equal(g.faction,'中立');assert(!runtime.characterIds.includes(id));
}
const profile={...old,manifest:d.ruleManifest(version),mapDefinition:d.mapForVersion(version),environment:d.environmentForVersion(version),
 sourceCatalog:d.sourceCatalogForVersion(version),runtimeData:runtime,locationPolicy:d.classicLocationPolicy(version),
 characterTraits:Object.fromEntries(runtime.characterIds.map(id=>[id,d.characterTraitsForVersion(version,id)])),
 p4:{...old.p4,batch:'G0',courses:d.P4_D_COURSES,gods,enabledGodIds}};
const encoded=JSON.stringify(profile).replaceAll("'","''");
let out=`-- G0 v25 / revision 36. Eight courses; zero enabled gods. No historical room or catalog rewrite.
DO $$BEGIN IF NOT coalesce(public.ml_health() @> '{"ok":true,"p4DReady":true}'::jsonb,false)
 OR coalesce((public.ml_health()->>'engineRevision')::int,0) not in (35,36)
 THEN RAISE EXCEPTION 'Apply complete 035 before 036'; END IF; END$$;
DO $$BEGIN IF EXISTS(select 1 from ml_private.catalog where key='ruleset:${version}' and value<>'${encoded}'::jsonb)
 THEN RAISE EXCEPTION 'P4 G0 catalog conflict; never overwrite saved rules'; END IF; END$$;
create schema if not exists ml_p4g0;
revoke all on schema ml_p4g0 from public,anon,authenticated;
select set_config('check_function_bodies','off',true);
insert into ml_private.catalog(key,value) values('ruleset:${version}','${encoded}'::jsonb) on conflict(key) do nothing;
`;

// ml_room invokes ml_private.room_v1. Gate the new operation at that authority,
// not just in the copied graph. Keep legacy calls on the existing allowlist.
function room(raw){
 let s=replace(raw,"'offline','ready','mode','start'","'offline','ready','mode','configure-gods','start'");
 s=replace(s,"perform ml_private.need(not exists(select 1 from jsonb_object_keys(p_request) k where k not in ('op'",
 `if op='configure-gods' then
  perform ml_private.need(jsonb_typeof(p_request->'enabled')='boolean' and not exists(
   select 1 from jsonb_object_keys(p_request) k where k not in ('op','token','name','roomId','epoch','requestId','roomRevision','enabled')
  ),'神牌模式请求无效');
 else
  perform ml_private.need(not exists(select 1 from jsonb_object_keys(p_request) k where k not in ('op'`);
 s=replace(s,"'请求含不允许的字段');","'请求含不允许的字段');\n end if;");
 s=replace(s,"'create','join','ready','mode','start'","'create','join','ready','mode','configure-gods','start'");
 // Verify the current host, epoch and applicable revision even on a duplicate receipt.
 s=replace(s,' select * into receipt from',` if op='configure-gods' then
  perform ml_private.need(r.host=mid and r.status='lobby','仅房主可在大厅配置神牌');
  perform ml_private.need(jsonb_typeof(p_request->'roomRevision')='number' and p_request->'roomRevision'=to_jsonb(r.revision),'房间状态已更新，请查看后重试');
  perform ml_p4g0.g0_require_off((p_request->>'enabled')::boolean);
 end if;
 select * into receipt from`);
 s=replace(s,"elsif op='start' then",`elsif op='configure-gods' then
   null;
   -- No configuration column or revision increment: G0 has no enabled character.
  elsif op='start' then
   perform ml_p4g0.g0_require_off(false);
   perform ml_private.need(not exists(select 1 from jsonb_object_keys(p_request) k where k not in ('op','token','name','roomId','epoch','requestId','roomRevision')),'开始请求含不允许的字段');`);
 return replace(s,"'web-v0.1.23','web-v0.1.24')","'web-v0.1.23','web-v0.1.24','web-v0.1.25')");
}
function graph(name,s){
 // All hooks are dormant for ordinary players. No synthetic ids or skill grants.
 if(name==='p3f_damage_frame')s=replace(s,"if loss>0 then s:=ml_p4g0.p3g_cube_injury",
  "if loss>0 then if p ? 'godState' then s:=ml_p4g0.g0_record_loss(s,a);end if;s:=ml_p4g0.p3g_cube_injury");
 if(name==='p4c_choose')s=replace(s,"s:=jsonb_set(s,array['p4','c','pendingKills',rescue->>'target'],'null');",
  "if s->'players'->((rescue->>'target')::int) ? 'godState' then s:=jsonb_set(s,array['players',rescue->>'target','godState','dying'],'false');end if;s:=jsonb_set(s,array['p4','c','pendingKills',rescue->>'target'],'null');");
 if(name==='p3f_complete_damage')s=replace(s,'begin s:=ml_p4g0.p4c_finalize_kills(s);',
  `begin
 for a in 0..3 loop
  if s->'players'->a ? 'godState' then s:=ml_p4g0.g0_before_death(s,a);end if;
 end loop;
 s:=ml_p4g0.p4c_finalize_kills(s);`);
 // The old F direct execution stamps -1 after cleanup. Mark the permanent
 // exception before snapshot as well; preserve the original stamping path.
 if(name==='p3f_skill')s=replace(s,"s:=ml_p4g0.p3f_complete_damage(s,'[]',false,false);",
  "if s->'players'->target ? 'godState' then s:=jsonb_set(s,array['stage3','deathTurns',target::text],'-1');end if;s:=ml_p4g0.p3f_complete_damage(s,'[]',false,false);");
 if(name==='stage3_revival_cells'){
  s=replace(s,'if ml_p4g0.p3h_leap_role(s,a) then region:=',
   "if p ? 'godState' then if p#>>'{godState,eliminated}'='true' then return '[]';end if;region:=ml_p4g0.region_at(s->>'version',p->>'godBirth');elsif ml_p4g0.p3h_leap_role(s,a) then region:=");
  s=replace(s,"and ml_p4g0.p3h_blocks(s,a,(q->>'seat')::int)",
   "and (not p ? 'godState' or ml_p4g0.stage4_on_board(s,(q->>'seat')::int)) and ml_p4g0.p3h_blocks(s,a,(q->>'seat')::int)");
  s=replace(s,"and c->>'region'=region and not (farm_closed",
   "and c->>'region'=region and (not p ? 'godState' or ml_p4g0.stage4_board_entry(s,a,c->>'id')) and not (farm_closed");
 }
 if(name==='validate')s=replace(s,"begin perform ml_p4g0.need(ml_p4g0.p4a_valid(s)",
  "begin perform ml_p4g0.need(not s ? 'godSpawn' and not exists(select 1 from ml_p4g0.arr(s->'players') x where x ?| array['godState','godBirth']),'G0未启用神角色');perform ml_p4g0.need(ml_p4g0.p4a_valid(s)");
 return s;
}
for(const f of functions.values()){
 if(!f.name.startsWith('ml_p4d.'))continue;
 const body=f.raw.replaceAll("'web-v0.1.24'","'web-v0.1.25'").replaceAll('ml_p4d.','ml_p4g0.');
 out+=graph(f.name.split('.')[1],body)+'\n';
}
assert(!/\bml_p4[abcd]\./.test(out),'All G0 graph references must be isolated');
out+=helper+'\n';
function route(name,condition,args){
 const raw=latest('ml_private.'+name),alias='p4g0_pre_'+name;
 out+=replace(raw,'function ml_private.'+name+'(','function ml_private.'+alias+'(')+'\n';
 const head=raw.slice(0,raw.indexOf(' as $$')).replace(/language (?:sql|plpgsql)/,'language plpgsql');
 const call=/returns void/.test(head)?'perform':'return';
 out+=head+` as $$begin if ${condition} then ${call} ml_p4g0.${name}(${args});else ${call} ml_private.${alias}(${args});end if;end$$;\n`;
}
const game="s->>'version'='web-v0.1.25'",draft="r.draft->>'catalogVersion'='web-v0.1.25'",either="r.game->>'version'='web-v0.1.25' or "+draft;
for(const row of [
 ['dispatch',"previous->>'version'='web-v0.1.25'",'previous,cmd,at'],
 ['create_game',"setup->>'ruleVersion'='web-v0.1.25'",'setup,at'],
 ['dispatch_draft',"previous->>'catalogVersion'='web-v0.1.25'",'previous,cmd,at'],
 ['draft_view',"s->>'catalogVersion'='web-v0.1.25'",'s,viewer'],
 ['public_view',game,'s,viewer'],['watch_view',either,'r,w,at'],
 ['stage3_complete_draft',draft,'r,at'],['refresh_room',either,'r,at'],
 ['stage4_create_draft','true','mode,random_state,at'],
 ['p3g_enabled',game,'s'],['validate',game,'s']
])route(...row);
out+=room(latest('ml_private.room_v1'))+'\n';
out+=latest('public.ml_health').replace('function public.ml_health(','function ml_private.p4g0_v24_health(')+'\n';
const required=['g0_initial()','g0_record_loss(jsonb,integer)','g0_awaken(jsonb,integer,numeric)',
 'g0_before_death(jsonb,integer)','g0_settle(jsonb,integer,integer)','g0_spawn_cells(jsonb,integer)',
 'g0_spawn_begin(jsonb,bigint)','g0_spawn_pick(jsonb,integer,text,bigint)','g0_require_off(boolean)','stage4_create_draft(text,jsonb,double precision)','dispatch(jsonb,jsonb,double precision)',
 'stage3_complete_draft(ml_private.rooms,bigint)','p4d_carry_choose(jsonb,jsonb)','p4c_rescue_begin(jsonb,integer,jsonb,double precision)'];
const checks=required.map(sig=>"to_regprocedure('ml_p4g0."+sig+"') is not null").join('\n and ');
out+=`create or replace function public.ml_health() returns jsonb language sql security definer set search_path=pg_catalog,ml_private as $$
 with h as (select ml_private.p4g0_v24_health() v),
 c as (select (select value from ml_private.catalog where key='ruleset:${version}') profile),
 g as (select count(*) total,count(*) filter(where value->'enabled'='true'::jsonb) enabled,
      bool_and(value->'enabled'='false'::jsonb and value ? 'enabled') disabled
      from c,jsonb_each(case when jsonb_typeof(profile#>'{p4,gods}')='object' then profile#>'{p4,gods}' else '{}'::jsonb end)),
 r as (select coalesce((v->>'ok')::boolean and (v->>'p4DReady')::boolean
 and total=16 and disabled and enabled=0 and profile#>'{p4,enabledGodIds}'='[]'::jsonb
 and profile='${encoded}'::jsonb and ${checks},false) ready from h,c,g)
 select v||jsonb_build_object('ok',ready,'ruleVersion','${version}','classicRuleVersion','${version}',
  'engineRevision',36,'p4G0Ready',ready,'courseDefinitions',8,'godDefinitions',enabled,
  'godCatalogDefinitions',total,'p4CatalogSha256','${hash(JSON.stringify(profile))}') from h,r,g$$;
revoke all on all functions in schema ml_p4g0 from public,anon,authenticated;
revoke all on all functions in schema ml_private from public,anon,authenticated;
`;
assert(!/insert into ml_p4g0\.(?:archives|rooms|catalog|receipts|intakes)\(/i.test(out),'Retain private tables');
out=out.replace(/[\t ]+$/gm,'');
if(process.argv.includes('--check'))assert.equal(await sql(file),out,file+' differs from generator');
else await writeFile(file,out);
console.log('036: isolated G0 v25, eight courses, sixteen references, no enabled gods; no DB contacted.');
