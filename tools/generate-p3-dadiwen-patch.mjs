import {readFile,readdir,writeFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {replace} from './p3-patch.mjs';
// Successor composition reads immutable000–030; it never edits predecessors.
const bundle=await build({entryPoints:['packages/game-data/src/index.ts'],bundle:true,write:false,format:'esm',platform:'node'});
const d=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const previous=await readFile('database/migrations/030_p3_batch_h.sql','utf8');
const old=JSON.parse(previous.match(/values\('ruleset:web-v0\.1\.19','([\s\S]*?)'::jsonb\)/)[1].replaceAll("''","'"));
const v='web-v0.1.20',runtime=d.runtimeForVersion(v),path='database/migrations/031_p3_dadiwen.sql';
const transcript=(await readFile('docs/cards/角色牌.md','utf8')).replaceAll('\r\n','\n');
const original=JSON.parse(await readFile('packages/game-data/src/p3-dadiwen-source.json','utf8')).characters['character-008'];
const block=transcript.split('## character-008 · ')[1]?.split('\n## ')[0];
if(!block||block.split('\n')[0]!==original.name||block.match(/### 能力文本（牌面）\n([\s\S]*?)(?=\n### )/)?.[1].trim()!==original.text||original.printedHp!=='5'||original.spawnRegion!=='办公室')throw Error('Dadiwen original-source drift');
if(runtime.characterIds.length!==53||!runtime.characterIds.includes('character-008')||runtime.allCards.length!==191||Object.keys(runtime.cards).length!==76)throw Error('Dadiwen content boundary mismatch');
const profile={manifest:d.ruleManifest(v),mapDefinition:d.mapForVersion(v),environment:d.environmentForVersion(v),sourceCatalog:d.sourceCatalogForVersion(v),runtimeData:runtime,locationPolicy:d.classicLocationPolicy(v),characterTraits:Object.fromEntries(runtime.characterIds.map(id=>[id,d.characterTraitsForVersion(v,id)])),p3:{...old.p3,characters:[...old.p3.characters,'character-008'],dadiwen:true}};
const functions=new Map();
for(const file of (await readdir('database/migrations')).filter(f=>/^\d{3}_/.test(f)&&Number(f.slice(0,3))<=30).sort())for(const m of (await readFile('database/migrations/'+file,'utf8')).replaceAll('\r\n','\n').matchAll(/create or replace function ((?:ml_private|public)\.\w+)\([\s\S]*?\$\$;/gi))functions.set(m[0].slice(0,m[0].indexOf(' returns ')),{name:m[1],raw:m[0]});
let out=`-- Dadiwen v20; owner-approved2026-10-23. Frozen000–030 and all saved states/catalogs remain unchanged.\nDO $$BEGIN IF coalesce((public.ml_health()->>'engineRevision')::int,0)<30 THEN RAISE EXCEPTION 'Apply complete30 before31';END IF;END$$;\n`;
out+=`DO $$BEGIN IF EXISTS(select 1 from ml_private.catalog where key='ruleset:${v}' and value<>'${JSON.stringify(profile).replaceAll("'","''")}'::jsonb) THEN RAISE EXCEPTION 'Dadiwen catalog conflict; never overwrite saved rules';END IF;END$$;\n`;
out+=await readFile('database/engine/p3-dadiwen.sql','utf8');
out+=`insert into ml_private.catalog(key,value) values('ruleset:${v}','${JSON.stringify(profile).replaceAll("'","''")}'::jsonb) on conflict(key) do nothing;\n`;
for(const {name,raw} of functions.values()){
 if(name==='public.ml_health')continue;
 let body=raw.replace(/\b((?:not\s+)?in\s*\([^)]*)'web-v0\.1\.19'(\s*\))/g,"$1'web-v0.1.19','web-v0.1.20'$2")
  .replace(/(->>'(?:version|catalogVersion|ruleVersion)')\s*=\s*'web-v0\.1\.19'/g,"$1 in ('web-v0.1.19','web-v0.1.20')")
  .replace(/(->>'(?:version|catalogVersion|ruleVersion)')\s*<>\s*'web-v0\.1\.19'/g,"$1 not in ('web-v0.1.19','web-v0.1.20')")
  .replace(/\b([a-z_][a-z0-9_]*)\s*=\s*'web-v0\.1\.19'/g,"$1 in ('web-v0.1.19','web-v0.1.20')");
 const n=name.split('.')[1];
 if(n==='stage4_create_draft')body=body.replaceAll("'web-v0.1.19'","'web-v0.1.20'");
 if(n==='pump')body=replace(body,"exit when jsonb_array_length(s->'queue')=0;","if ml_private.p3dw_enabled(s) and jsonb_array_length(s->'queue')=0 and not ml_private.stage3_alive(s,(s->>'active')::int) then s:=ml_private.finish(s,false,at);if s->>'phase'<>'over' then s:=jsonb_set(s,'{queue}',jsonb_build_array(jsonb_build_object('kind','next')));continue;end if;end if;exit when jsonb_array_length(s->'queue')=0;");
 if(n==='p3h_active_choice')body=replace(body,"kind in (","kind in ('dadiwen-ap',");
 if(n==='p3h_choice_label')body=replace(body,"case kind when","case kind when 'dadiwen-ap' then '语汶：免费获得2AP' when");
 if(n==='playtest_role_choice')body=replace(body,'select (','select (ml_private.p3dw_enabled(s) and kind=\'dadiwen-ap\') or (');
 if(n==='p3f_complete_damage')body=replace(body,'||ml_private.p3h_ren_injuries(s,injured)', '||ml_private.p3h_ren_injuries(s,injured)||ml_private.p3dw_injuries(s,injured)');
 if(n==='stage3_handle_task')body=body.replace(/\bbegin\b/i,"begin if ml_private.p3dw_enabled(s) and t->>'action'='dadiwen-ap' then return ml_private.p3dw_task(s,t,at);end if;");
 if(n==='choose_before_stage4')body=replace(body,'s:=ml_private.p3h_gear_choose(s,cmd,at,timeout);',"s:=ml_private.p3dw_choose(s,cmd,at,timeout);if s->>'_hHandled'<>'true' then s:=s-'_hHandled';s:=ml_private.p3h_gear_choose(s,cmd,at,timeout);end if;");
 if(n==='stage3_elbow_cells'||n==='stage3_collision_path')body=body.replace(/\bbegin\b/i,"begin if ml_private.p3dw_strong(s,target,card_user) then return '[]'::jsonb;end if;");
 if(n==='stage4_movement_task')body=replace(body,"if target=a or", "if ml_private.p3dw_strong(s,target,a) or target=a or");
 if(n==='stage4_movement_choose')body=replace(body,'perform ml_private.need(card is not null and', 'perform ml_private.need(not ml_private.p3dw_strong(s,target,a) and card is not null and');
 if(body!==raw)out+=body+'\n';
}
let health=[...functions.values()].find(f=>f.name==='public.ml_health').raw;
health=health.replaceAll('ruleset:web-v0.1.19','ruleset:web-v0.1.20').replaceAll("'web-v0.1.19'","'web-v0.1.20'").replace("'engineRevision',30","'engineRevision',31").replace("'characterDefinitions',52","'characterDefinitions',53").replace("characterIds}')=52","characterIds}')=53");
health=replace(health,'count(*)=19 from ml_private.catalog','count(*)=20 from ml_private.catalog');
health=replace(health,"'ruleset:web-v0.1.18','ruleset:web-v0.1.20'","'ruleset:web-v0.1.18','ruleset:web-v0.1.19','ruleset:web-v0.1.20'");
health=health.replaceAll(JSON.stringify(old.p3.characters),JSON.stringify(profile.p3.characters));
health=replace(health,"value#>>'{p3,batchH}'='true'","value#>>'{p3,batchH}'='true' and value#>>'{p3,dadiwen}'='true'");
health=replace(health,'as ready)',"and to_regprocedure('ml_private.p3dw_strong(jsonb,integer,integer)') is not null and to_regprocedure('ml_private.p3dw_injuries(jsonb,jsonb)') is not null and to_regprocedure('ml_private.p3dw_choose(jsonb,jsonb,double precision,boolean)') is not null as ready)");
health=replace(health,"'engine','postgresql'","'dadiwenReady',ready,'engine','postgresql'");
out+=health+'\nrevoke all on all functions in schema ml_private from public,anon,authenticated;\n';
out=out.replaceAll('\r\n','\n').replace(/[\t ]+$/gm,'');
if(process.argv.includes('--check')){if(await readFile(path,'utf8')!==out)throw Error(path+' differs from generator');}else await writeFile(path,out);
console.log('031: Dadiwen v20,53 roles,191 physical cards; no database contacted.');
