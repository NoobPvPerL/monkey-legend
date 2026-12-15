import {readFile,readdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
// All runtime predecessors remain in ml_private; v21 uses a closed clone of
// their latest function graph in ml_p4a. Only typed entry routers are replaced.
const version='web-v0.1.21',file='database/migrations/032_p4_courses_a.sql';
const functions=new Map();
for(const f of (await readdir('database/migrations')).filter(f=>/^\d{3}_.*\.sql$/.test(f)&&Number(f.slice(0,3))<=31).sort()){
 const sql=(await readFile('database/migrations/'+f,'utf8')).replaceAll('\r\n','\n');
 for(const m of sql.matchAll(/create or replace function ((?:ml_private|public)\.\w+)\([\s\S]*?\$\$;/gi))functions.set(m[0].slice(0,m[0].search(/\breturns\b/i)).replace(/\s+/g,' ').trim(),{name:m[1],raw:m[0]});
}
const privateNames=new Set([...functions.values()].filter(f=>f.name.startsWith('ml_private.')).map(f=>f.name.split('.')[1]));
const helperSQL=(await readFile('database/engine/p4-a.sql','utf8')).replaceAll('\r\n','\n');
for(const m of helperSQL.matchAll(/create or replace function ml_p4a\.(\w+)\(/gi))privateNames.add(m[1]);
const latest=name=>{const matches=[...functions.values()].filter(f=>f.name==='ml_private.'+name);assert.equal(matches.length,1,'Unambiguous router '+name);return matches[0].raw;};
const bundled=await build({entryPoints:['packages/game-data/src/index.ts'],bundle:true,write:false,format:'esm',platform:'node'}),d=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].contents).toString('base64'));
const runtime=d.runtimeForVersion(version),old=JSON.parse((await readFile('database/migrations/031_p3_dadiwen.sql','utf8')).match(/values\('ruleset:web-v0\.1\.20','([\s\S]*?)'::jsonb\)/)[1].replaceAll("''","'"));
const profile={...old,manifest:d.ruleManifest(version),mapDefinition:d.mapForVersion(version),environment:d.environmentForVersion(version),sourceCatalog:d.sourceCatalogForVersion(version),runtimeData:runtime,locationPolicy:d.classicLocationPolicy(version),characterTraits:Object.fromEntries(runtime.characterIds.map(id=>[id,d.characterTraitsForVersion(version,id)])),p4:{batch:'A',courses:d.P4_A_COURSES,physicalCoursePool:false,physicalBasicCards:191}};
assert.equal(runtime.characterIds.length,53);assert.equal(runtime.allCards.length,191);assert.equal(Object.keys(runtime.cards).length,76);
const replace=(s,a,b)=>{assert(s.includes(a),'Missing P4 patch '+a.slice(0,120));return s.replaceAll(a,()=>b);};
function halfCasts(raw){
 // Rewrite only scalar health reads; actor, revision, identity and RNG remain
 // integers. Matching balanced parentheses also covers array-path HP reads.
 let s=raw;const edits=[];
 for(const m of s.matchAll(/\)\s*::(?:integer|int)\b/g)){
  let depth=1,start=m.index-1,quote=false;
  for(;start>=0;start--){const c=s[start];if(c==="'"){if(s[start-1]==="'"){start--;continue;}quote=!quote;continue;}if(quote)continue;if(c===')')depth++;if(c==='('&&--depth===0)break;}
  if(start<0)continue;const expr=s.slice(start,m.index+1);
  if(/'(?:hp|maxHp|shield|loss|amount|damage|hpLoss|maxHpLoss|wounds|unlimitedCeil)'|\{(?:prepared,(?:blocked|remaining)|stage3,f,(?:wounds|unlimitedCeil))/.test(expr))edits.push([m.index+1,m.index+m[0].length,'::numeric']);
 }
 for(const [a,b,v] of edits.reverse())s=s.slice(0,a)+v+s.slice(b);
 // Numeric formal parameters preserve fractional actual loss and healing.
 s=s.replace(/\b(amount|loss|hp|max_hp|before_ap) integer\b/g,'$1 numeric');
 const scalars=new Set([...s.matchAll(/\b(\w+) (?:integer|int)\b/g)].map(m=>m[1]));
 const tainted=new Set([...s.matchAll(/\b(amount|loss|hp|max_hp) numeric\b/g)].map(m=>m[1]));
 for(let pass=0;pass<6;pass++)for(const m of s.matchAll(/\b(\w+)\s*(?:(?:integer|int)\s*)?:=([^;]+);/g)){
  if(!scalars.has(m[1]))continue;
  if(/::numeric/.test(m[2])&&/'(?:hp|maxHp|shield|loss|amount|damage|hpLoss|maxHpLoss|wounds|unlimitedCeil)'|prepared,(?:blocked|remaining)/.test(m[2])||[...tainted].some(v=>new RegExp('\\b'+v+'\\b').test(m[2])))tainted.add(m[1]);
 }
 if(/function ml_private\.p3h_observe_hp\(/.test(s))tainted.add('minhp');
 if(/function ml_private\.p3f_damage_frame\(/.test(s))for(const n of ['blocked','remaining','loss','prior','wound'])tainted.add(n);
 if(/function ml_private\.(?:p3f_healing|heal|heal_before_stage3)\(/.test(s))for(const n of ['cap','hp','old'])tainted.add(n);
 for(const v of tainted){s=s.replace(new RegExp('\\b'+v+' (?:integer|int)\\b','g'),v+' numeric');s=s.replace(new RegExp('\\|\\|'+v+'\\b','g'),'||trim_scale('+v+')');}
 s=s.replace(/\|\|\(2\*loss\)\|\|/g,'||trim_scale(2*loss)||').replace(/\|\|\(hp-old\)\|\|/g,'||trim_scale(hp-old)||');
 if(/function ml_private\.(?:p3f_healing|stage3_healing|location_food_heal|stage4_location_food)\(/.test(s))s=s.replace(/returns integer\b/,'returns numeric');
 // Validators use exact half-units, while non-health counters stay integral.
 s=s.replace(/(\([^()]*->>'(?:hp|maxHp)'\)::numeric)=trunc\(\1\)/g,'($1*2)=trunc($1*2)');
 if(/function ml_private\.p3f_valid\(/.test(s))s=s.replaceAll("(v#>>'{}')::numeric<>trunc((v#>>'{}')::numeric)","(v#>>'{}')::numeric*2<>trunc((v#>>'{}')::numeric*2)");
 if(/function ml_private\.p3f_jelly_health\(/.test(s))for(const v of ['hp','max_hp','amount'])s=s.replaceAll(v+'=trunc('+v+')',v+'*2=trunc('+v+'*2)');
 return s;
}
function patch(name,raw){
 let s=halfCasts(raw).replaceAll("'web-v0.1.20'","'web-v0.1.21'");
 if(name==='draft_offer')s=replace(s,"if (s->>'cursor')::int=4 then return s||jsonb_build_object('status','complete','offer',null);end if;","if (s->>'cursor')::int=4 then if not(s ? 'courses') then return ml_private.p4a_course_offer(s||jsonb_build_object('courses',jsonb_build_object('cursor',0,'selected','[null,null,null,null]'::jsonb)),at);end if;return s||jsonb_build_object('status','complete','offer',null);end if;");
 if(name==='draft_pick')s=s.replace(/\bbegin\b/i,"begin if s->>'status'='courses' then return ml_private.p4a_course_pick(s,chosen_id,at,timed_out);end if;");
 if(name==='dispatch_draft'){
  s=replace(s,"previous->>'status'='choosing'","previous->>'status' in ('choosing','courses')");
  s=replace(s,"s:=ml_private.int(s,3);s:=ml_private.draft_pick(s,o->'candidates'->>(s->>'_int')::int,(o->>'deadline')::double precision,true);s:=s-'_int';","if s->>'status'='courses' then s:=ml_private.draft_pick(s,'none',(o->>'deadline')::double precision,true);else s:=ml_private.int(s,3);s:=ml_private.draft_pick(s,o->'candidates'->>(s->>'_int')::int,(o->>'deadline')::double precision,true);s:=s-'_int';end if;");
 }
 if(name==='validate_draft'){
  // Validate the complete ordinary draft using the unchanged recursive branch.
  s=s.replace(/\bbegin\b/i,`begin if s ? 'courses' then perform ml_private.need(jsonb_array_length(s#>'{courses,selected}')=4 and (s#>>'{courses,cursor}')::int between 0 and 4 and not exists(select 1 from ml_private.arr(s#>'{courses,selected}') c where c<>'null'::jsonb and c#>>'{}' not in ('course-001','course-005')),'课程选择状态无效');perform ml_private.need((s->>'cursor')::int=4 and case when (s#>>'{courses,cursor}')::int=4 then s->>'status'='complete' and s->'offer'='null'::jsonb else s->>'status'='courses' and s#>'{offer,actor}'=s->'order'->(s#>>'{courses,cursor}')::int and s#>'{offer,id}'=s->'offerSerial' and s#>'{offer,candidates}'='["course-001","course-005","none"]'::jsonb end,'课程选择窗口无效');perform ml_private.validate_draft((s-'courses')||jsonb_build_object('status','complete','offer',null));return;end if;`);
 }
 if(name==='draft_view')s=replace(s,"'events',s->'events');","'events',s->'events')||case when s ? 'courses' then jsonb_build_object('courses',s->'courses') else '{}'::jsonb end;");
 if(name==='stage3_play_before_stage4'){
  s=replace(s,"perform ml_private.need(options->>'allowed'='true' and (options->>'required'<>'true' or cmd ? 'replacement') and (not (cmd ? 'replacement') or options->'cards' ? (cmd->>'replacement')),'请先选择合法装备替换对象');","perform ml_private.stage4_validate_equipment(s,cmd);");
  s=replace(s,"pending:=s#>'{cardStack,stack,-1}';","pending:=s#>'{cardStack,stack,-1}';if pending->'g' is not null and d->>'type'='equipment' then pending:=jsonb_set(pending,'{g,replacements}',coalesce(cmd->'replacements',case when cmd ? 'replacement' then jsonb_build_array(cmd->'replacement') else '[]'::jsonb end));end if;");
 }
 if(name==='stage3_complete_draft')s=replace(s,"if r.mode='team' then setup:=","setup:=setup||jsonb_build_object('courses',r.draft#>'{courses,selected}');if r.mode='team' then setup:=");
 if(['create_game','p3g_create_development','p3h_create_development'].includes(name))s=replace(s,"s:=ml_private.emit(s,'setup'","s:=ml_private.p4a_initialize(s,setup->'courses');s:=ml_private.emit(s,'setup'");
 if(name==='validate')s=replace(s,"begin perform ml_private.need(","begin perform ml_private.need(ml_private.p4a_valid(s),'P4课程状态无效');perform ml_private.need(");
 if(name==='stage3_gain_ap'){s=replace(s,"(p->>'ap')::int+amount-7","(p->>'ap')::int+amount-(7+ml_private.p4a_bonus(s,a))");s=replace(s,'need(amount>=0,','need(amount>=0 and amount=trunc(amount),');s=replace(s,"if (p->>'hp')","amount:=trim_scale(amount);if (p->>'hp')");}
 if(name==='stage3_overflow')s=replace(s,"n:=jsonb_array_length(p->'hand')-(p->>'hp')::numeric;","n:=jsonb_array_length(p->'hand')-ml_private.p4a_hand_limit(s,(a#>>'{}')::int);");
 if(name==='pump'){
  s=replace(s,"when 'next' then s:=ml_private.next_turn(s,at);",`when 'cleanup' then s:=ml_private.exercise_discard(s,s->'resolving');s:=s||jsonb_build_object('resolving','[]'::jsonb,'attack',null);s:=ml_private.finish(s,false,at);if s->>'phase'<>'over' then if ml_private.stage3_alive(s,(s->>'active')::int) then s:=ml_private.resume(jsonb_set(s,'{phase}','"action"'),at);else s:=ml_private.stage3_prepend(s,jsonb_build_array(jsonb_build_object('kind','next')));end if;end if;when 'next' then s:=ml_private.next_turn(s,at);`);
  s=replace(s,"(p->>'ap')::int<5 and p->>'character'","(p->>'ap')::int<5+ml_private.p4a_bonus(s,a) and p->>'character'");
  s=replace(s,"(p->>'ap')::int<6 then p:=p||jsonb_build_object('ap',6);","(p->>'ap')::int<6+ml_private.p4a_bonus(s,a) then p:=p||jsonb_build_object('ap',6+ml_private.p4a_bonus(s,a));");
  s=replace(s,"ml_private.name(s,a)||' 行动开始补至6AP'","ml_private.name(s,a)||' 行动开始补至'||(p->>'ap')||'AP'");
  s=replace(s,"countn:=jsonb_array_length(p->'hand')-(p->>'hp')::numeric;","countn:=jsonb_array_length(p->'hand')-ml_private.p4a_hand_limit(s,a);");
 }
 if(name==='classic_environment')s=replace(s,"amount:=case when danger then power(2,least(30,streak-1))::int else 0 end;","amount:=ml_private.p4a_environment(s,a,case when danger then power(2,least(30,streak-1))::int else 0 end);");
 if(name==='stage3_revive')s=replace(s,"return ml_private.p3h_gear_refresh(","s:=ml_private.p4a_restore(s,a);return ml_private.p3h_gear_refresh(");
 if(name==='p3f_complete_damage')s=replace(s,"s:=ml_private.p3h_cooperate_cleanup(s,true)","s:=ml_private.p4a_deaths(s);s:=ml_private.p3h_cooperate_cleanup(s,true)");
 if(name==='p3f_choose'){
  s=s.replace(/\bn integer;/g,'n numeric;').replaceAll("'^(0|[1-9][0-9]*)$'",()=>"'^(0|[1-9][0-9]*)(\\.5)?$'").replaceAll("coalesce(cmd->>'option','0')::int","coalesce(cmd->>'option','0')::numeric").replaceAll("n<=(c->>'count')::int","n<=(c->>'count')::numeric");
 }
 if(name==='stage3_handle_task')s=s.replace(/\bbegin\b/i,"begin if t->>'action'='p4a-refresh' then if ml_private.stage4_on_board(s,(t->>'actor')::int) then s:=ml_private.select_choice(s,'course-refresh',(t->>'actor')::int,at);end if;return s;end if;");
 if(name==='choose')s=s.replace(/\bbegin\b/i,"begin if c->>'kind'='course-refresh' then return ml_private.p4a_choose(s,cmd,at,timeout);end if;");
 if(name==='playtest_role_choice')s=replace(s,'select (',"select kind='course-refresh' or (");
 if(name==='watch_view')s=replace(s,"g:=v->'game';","g:=jsonb_set(v->'game','{p4,action}','null');");
 if(name==='public_view')s=replace(s,"return jsonb_set(v,'{actions,stage4}'","v:=v||jsonb_build_object('p4',ml_private.p4a_public(s,viewer));return jsonb_set(v,'{actions,stage4}'");
 if(name==='character_effect_allowed')s=s.replaceAll("effect->>'origin' like 'role-%'","(effect->>'origin' like 'role-%' or effect->>'origin' like 'course-%')").replaceAll("effect->>'origin'='role-active'","effect->>'origin' in ('role-active','course-active')");
 if(name==='p3g_dispatch_core'){
  s=replace(s,"'tick','location','skill')","'tick','location','skill','course')");
  s=replace(s,"elsif typ='skill' then s:=ml_private.stage3_skill(s,cmd,at);","elsif typ='course' then s:=ml_private.p4a_execute(s,cmd,at);elsif typ='skill' then s:=ml_private.stage3_skill(s,cmd,at);");
 }
 return s.replaceAll(/\bml_private\.(\w+)\(/g,(whole,name)=>privateNames.has(name)?'ml_p4a.'+name+'(':whole);
}
let out=`-- Owner-approved isolated P4 A: v21/revision32. Predecessor migrations are never rewritten.\nDO $$BEGIN IF coalesce((public.ml_health()->>'engineRevision')::int,0)<31 THEN RAISE EXCEPTION 'Apply complete31 before32';END IF;END$$;\n`;
const encoded=JSON.stringify(profile).replaceAll("'","''");
out+=`DO $$BEGIN IF EXISTS(select 1 from ml_private.catalog where key='ruleset:${version}' and value<>'${encoded}'::jsonb) THEN RAISE EXCEPTION 'P4 A catalog conflict; never overwrite saved rules';END IF;END$$;\n`;
out+="create schema if not exists ml_p4a;\nrevoke all on schema ml_p4a from public,anon,authenticated;\nselect set_config('check_function_bodies','off',true);\n";
out+=`insert into ml_private.catalog(key,value) values('ruleset:${version}','${encoded}'::jsonb) on conflict(key) do nothing;\n`;
for(const f of functions.values())if(f.name.startsWith('ml_private.'))out+=patch(f.name.split('.')[1],f.raw)+'\n';
out+=helperSQL+'\n';
assert(!/ml_private\.p4a_(?!v20)/.test(out),'New helpers must resolve inside ml_p4a');
assert(!/insert into ml_p4a\.(?:archives|rooms|catalog|receipts|intakes)\(/i.test(out),'Cloning functions must preserve original table namespace');
function route(name,condition,argnames){
 const raw=latest(name),alias='p4a_v20_'+name;out+=raw.replace('function ml_private.'+name+'(','function ml_private.'+alias+'(')+'\n';
 let head=raw.slice(0,raw.indexOf(' as $$'));if(head===raw.slice(0,-1))throw Error('Missing function body '+name);
 head=head.replace(/language (?:sql|plpgsql)/,'language plpgsql');const voidReturn=/returns void/.test(head);
 out+=head+` as $$begin if ${condition} then ${voidReturn?'perform':'return'} ml_p4a.${name}(${argnames});else ${voidReturn?'perform':'return'} ml_private.${alias}(${argnames});end if;end$$;\n`;
}
route('dispatch',"previous->>'version'='web-v0.1.21'",'previous,cmd,at');
route('create_game',"setup->>'ruleVersion'='web-v0.1.21'",'setup,at');
route('dispatch_draft',"previous->>'catalogVersion'='web-v0.1.21'",'previous,cmd,at');
route('draft_view',"s->>'catalogVersion'='web-v0.1.21'",'s,viewer');
route('public_view',"s->>'version'='web-v0.1.21'",'s,viewer');
route('watch_view',"r.game->>'version'='web-v0.1.21' or r.draft->>'catalogVersion'='web-v0.1.21'",'r,w,at');
route('stage3_complete_draft',"r.draft->>'catalogVersion'='web-v0.1.21'",'r,at');
route('refresh_room',"r.game->>'version'='web-v0.1.21' or r.draft->>'catalogVersion'='web-v0.1.21'",'r,at');
route('stage4_create_draft','true','mode,random_state,at');
route('p3g_enabled',"s->>'version'='web-v0.1.21'",'s');
route('validate',"s->>'version'='web-v0.1.21'",'s');
let room=latest('room_v1');room=replace(room,"'choose','location','skill')","'choose','location','skill') or command->>'type'='course' and r.game->>'version'='web-v0.1.21'");out+=room+'\n';
const health=[...functions.values()].find(f=>f.name==='public.ml_health').raw.replace('function public.ml_health(','function ml_private.p4a_v20_health(');out+=health+'\n';
const profileHash=createHash('sha256').update(JSON.stringify(profile)).digest('hex');
out+=`create or replace function public.ml_health() returns jsonb language sql security definer set search_path=pg_catalog,ml_private as $$with h as(select ml_private.p4a_v20_health() v),r as(select coalesce((v->>'ok')::boolean and (v->>'dadiwenReady')::boolean and exists(select 1 from ml_private.catalog where key='ruleset:web-v0.1.21' and value='${encoded}'::jsonb) and to_regprocedure('ml_p4a.p4a_execute(jsonb,jsonb,double precision)') is not null and to_regprocedure('ml_p4a.p4a_choose(jsonb,jsonb,double precision,boolean)') is not null and to_regprocedure('ml_p4a.p4a_half(numeric,integer,integer)') is not null,false) ready from h) select v||jsonb_build_object('ok',ready,'ruleVersion','web-v0.1.21','classicRuleVersion','web-v0.1.21','engineRevision',32,'p4AReady',ready,'courseDefinitions',2,'godDefinitions',0,'p4CatalogSha256','${profileHash}') from h,r$$;\n`;
out+="revoke all on all functions in schema ml_p4a from public,anon,authenticated;\nrevoke all on all functions in schema ml_private from public,anon,authenticated;\n";
out=out.replace(/[\t ]+$/gm,'');if(process.argv.includes('--check'))assert.equal(await readFile(file,'utf8'),out,file+' differs from generator');else await writeFile(file,out);
console.log('032: P4 A, v21; independent private numeric engine, two nonphysical courses; no database contacted.');
