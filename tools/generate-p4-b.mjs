import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
const version='web-v0.1.22',file='database/migrations/033_p4_courses_b.sql',a=(await readFile('database/migrations/032_p4_courses_a.sql','utf8')).replaceAll('\r\n','\n');
const functions=new Map();
for(const m of a.matchAll(/create or replace function ((?:ml_p4a|ml_private|public)\.\w+)\([\s\S]*?\$\$;/gi))functions.set(m[0].slice(0,m[0].search(/\breturns\b/i)).replace(/\s+/g,' ').trim(),{name:m[1],raw:m[0]});
const helper=(await readFile('database/engine/p4-b.sql','utf8')).replaceAll('\r\n','\n'),names=new Set([...functions.values()].filter(f=>f.name.startsWith('ml_p4a.')).map(f=>f.name.split('.')[1]));
for(const m of helper.matchAll(/function ml_p4b\.(\w+)\(/g))names.add(m[1]);
const latest=(name)=>{const f=[...functions.values()].filter(f=>f.name===name);assert.equal(f.length,1,'Unambiguous '+name);return f[0].raw;};
const bundled=await build({entryPoints:['packages/game-data/src/index.ts'],bundle:true,write:false,format:'esm',platform:'node'}),data=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].contents).toString('base64'));
const old=JSON.parse(a.match(/values\('ruleset:web-v0\.1\.21','((?:[^']|'')*)'::jsonb\)/)[1].replaceAll("''","'")),runtime=data.runtimeForVersion(version);
const profile={...old,manifest:data.ruleManifest(version),mapDefinition:data.mapForVersion(version),environment:data.environmentForVersion(version),sourceCatalog:data.sourceCatalogForVersion(version),runtimeData:runtime,locationPolicy:data.classicLocationPolicy(version),characterTraits:Object.fromEntries(runtime.characterIds.map(id=>[id,data.characterTraitsForVersion(version,id)])),p4:{...old.p4,batch:'B',courses:data.P4_B_COURSES,capabilities:{courseAcquisition:true,courseUse:true,godAcquisition:false,godAwakening:false,godFall:false}}};
assert.equal(runtime.characterIds.length,53);assert.equal(runtime.allCards.length,191);assert.equal(Object.keys(runtime.cards).length,76);
const encoded=JSON.stringify(profile).replaceAll("'","''"),hash=createHash('sha256').update(JSON.stringify(profile)).digest('hex');
const replace=(s,from,to)=>{assert(s.includes(from),'Missing B patch '+from.slice(0,100));return s.replaceAll(from,()=>to);};
let out=`-- Owner-approved P4 B: v22/revision33. A and its saved rules remain frozen.\nDO $$BEGIN IF coalesce((public.ml_health()->>'engineRevision')::int,0)<32 THEN RAISE EXCEPTION 'Apply complete32 before33';END IF;END$$;\nDO $$BEGIN IF EXISTS(select 1 from ml_private.catalog where key='ruleset:${version}' and value<>'${encoded}'::jsonb) THEN RAISE EXCEPTION 'P4 B catalog conflict; never overwrite saved rules';END IF;END$$;\ncreate schema if not exists ml_p4b;\nrevoke all on schema ml_p4b from public,anon,authenticated;\nselect set_config('check_function_bodies','off',true);\ninsert into ml_private.catalog(key,value) values('ruleset:${version}','${encoded}'::jsonb) on conflict(key) do nothing;\n`;
function patch(name,raw){
 let s=raw.replaceAll("'web-v0.1.21'","'web-v0.1.22'").replaceAll(/\bml_p4a\.(\w+)\(/g,(whole,n)=>names.has(n)?'ml_p4b.'+n+'(':whole);
 if(['p4a_initialize','p4a_valid','p4a_course_pick','validate_draft'].includes(name))s=s.replaceAll("'course-001','course-005'","'course-001','course-002','course-003','course-005'");
 if(['p4a_course_offer','validate_draft'].includes(name))s=s.replaceAll('["course-001","course-005","none"]','["course-001","course-002","course-003","course-005","none"]');
 if(name==='p4a_initialize')s=replace(s,'for a in 0..3 loop s:=',`s:=jsonb_set(s,'{p4,b}',jsonb_build_object('rageUntil','[0,0,0,0]'::jsonb,'militaryUntil','[0,0,0,0]'::jsonb,'rageReadyAt','[0,0,0,0]'::jsonb,'militaryReadyAt','[0,0,0,0]'::jsonb));for a in 0..3 loop s:=`);
 if(name==='p4a_valid')s=replace(s,"if jsonb_typeof(p)<>'object'", "if not ml_p4b.p4b_valid(s) then return false;end if;if jsonb_typeof(p)<>'object'");
 if(name==='p4a_actions'||name==='p4a_public')s=s.replace('function ml_p4b.'+name+'(','function ml_p4b.'+name+'_base(');
 if(name==='p3g_dispatch_core')s=replace(s,'ml_p4b.p4a_execute(s,cmd,at)','ml_p4b.p4b_course(s,cmd,at)');
 if(name==='classic_environment')s=replace(s,"loss:=least((p->>'hp')::numeric,greatest(0,amount-(p->>'shield')::numeric));", "loss:=least((p->>'hp')::numeric,greatest(0,ml_p4b.p4b_amount(s,jsonb_build_object('target',a,'amount',amount,'source',null),false)-(p->>'shield')::numeric));");
 if(name==='stage4_prepare_hit'){
  s=replace(s,'h:=ml_p4b.p3f_modifiers(s,h);',"if not ml_p4b.p4b_rage_allowed(s,h) then return s||jsonb_build_object('_hit',null);end if;h:=ml_p4b.p3f_modifiers(s,h);");
  s=replace(s,'return ml_p4b.p3g_cube_boost(s,h);',"s:=ml_p4b.p3g_cube_boost(s,h);h:=s->'_hit';return s||jsonb_build_object('_hit',h||jsonb_build_object('amount',ml_p4b.p4b_amount(s,h,ml_p4b.p4b_weakened(s,h))));");
 }
 if(name==='p3h_cooperate_task')s=replace(s,"||(d->>'amount')","||trim_scale((d->>'amount')::numeric)");
 if(name==='p3f_damage_frame')s=replace(s,'end if;idx:=idx+1;','end if;s:=ml_p4b.p4b_lifesteal(s,h,loss);idx:=idx+1;');
 return s;
}
for(const f of functions.values())if(f.name.startsWith('ml_p4a.'))out+=patch(f.name.split('.')[1],f.raw)+'\n';
out+=helper+'\n';
function route(name,condition,args){const raw=latest('ml_private.'+name),alias='p4b_v21_'+name;out+=raw.replace('function ml_private.'+name+'(','function ml_private.'+alias+'(')+'\n';const head=raw.slice(0,raw.indexOf(' as $$')).replace(/language (?:sql|plpgsql)/,'language plpgsql'),v=/returns void/.test(head);out+=head+` as $$begin if ${condition} then ${v?'perform':'return'} ml_p4b.${name}(${args});else ${v?'perform':'return'} ml_private.${alias}(${args});end if;end$$;\n`;}
for(const [name,condition,args] of [['dispatch',"previous->>'version'='web-v0.1.22'",'previous,cmd,at'],['create_game',"setup->>'ruleVersion'='web-v0.1.22'",'setup,at'],['dispatch_draft',"previous->>'catalogVersion'='web-v0.1.22'",'previous,cmd,at'],['draft_view',"s->>'catalogVersion'='web-v0.1.22'",'s,viewer'],['public_view',"s->>'version'='web-v0.1.22'",'s,viewer'],['watch_view',"r.game->>'version'='web-v0.1.22' or r.draft->>'catalogVersion'='web-v0.1.22'",'r,w,at'],['stage3_complete_draft',"r.draft->>'catalogVersion'='web-v0.1.22'",'r,at'],['refresh_room',"r.game->>'version'='web-v0.1.22' or r.draft->>'catalogVersion'='web-v0.1.22'",'r,at'],['stage4_create_draft','true','mode,random_state,at'],['p3g_enabled',"s->>'version'='web-v0.1.22'",'s'],['validate',"s->>'version'='web-v0.1.22'",'s']])route(name,condition,args);
out+=replace(latest('ml_private.room_v1'),"command->>'type'='course' and r.game->>'version'='web-v0.1.21'","command->>'type'='course' and r.game->>'version' in ('web-v0.1.21','web-v0.1.22')")+'\n';
out+=latest('public.ml_health').replace('function public.ml_health(','function ml_private.p4b_v21_health(')+'\n';
out+=`create or replace function public.ml_health() returns jsonb language sql security definer set search_path=pg_catalog,ml_private as $$with h as(select ml_private.p4b_v21_health() v),r as(select coalesce((v->>'ok')::boolean and (v->>'p4AReady')::boolean and exists(select 1 from ml_private.catalog where key='ruleset:${version}' and value='${encoded}'::jsonb) and to_regprocedure('ml_p4b.p4b_weakened(jsonb,jsonb)') is not null and to_regprocedure('ml_p4b.p4b_course(jsonb,jsonb,double precision)') is not null and to_regprocedure('ml_p4b.p4b_lifesteal(jsonb,jsonb,numeric)') is not null,false) ready from h) select v||jsonb_build_object('ok',ready,'ruleVersion','${version}','classicRuleVersion','${version}','engineRevision',33,'p4BReady',ready,'courseDefinitions',4,'godDefinitions',0,'p4CatalogSha256','${hash}') from h,r$$;\nrevoke all on all functions in schema ml_p4b from public,anon,authenticated;\nrevoke all on all functions in schema ml_private from public,anon,authenticated;\n`;
assert(!/insert into ml_p4b\.(?:archives|rooms|catalog|receipts|intakes)\(/i.test(out),'Table namespace must remain ml_private');
out=out.replace(/[\t ]+$/gm,'');if(process.argv.includes('--check'))assert.equal(await readFile(file,'utf8'),out,file+' differs from generator');else await writeFile(file,out);
console.log('033: P4 B, v22; closed private engine and four nonphysical courses. No database contacted.');
