import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import assert from 'node:assert/strict';

const version='web-v0.1.26', file='database/migrations/037_p4_g1.sql';
const sql=async p=>(await readFile(p,'utf8')).replaceAll('\r\n','\n');
const hash=s=>createHash('sha256').update(s).digest('hex');
const before=await sql('database/migrations/036_p4_g0.sql');
assert.equal(hash(before),'14f4fafa9f91a360c613fc7842d20e07286b8dae6a291cf4825c0ee48048aed6','Expected frozen G0 graph');
const helper=await sql('database/engine/p4-g1.sql');
const functions=new Map();
for(const m of before.matchAll(/create or replace function ((?:ml_p4g0|ml_private|public)\.\w+)\([\s\S]*?\$\$;/gi)){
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
const old=JSON.parse(before.match(/values\('ruleset:web-v0\.1\.25','((?:[^']|'')*)'::jsonb\)/)[1].replaceAll("''","'"));
const runtime=d.runtimeForVersion(version),gods=d.godCatalogForVersion(version),enabledGodIds=d.enabledGodIdsForVersion(version);
assert.equal(version,d.P4_G1_RULE_VERSION);
assert.equal(runtime.characterIds.length,57);
assert.equal(runtime.allCards.length,191);
assert.equal(Object.keys(runtime.cards).length,76);
assert.deepEqual(enabledGodIds,['god-003','god-006','god-009','god-010']);
assert.deepEqual(Object.values(gods).map(g=>g.hp),[3,4,4,3,3,4,3,3,4,4,2,3,3,3,3,2]);
for(const [id,g] of Object.entries(gods)){
 assert.equal(g.id,id);assert.equal(g.enabled,enabledGodIds.includes(id));assert.equal(g.hp,g.maxHp);
 assert.equal(g.faction,'中立');assert.equal(runtime.characterIds.includes(id),g.enabled);
}
const profile={...old,manifest:d.ruleManifest(version),mapDefinition:d.mapForVersion(version),environment:d.environmentForVersion(version),
 sourceCatalog:d.sourceCatalogForVersion(version),runtimeData:runtime,locationPolicy:d.classicLocationPolicy(version),
 characterTraits:Object.fromEntries(runtime.characterIds.map(id=>[id,d.characterTraitsForVersion(version,id)])),
 p4:{...old.p4,capabilities:{...old.p4.capabilities,godAcquisition:true,godFall:true},batch:'G1',courses:d.P4_D_COURSES,gods,enabledGodIds}};
const encoded=JSON.stringify(profile).replaceAll("'","''");
let out=`-- G1 v26 / revision 37. Only explicitly configured rooms use the four enabled gods. No historical room or catalog rewrite.
DO $$BEGIN IF NOT coalesce(public.ml_health() @> '{"ok":true,"p4G0Ready":true}'::jsonb,false)
 OR coalesce((public.ml_health()->>'engineRevision')::int,0) not in (36,37)
 THEN RAISE EXCEPTION 'Apply complete 036 before 037'; END IF; END$$;
DO $$BEGIN IF EXISTS(select 1 from ml_private.catalog where key='ruleset:${version}' and value<>'${encoded}'::jsonb)
 THEN RAISE EXCEPTION 'P4 G1 catalog conflict; never overwrite saved rules'; END IF; END$$;
create schema if not exists ml_p4g1;
revoke all on schema ml_p4g1 from public,anon,authenticated;
select set_config('check_function_bodies','off',true);
insert into ml_private.catalog(key,value) values('ruleset:${version}','${encoded}'::jsonb) on conflict(key) do nothing;
`;

// Opt-in is a separate, private preference rather than a new field added to every historical row.
// room_v1 holds the row lock, authenticates the epoch and checks duplicate receipts before mutation.
function room(raw){
 let s=replace(raw,`  perform ml_private.need(jsonb_typeof(p_request->'roomRevision')='number' and p_request->'roomRevision'=to_jsonb(r.revision),'房间状态已更新，请查看后重试');
  perform ml_p4g0.g0_require_off((p_request->>'enabled')::boolean);`,
 `  perform ml_private.need(jsonb_typeof(p_request->'roomRevision')='number','房间版本无效');`);
 s=replace(s,"'ready','mode','start','leave'","'ready','mode','configure-gods','start','leave'");
 s=replace(s,`   null;
   -- No configuration column or revision increment: G0 has no enabled character.`,
 `   if ml_p4g1.g1_configured(r.id)<>(p_request->>'enabled')::boolean then
    if (p_request->>'enabled')::boolean then
     perform ml_p4g1.g1_require_catalog();
     insert into ml_private.p4g1_rooms(room_id) values(r.id);
    else
     delete from ml_private.p4g1_rooms where room_id=r.id;
    end if;
    r.members:=ml_private.clear_ready(r.members); changed:=true;
   end if;`);
 s=replace(s,"perform ml_p4g0.g0_require_off(false);","if ml_p4g1.g1_configured(r.id) then perform ml_p4g1.g1_require_catalog();else perform ml_p4g0.g0_require_off(false);end if;");
 const ctor="stage4_create_draft(r.mode,jsonb_build_object('seed',0,'dice','[]'::jsonb,'bombs','[]'::jsonb,'reshuffles','[]'::jsonb,'sortedReshuffles',false,'secure',true),at)";
 s=replace(s,'r.draft:=ml_private.'+ctor,'r.draft:=case when ml_p4g1.g1_configured(r.id) then ml_p4g1.'+ctor+' else ml_private.'+ctor+' end');
 s=replace(s,"command:=p_request->'intent';",`if r.game->>'version'='web-v0.1.26' then
    perform ml_private.need(not exists(select 1 from jsonb_object_keys(p_request) k where k not in
     ('op','token','name','roomId','epoch','requestId','matchId','revision','intent')),'对局请求含额外字段');
   end if;
   command:=p_request->'intent';`);
 s=replace(s,"command:=jsonb_build_object('type','pick'",`if r.draft->>'catalogVersion'='web-v0.1.26' then
    perform ml_private.need(not exists(select 1 from jsonb_object_keys(p_request) k where k not in
     ('op','token','name','roomId','epoch','requestId','matchId','revision','offer','character')),'选角请求含额外字段');
   end if;
   command:=jsonb_build_object('type','pick'`);
 return replace(s,"'web-v0.1.24','web-v0.1.25')","'web-v0.1.24','web-v0.1.25','web-v0.1.26')");
}

function graph(name,s){
 const gods="('god-003','god-006','god-009','god-010')";
 if(name==='draft_view')s=replace(s,"viewer is not null and viewer<>(o->>'actor')::int","viewer is distinct from (o->>'actor')::int");
 if(name==='allocate_spawns')s=s.replaceAll("id='character-035'","(id='character-035' or id in "+gods+")");
 if(['p3d_spawn_safe','p3d_spawn_pool'].includes(name))s=replace(s,"v#>>'{}'='character-035'","(v#>>'{}'='character-035' or v#>>'{}' in "+gods+")");
 if(name==='create_game'){
  s=replace(s,"'faction',case when rulev","'faction',case when id in "+gods+" then '\"中立\"'::jsonb when rulev");
  s=replace(s,"'eliminated',null));","'eliminated',null)||case when id in "+gods+" then jsonb_build_object('godState',ml_p4g1.g0_initial()) else '{}'::jsonb end);");
  s=replace(s,"s:=ml_p4g1.p4a_initialize(s,setup->'courses');","s:=ml_p4g1.g1_initialize(ml_p4g1.p4a_initialize(s,setup->'courses'));");
  s=replace(s,"if s#>>'{choice,kind}'='h-birth' then","if s->'choice'='null'::jsonb then s:=ml_p4g1.g1_birth(s,at);end if;if s#>>'{choice,kind}' in ('h-birth','god-birth') then");
 }
 if(name==='p3h_birth_choose')s=replace(s,"for i in 0..3 loop","s:=ml_p4g1.g1_birth(s,at);if s->'choice'<>'null'::jsonb then return s;end if;for i in 0..3 loop");
 if(name==='p3h_choice_label')s=replace(s,"case kind when 'dadiwen-ap'","case kind when 'god-birth' then '神牌：选择出生格' when 'god-reclaim' then '神牌：无视并回收' when 'dadiwen-ap'");
 if(name==='playtest_role_choice')s=replace(s,"select kind in ('course-leave'","select kind in ('god-birth','god-reclaim','course-leave'");
 if(name==='choose')s=replace(s,"begin if c->>'kind'='course-leave'",`begin
  if c->>'kind' in ('god-birth','god-reclaim') then return ml_p4g1.g1_choose(s,cmd,at,timeout);end if;
  if c->>'kind'='course-leave'`);
 if(name==='validate'){
  s=replace(s,"not s ? 'godSpawn' and not exists(select 1 from ml_p4g1.arr(s->'players') x where x ?| array['godState','godBirth']),'G0未启用神角色'","ml_p4g1.g1_valid(s),'G1神角色状态无效'");
  s=replace(s,"ml_p4g1.p3h_pending_birth(s,(p->>'seat')::int) and s#>>'{choice,kind}'='h-birth' and s#>'{choice,actor}'=p->'seat'",`(ml_p4g1.p3h_pending_birth(s,a) and s#>>'{choice,kind}'='h-birth' and s#>'{choice,actor}'=p->'seat' or p ? 'godState' and p->>'cell'='' and not p ? 'godBirth' and s#>>'{choice,kind}' in ('god-birth','h-birth'))`);
  s=replace(s,"and p->'cell'=s->'players'->b->'cell'","and p->>'cell'<>'' and p->'cell'=s->'players'->b->'cell'");
 }
 if(['public_view_before_stage3','watch_view'].includes(name))s=replace(s,"(p-'hand')","(p-'hand'-'godState'-'godBirth')");
 if(name==='watch_view')s=replace(s,"g#>>'{choice,kind}'='west-carry'","g#>>'{choice,kind}' in ('west-carry','god-birth','god-reclaim')");
 if(name==='public_view')s=replace(s,"return jsonb_set(v,'{actions,stage4}',ml_p4g1.stage4_actions(s,viewer));",`
  if s#>>'{choice,kind}' in ('god-birth','god-reclaim') and viewer<>(s#>>'{choice,actor}')::int then v:=v#-'{choice,source}';end if;
  v:=v||jsonb_build_object('g1',jsonb_build_object('allPoison',s#>'{p4,g1,allPoison}','banned',s#>'{p4,g1,banned}'));
  return jsonb_set(v,'{actions,stage4}',ml_p4g1.stage4_actions(s,viewer)||ml_p4g1.g1_actions(s,viewer));`);
 if(name==='p4d_bath')s=replace(s,"return ml_p4g1.emit(s,'skill'","s:=jsonb_set(s,array['p4','g1','banned',a::text],'[]');return ml_p4g1.emit(s,'skill'");
 if(name==='p4a_hand_limit')s=replace(s,'select greatest','select case when s->\'players\'->a->>\'character\'=\'god-003\' then 191 else greatest').replace('p4a_bonus(s,a)$$',()=>'p4a_bonus(s,a) end$$');
 if(name==='pump'){
  s=replace(s,"s:=ml_p4g1.stage3_turn_start(s,a);","s:=ml_p4g1.stage3_turn_start(s,a);s:=jsonb_set(s,'{p4,g1,selfReclaims}','[[],[],[],[]]');");
  s=replace(s,"end||case when p->>'character'='character-010'","end||jsonb_build_array(ml_p4g1.stage3_task('g1-start',jsonb_build_object('actor',a,'data',jsonb_build_object('startGain',allowed))))||case when p->>'character'='character-010'");
 }
 if(name==='stage3_handle_task')s=replace(s,"begin if t->>'action'='carry'",`begin
 if t->>'action'='g1-start' then return ml_p4g1.g1_gifts(s,(t->>'actor')::int,(t#>>'{data,startGain}')::boolean);end if;
 if t->>'action'='g1-claim' then return ml_p4g1.g1_claim(s,t,at);end if;
 if t->>'action'='carry'`);
 if(name==='classic_refresh')s=replace(s,"'safe',safe","'safe',case when s#>>'{p4,g1,allPoison}'='true' then '[]'::jsonb else safe end");
 if(name==='p3f_complete_damage')s=replace(s,'s:=ml_p4g1.g0_before_death(s,a);','s:=ml_p4g1.g1_fall(s,a);');
 if(name==='classic_environment')s=replace(s,"danger:=s#>'{classic,poison}'","danger:=s#>>'{p4,g1,allPoison}'='true' or s#>'{classic,poison}'");
 if(name==='p4c_environment')s=replace(s,"and (s#>'{classic,poison}'","and (s#>>'{p4,g1,allPoison}'='true' or s#>'{classic,poison}'");
 return cards(name,s);
}

function cards(name,s){
 if(name==='p3g_close_card')s=replace(s,"if c#>>'{g,copy}'<>'1' then","if not c ? 'g1Power' and c#>>'{g,copy}'<>'1' then");
 if(name==='stage4_interrupt_task')s=replace(s,"closed:=s->'_closed';","closed:=s->'_closed';s:=ml_p4g1.g1_close(s,closed);");
 if(name==='stage4_equipment_task')s=replace(s,"if ml_p4g1.rule_card(s,c->>'card')->>'type'<>'equipment'","if c ? 'g1Power' or ml_p4g1.rule_card(s,c->>'card')->>'type'<>'equipment'");
 if(name==='stage3_actions'){
  s=replace(s,"'blocked',s#>array['stage3','breadBlocked',a::text]","'blocked',s#>>array['stage3','breadBlocked',a::text]='true' or ml_p4g1.g1_banned(s,a,d->>'id')");
  s=replace(s,"p->>'character'='character-029' then","p->>'character'='character-029' and not ml_p4g1.g1_banned(s,a,'basic-009') then");
 }
 if(name==='stage4_actions'){
  s=replace(s,"'allowed',ml_p4g1.stage4_location_card","'allowed',not ml_p4g1.g1_banned(s,a,definition) and ml_p4g1.stage4_location_card");
  s=replace(s,"can_interrupt:=coalesce(interrupt is not null","can_interrupt:=coalesce(interrupt is not null and not ml_p4g1.g1_banned(s,a,'basic-017')");
 }
 if(name==='public_view_before_stage4')s=replace(s,"ml_p4g1.stage3_actions(s,viewer)","case when s#>>'{choice,kind}' in ('god-birth','h-birth') then '{}'::jsonb else ml_p4g1.stage3_actions(s,viewer) end");
 if(name==='public_view')s=replace(s,"ml_p4g1.stage4_actions(s,viewer)||ml_p4g1.g1_actions(s,viewer)","case when s#>>'{choice,kind}' in ('god-birth','h-birth') then '{}'::jsonb else ml_p4g1.stage4_actions(s,viewer)||ml_p4g1.g1_actions(s,viewer) end");
 if(name==='p4a_public_base')s=replace(s,"when viewer between 0 and 3 then","when viewer between 0 and 3 and coalesce(s#>>'{choice,kind}','') not in ('god-birth','h-birth') then");
 if(name==='stage3_begin_card'){
  s=replace(s,'response_to integer default null)','response_to integer default null,g1_power integer default null)');
  s=replace(s,"perform ml_p4g1.need(s->'resolving' ? card",`
  if s->>'_hPrimeSecond' is distinct from 'true' then
   perform ml_p4g1.need(not ml_p4g1.g1_banned(s,a,definition),'传承：不能提交此身份牌');
  end if;
  if g1_power is not null then
   perform ml_p4g1.need(s->'players'->a->>'character'='god-010' and card='' and g1_power between 2 and 192
    and definition=case when g1_power=2 then 'basic-004' else 'basic-005' end
    and response_to is null and flow->'stack'='[]'::jsonb,'虚拟搏击操无效');
  else perform ml_p4g1.need(s->'resolving' ? card`);
  s=replace(s,"'待结算实体牌无效');","'待结算实体牌无效');end if;");
  s=replace(s,"pending:=pending||jsonb_build_object('p4d'",`if g1_power is not null then pending:=pending||jsonb_build_object('g1Power',g1_power);end if;
 pending:=pending||jsonb_build_object('p4d'`);
 }
 if(name==='p3g_dispatch_core'){
  s=replace(s,"'jj','bread','revival-quote'","'jj','bread','revival-quote','imagine'");
  s=replace(s,"elsif typ='skill' then s:=ml_p4g1.stage3_skill(s,cmd,at);","elsif typ='skill' and cmd->>'kind'='imagine' then s:=ml_p4g1.g1_imagine(s,cmd,at);elsif typ='skill' then s:=ml_p4g1.stage3_skill(s,cmd,at);");
 }
 if(name==='p3g_card_task')s=replace(s,"jobs:=ml_p4g1.p3g_submission_tasks(s,c);",`
  s:=ml_p4g1.g1_submission(s,c);
  jobs:=(s->'_g1Jobs')||ml_p4g1.p3g_submission_tasks(s,c);
  s:=s-'_g1Jobs';`);
 if(name==='stage3_handle_task_before_stage4'){
  s=replace(s,"end)#>array['cards',pending->>'definition'];","end)#>array['cards',pending->>'definition'];if pending ? 'g1Power' then d:=jsonb_set(d,'{power}',pending->'g1Power');end if;");
  s=replace(s,"if closed->>'installed'='true' then s:=jsonb_set(s,'{discard}',(s->'discard')-(closed->>'card'));end if;","if closed->>'installed'='true' then s:=jsonb_set(s,'{discard}',(s->'discard')-(closed->>'card'));end if;s:=ml_p4g1.g1_close(s,closed);");
  s=replace(s,"pending->>'definition'='basic-006' and ml_p4g1.stage3_alive(s,a)","pending->>'definition'='basic-006' and ml_p4g1.stage3_alive(s,a) and not pending->'cancelled' @> jsonb_build_array(a)");
  s=replace(s,"if not ml_p4g1.stage3_card_allowed(s,a,pending->>'definition',pending->'effect') or not ml_p4g1.stage3_can_enter","if pending->'cancelled' @> jsonb_build_array(a) or not ml_p4g1.stage3_card_allowed(s,a,pending->>'definition',pending->'effect') or not ml_p4g1.stage3_can_enter");
 }
 if(name==='stage3_handle_task')s=replace(s,"power:=(ml_p4g1.rule_card(s,c->>'card')->>'power')::int;","power:=coalesce((c->>'g1Power')::int,(ml_p4g1.rule_card(s,c->>'card')->>'power')::int);");
 if(name==='stage3_close_card_before_stage4'){
  s=replace(s,"if pending->>'countered'<>'true' then","if pending->>'countered'<>'true' and not pending->'cancelled' @> jsonb_build_array(parent->'actor') then");
  s=replace(s,"s:=jsonb_set(s,'{resolving}',(s->'resolving')-(pending->>'card'));","if pending ? 'g1Power' then return s||jsonb_build_object('_closed',pending);end if;s:=jsonb_set(s,'{resolving}',(s->'resolving')-(pending->>'card'));");
 }
 if(['stage3_close_card','p3g_close_card'].includes(name))s=replace(s,"if c->>'countered'<>'true'","if c->>'countered'<>'true' and not c->'cancelled' @> jsonb_build_array(parent->'actor')");
 if(name==='p3g_dual_task')s=replace(s,"s:=ml_p4g1.exercise_discard(s,jsonb_build_array(firstn->'card'));","s:=ml_p4g1.exercise_discard(s,jsonb_build_array(firstn->'card'));s:=ml_p4g1.g1_close(s,firstn);");
 if(name==='stage3_responses')s=replace(s,"where ml_p4g1.p3g_card_target_allowed","where not ml_p4g1.g1_banned(s,a,split_part(card#>>'{}','#',1)) and ml_p4g1.p3g_card_target_allowed");
 if(name==='stage4_counter_cards')s=replace(s,"if not ml_p4g1.p3g_card_target_allowed","if ml_p4g1.g1_banned(s,a,d->>'id') or not ml_p4g1.p3g_card_target_allowed");
 if(name==='stage4_counter_task'){
  s=replace(s,"if c->>'countered'<>'true' and ml_p4g1.stage3_card_allowed(s,(parent","if c->>'countered'<>'true' and not c->'cancelled' @> jsonb_build_array(parent->'actor') and ml_p4g1.stage3_card_allowed(s,(parent");
  s=replace(s,"if c->>'definition'='basic-038' then","if c->>'definition'='basic-038' and not c->'cancelled' @> jsonb_build_array(c->'actor') then");
 }
 if(['stage4_equipment_task','p3g_equipment_task'].includes(name))s=replace(s,"if ml_p4g1.stage4_on_board(s,a) and ml_p4g1.stage3_card_allowed(s,a,","if ml_p4g1.stage4_on_board(s,a) and not c->'cancelled' @> jsonb_build_array(a) and ml_p4g1.stage3_card_allowed(s,a,");
 return s;
}
for(const f of functions.values()){
 if(!f.name.startsWith('ml_p4g0.'))continue;
 const name=f.name.split('.')[1];
 if(['g0_require_off','g0_spawn_begin','g0_spawn_pick','room_v1'].includes(name))continue;
 const body=f.raw.replaceAll("'web-v0.1.25'","'web-v0.1.26'").replaceAll('ml_p4g0.','ml_p4g1.');
 out+=graph(name,body)+'\n';
}
assert(!/\bml_p4(?:[abcd]|g0)\./.test(out),'All G1 graph references must be isolated');
out+=helper+'\n';

function route(name,condition,args){
 const raw=latest('ml_private.'+name),alias='p4g1_pre_'+name;
 out+=replace(raw,'function ml_private.'+name+'(','function ml_private.'+alias+'(')+'\n';
 const head=raw.slice(0,raw.indexOf(' as $$')).replace(/language (?:sql|plpgsql)/,'language plpgsql');
 const call=/returns void/.test(head)?'perform':'return';
 if(name==='watch_view'){
  out+=head+` as $$begin return (case when ${condition} then ml_p4g1.watch_view(r,w,at) else ml_private.${alias}(r,w,at) end)||jsonb_build_object('godsEnabled',ml_p4g1.g1_configured(r.id));end$$;\n`;
  return;
 }
 out+=head+` as $$begin if ${condition} then ${call} ml_p4g1.${name}(${args});else ${call} ml_private.${alias}(${args});end if;end$$;\n`;
}
const game="s->>'version'='web-v0.1.26'",draft="r.draft->>'catalogVersion'='web-v0.1.26'",either="r.game->>'version'='web-v0.1.26' or "+draft;
for(const row of [
 ['dispatch',"previous->>'version'='web-v0.1.26'",'previous,cmd,at'],
 ['create_game',"setup->>'ruleVersion'='web-v0.1.26'",'setup,at'],
 ['dispatch_draft',"previous->>'catalogVersion'='web-v0.1.26'",'previous,cmd,at'],
 ['draft_view',"s->>'catalogVersion'='web-v0.1.26'",'s,viewer'],
 ['public_view',game,'s,viewer'],['watch_view',either,'r,w,at'],
 ['stage3_complete_draft',draft,'r,at'],['refresh_room',either,'r,at'],

 ['p3g_enabled',game,'s'],['validate',game,'s']
])route(...row);
out+=latest('ml_p4g0.room_view').replaceAll('ml_p4g0.','ml_private.').replace("'role','player'","'godsEnabled',ml_p4g1.g1_configured(r.id),'role','player'")+'\n';
out+=room(latest('ml_private.room_v1'))+'\n';
out+=latest('public.ml_health').replace('function public.ml_health(','function ml_private.p4g1_v25_health(')+'\n';
const required=['g0_initial()','g0_record_loss(jsonb,integer)','g0_awaken(jsonb,integer,numeric)',
 'g0_before_death(jsonb,integer)','g0_settle(jsonb,integer,integer)','g0_spawn_cells(jsonb,integer)',
 'g1_actions(jsonb,integer)','g1_imagine(jsonb,jsonb,double precision)','g1_close(jsonb,jsonb)',
 'g1_submission(jsonb,jsonb)','g1_claim(jsonb,jsonb,double precision)','g1_fall(jsonb,integer)','g1_valid(jsonb)',
 'g1_birth(jsonb,double precision)','g1_gifts(jsonb,integer,boolean)','g1_configured(uuid)','stage4_create_draft(text,jsonb,double precision)','dispatch(jsonb,jsonb,double precision)',
 'stage3_complete_draft(ml_private.rooms,bigint)','p4d_carry_choose(jsonb,jsonb)','p4c_rescue_begin(jsonb,integer,jsonb,double precision)'];
const checks=required.map(sig=>"to_regprocedure('ml_p4g1."+sig+"') is not null").join('\n and ');
out+=`create or replace function public.ml_health() returns jsonb language sql security definer set search_path=pg_catalog,ml_private as $$
 with h as (select ml_private.p4g1_v25_health() v),
 c as (select (select value from ml_private.catalog where key='ruleset:${version}') profile),
 g as (select count(*) total,count(*) filter(where value->'enabled'='true'::jsonb) enabled,
      bool_and(value ? 'enabled' and (value->>'enabled')::boolean=(key in ('god-003','god-006','god-009','god-010'))) exact
      from c,jsonb_each(case when jsonb_typeof(profile#>'{p4,gods}')='object' then profile#>'{p4,gods}' else '{}'::jsonb end)),
 r as (select coalesce((v->>'ok')::boolean and (v->>'p4G0Ready')::boolean
 and total=16 and exact and enabled=4 and profile#>'{p4,enabledGodIds}'='["god-003","god-006","god-009","god-010"]'::jsonb
 and profile='${encoded}'::jsonb and ${checks},false) ready from h,c,g)
 select v||jsonb_build_object('ok',ready,'ruleVersion','${version}','classicRuleVersion','${version}',
  'engineRevision',37,'p4G1Ready',ready,'courseDefinitions',8,'godDefinitions',enabled,
  'godCatalogDefinitions',total,'p4CatalogSha256','${hash(JSON.stringify(profile))}') from h,r,g$$;
revoke all on all functions in schema ml_p4g1 from public,anon,authenticated;
revoke all on all functions in schema ml_private from public,anon,authenticated;
`;
assert(!/insert into ml_p4g0\.(?:archives|rooms|catalog|receipts|intakes)\(/i.test(out),'Retain private tables');
out=out.replace(/[\t ]+$/gm,'');
if(process.argv.includes('--check'))assert.equal(await sql(file),out,file+' differs from generator');
else await writeFile(file,out);
console.log('037: isolated G1 v26; four gods, explicit opt-in; ordinary drafts remain v25. SHA-256: '+hash(out)+'');
