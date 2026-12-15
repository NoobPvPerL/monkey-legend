import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
import {patchG4,requiredG4} from './p4-g4-patches.mjs';

const version='web-v0.1.29', file='database/migrations/040_p4_g4.sql';
const sql=async p=>(await readFile(p,'utf8')).replaceAll('\r\n','\n');
const hash=s=>createHash('sha256').update(s).digest('hex');
const before=await sql('database/migrations/039_p4_g3.sql');
assert.equal(hash(before),'311b36458e11a5339d8737f63ebf9bbb34d5f652f71949aeb1522d6c5bb6ab8f','Expected frozen G3 authority');
const helper=await sql('database/engine/p4-g4.sql');
const board=await sql('database/engine/p4-g4-tokens.sql');
const functions=new Map();
for(const m of before.matchAll(/create or replace function ((?:ml_p4g3|ml_private|public)\.\w+)\([\s\S]*?\$\$;/gi)){
 const key=m[0].slice(0,m[0].search(/\breturns\b/i)).replace(/\s+/g,' ').trim();
 functions.set(key,{name:m[1],raw:m[0]});
}
const latest=name=>{
 const matches=[...functions.values()].filter(f=>f.name===name);
 assert.equal(matches.length,1,'Unambiguous '+name);
 return matches[0].raw;
};
const replace=(s,from,to)=>{
 assert.equal(s.split(from).length,2,'Missing or ambiguous SQL anchor: '+String(from).slice(0,120));
 return s.replace(from,()=>to);
};
const bundle=await build({entryPoints:['packages/game-data/src/index.ts'],bundle:true,write:false,format:'esm',platform:'node'});
const d=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const old=JSON.parse(before.match(/values\('ruleset:web-v0\.1\.28','((?:[^']|'')*)'::jsonb\)/)[1].replaceAll("''","'"));
const runtime=d.runtimeForVersion(version),gods=d.godCatalogForVersion(version),enabledGodIds=d.enabledGodIdsForVersion(version);
const priorGods=['god-003','god-006','god-009','god-010','god-005','god-007','god-013','god-014','god-001','god-002','god-012','god-015'];
const newGods=['god-004','god-008','god-011','god-016'];
const enable=[...priorGods,...newGods];
assert.equal(version,d.P4_G4_RULE_VERSION);
assert.equal(runtime.characterIds.length,69);
assert.deepEqual(runtime.characterIds.slice(0,65),old.runtimeData.characterIds);
assert.deepEqual([...runtime.characterIds.slice(65)].sort(),newGods.slice().sort());
assert.deepEqual(runtime.allCards,old.runtimeData.allCards);
assert.equal(hash(JSON.stringify(runtime.cards)),hash(JSON.stringify(old.runtimeData.cards)));
assert.deepEqual(runtime.cardTags,old.runtimeData.cardTags);
assert.deepEqual([...enabledGodIds].sort(),enable.slice().sort());
assert.equal(Object.keys(gods).length,16);
for(const [id,g] of Object.entries(gods)){
 assert.equal(g.id,id);assert.equal(g.enabled,enable.includes(id));assert.equal(g.hp,g.maxHp);
 assert.equal(g.faction,'中立');assert.equal(runtime.characterIds.includes(id),g.enabled);
 if(newGods.includes(id))assert.equal(g.hp,id==='god-011'||id==='god-016'?2:3);
}
const profile={...old,manifest:d.ruleManifest(version),mapDefinition:d.mapForVersion(version),environment:d.environmentForVersion(version),
 sourceCatalog:d.sourceCatalogForVersion(version),runtimeData:runtime,locationPolicy:d.classicLocationPolicy(version),
 characterTraits:Object.fromEntries(runtime.characterIds.map(id=>[id,d.characterTraitsForVersion(version,id)])),
 p4:{...old.p4,batch:'G4',courses:d.P4_D_COURSES,gods,enabledGodIds,capabilities:{...old.p4.capabilities,godAwakening:true}}};
const encoded=JSON.stringify(profile).replaceAll("'","''");
let out=`-- G4 v29 / revision 40. A new explicit god-room match uses v29.
-- Saved v25/v26/v27/v28 games/drafts and all migration bytes 000–039 remain unchanged.
DO $$DECLARE current_health jsonb:=public.ml_health();verified_039 jsonb:=current_health;BEGIN
 IF current_health->>'engineRevision'='40' and to_regprocedure('ml_private.p4g4_v28_health()') is not null THEN
  EXECUTE 'select ml_private.p4g4_v28_health()' INTO verified_039;
 END IF;
 IF NOT coalesce(verified_039 @> '{"ok":true,"p4G3Ready":true,"engineRevision":39}'::jsonb,false)
  OR coalesce((current_health->>'engineRevision')::int,0) not in (39,40)
 THEN RAISE EXCEPTION 'Apply complete 039 before 040'; END IF;
 END$$;
DO $$BEGIN IF EXISTS(select 1 from ml_private.catalog where key='ruleset:${version}' and value<>'${encoded}'::jsonb)
 THEN RAISE EXCEPTION 'P4 G4 catalog conflict; never overwrite saved rules'; END IF; END$$;
create schema if not exists ml_p4g4;
revoke all on schema ml_p4g4 from public,anon,authenticated;
select set_config('check_function_bodies','off',true);
insert into ml_private.catalog(key,value) values('ruleset:${version}','${encoded}'::jsonb) on conflict(key) do nothing;
`;

const g2roles=priorGods.map(id=>"'"+id+"'").join(',');
const allroles=enable.map(id=>"'"+id+"'").join(',');
for(const f of functions.values()){
 if(!f.name.startsWith('ml_p4g3.'))continue;
 const name=f.name.split('.')[1];
 if(['g3_require_catalog','g3_authority_complete'].includes(name))continue;
 const body=f.raw.replaceAll("'web-v0.1.28'","'web-v0.1.29'").replaceAll('ml_p4g3.','ml_p4g4.')
  .replaceAll(g2roles,allroles);
 out+=patchG4(name,body,replace)+'\n';
}
assert(!/\bml_p4(?:[abcd]|g[0123])\./.test(out),'All G4 graph references must be isolated');
out+=helper+'\n'+board+'\n';

function route(name,condition,args){
 const raw=latest('ml_private.'+name),alias='p4g4_pre_'+name;
 out+=replace(raw,'function ml_private.'+name+'(','function ml_private.'+alias+'(')+'\n';
 const head=raw.slice(0,raw.indexOf(' as $$')).replace(/language (?:sql|plpgsql)/,'language plpgsql');
 const call=/returns void/.test(head)?'perform':'return';
 if(name==='watch_view'){
  out+=head+` as $$begin return case when ${condition} then ml_p4g4.watch_view(r,w,at)||jsonb_build_object('godsEnabled',ml_p4g1.g1_configured(r.id)) else ml_private.${alias}(r,w,at) end;end$$;\n`;
  return;
 }
 out+=head+` as $$begin if ${condition} then ${call} ml_p4g4.${name}(${args});else ${call} ml_private.${alias}(${args});end if;end$$;\n`;
}
const game="s->>'version'='web-v0.1.29'",draft="r.draft->>'catalogVersion'='web-v0.1.29'",either="r.game->>'version'='web-v0.1.29' or "+draft;
for(const row of [
 ['dispatch',"previous->>'version'='web-v0.1.29'",'previous,cmd,at'],
 ['create_game',"setup->>'ruleVersion'='web-v0.1.29'",'setup,at'],
 ['dispatch_draft',"previous->>'catalogVersion'='web-v0.1.29'",'previous,cmd,at'],
 ['draft_view',"s->>'catalogVersion'='web-v0.1.29'",'s,viewer'],
 ['public_view',game,'s,viewer'],['watch_view',either,'r,w,at'],
 ['stage3_complete_draft',draft,'r,at'],['refresh_room',either,'r,at'],
 ['p3g_enabled',game,'s'],['validate',game,'s']
])route(...row);
let room=latest('ml_private.room_v1')
 .replaceAll('ml_p4g3.g3_require_catalog()','ml_p4g4.g4_require_catalog()')
 .replaceAll('ml_p4g3.stage4_create_draft(','ml_p4g4.stage4_create_draft(')
 .replaceAll("'web-v0.1.27','web-v0.1.28')","'web-v0.1.27','web-v0.1.28','web-v0.1.29')")
 .replaceAll("r.game->>'version'='web-v0.1.28' and (k=","r.game->>'version' in ('web-v0.1.28','web-v0.1.29') and (k=");
out+=patchG4('room_v1',room,replace)+'\n';
out+=latest('public.ml_health').replace('function public.ml_health(','function ml_private.p4g4_v28_health(')+'\n';
const required=['g0_initial()','g1_valid(jsonb)','g2_valid(jsonb)','g3_valid(jsonb)',
 'stage4_create_draft(text,jsonb,double precision)','dispatch(jsonb,jsonb,double precision)',
 'stage3_complete_draft(ml_private.rooms,bigint)','p4c_rescue_begin(jsonb,integer,jsonb,double precision)',...requiredG4];
const checks=required.map(sig=>"to_regprocedure('ml_p4g4."+sig+"') is not null").join('\n and ');
out+=`create or replace function public.ml_health() returns jsonb language sql security definer set search_path=pg_catalog,ml_private as $$
 with h as (select ml_private.p4g4_v28_health() v),
 c as (select (select value from ml_private.catalog where key='ruleset:${version}') profile),
 g as (select count(*) total,count(*) filter(where value->'enabled'='true'::jsonb) enabled,
      bool_and(value ? 'enabled' and (value->>'enabled')::boolean=(key in (${allroles}))) exact
      from c,jsonb_each(case when jsonb_typeof(profile#>'{p4,gods}')='object' then profile#>'{p4,gods}' else '{}'::jsonb end)),
 r as (select coalesce((v->>'ok')::boolean and (v->>'p4G3Ready')::boolean
 and total=16 and exact and enabled=16 and profile='${encoded}'::jsonb
 and ml_p4g4.g4_authority_complete() and ${checks},false) ready from h,c,g)
 select v||jsonb_build_object('ok',ready,'ruleVersion','${version}','classicRuleVersion','${version}',
  'engineRevision',40,'p4G4Ready',ready,'courseDefinitions',8,'godDefinitions',enabled,
  'godCatalogDefinitions',total,'p4CatalogSha256','${hash(JSON.stringify(profile))}') from h,r,g$$;
revoke all on all functions in schema ml_p4g4 from public,anon,authenticated;
revoke all on all functions in schema ml_private from public,anon,authenticated;
`;
out=out.replace(/[\t ]+$/gm,'');
if(process.argv.includes('--check'))assert.equal(hash(await sql(file)),hash(out),file+' differs from generator');
else await writeFile(file,out);
console.log('040 G4 candidate SHA-256: '+hash(out));
