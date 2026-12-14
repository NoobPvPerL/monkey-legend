import {readFile,writeFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';

// 041 is the post-040 performance step, not a new rule engine. Work from
// the actual frozen v25/v29 engine definitions, never a v20 room or projector.
const root='database/performance/v40';
const check=process.argv.includes('--check');
const read=async path=>(await readFile(path,'utf8')).replaceAll('\r\n','\n');
const hash=(s,algorithm='sha256')=>createHash(algorithm).update(s).digest('hex');
const files=(await readdir('database/migrations')).filter(f=>/^\d{3}_.*\.sql$/.test(f)).sort();
const migrations=await Promise.all(files.map(f=>read('database/migrations/'+f)));
if(files.length!==41||hash(files.map((f,i)=>hash(migrations[i])+'  '+f+'\n').join(''))!==
 '83920149824d349123d26b40506e7afa9dc76f5b31473c146b081a6758ece5e1')
 throw Error('Review the 041 overlay against the new migration chain; expected frozen 000–040');
const online=await read('packages/online/src/version.ts');
if(!/CURRENT_RULE_VERSION\s*=\s*'web-v0\.1\.29'/.test(online)||!/REQUIRED_ENGINE_REVISION\s*=\s*40\b/.test(online))
 throw Error('Review P4 performance coverage before changing the active revision');

// Reuse only version-neutral algorithms. All other changes are exact,
// single-site edits. Do not apply old potato or combat/choice transitions.
const cache=await read('database/performance/v31/fragments/cache.sql');
const targets=await read('database/performance/v31/fragments/targets.sql');
function routine(src,name){
 const matches=[...src.matchAll(new RegExp('^create or replace function '+name.replace('.','\\.')+'\\([\\s\\S]*?\\$\\$[\\s\\S]*?\\$\\$;','gim'))];
 if(matches.length!==1)throw Error('Expected one routine: '+name+'; got '+matches.length);
 return matches[0][0];
}
function edit(src,needle,subst){
 const parts=src.split(needle);
 if(parts.length!==2)throw Error('Expected exactly one '+needle+' in '+src.slice(0,80));
 return parts.join(subst);
}
const sections=['lat31_load','lat31_changed'].map(name=>routine(cache,'ml_private.'+name)
 .replaceAll('lat31_','lat40_').replaceAll('web-v0.1.19','web-v0.1.25').replaceAll('web-v0.1.20','web-v0.1.29')
 .replace('revision 31 for v19/v20','revision 40 for v25/v29'));
for(const [slot,revision] of [[0,36],[4,40]]){
 const ns='ml_p4g'+slot, v='web-v0.1.'+(revision-11);
 const orig=name=>routine(migrations[revision],ns+'.'+name);
 const port=(fragment,name)=>routine(fragment,'ml_private.'+name)
  .replaceAll('ml_private.',ns+'.').replaceAll('lat31_','lat40_')
  .replaceAll('web-v0.1.20',v).replaceAll(ns+'.lat40_cache','ml_private.lat40_cache');
 const get=(bucket,key)=>`if v='${v}' then
  select data into result from ml_private.lat40_cache where version=v and bucket='${bucket}' and item=${key};
  if found then return result;end if;
 end if;`;
 sections.push(
  edit(orig('version_catalog'),'declare result jsonb; begin',`declare result jsonb; begin
 ${get('profile',"''")}`),
  edit(orig('runtime_data'),`profile jsonb:=${ns}.version_catalog(v); result jsonb; begin`,
    `profile jsonb; result jsonb; begin
 ${get('runtime','k')}
 profile:=${ns}.version_catalog(v);`),
  port(cache,'lat31_part'),port(cache,'lat31_map_cell'),
  edit(port(cache,'lat31_card'),"where version=v and bucket='card'",`where version=v and version='${v}' and bucket='card'`),
  port(cache,'rule_card'),
  ...['region_at','distance_for_version','classic_native','location_card_allowed','p3g_card_range'].map(name=>port(targets,name)),
  edit(orig('p4d_cell'),`${ns}.version_catalog(v)#>array['mapDefinition','map',cell]`,`${ns}.lat40_map_cell(v,cell)`),
  edit(orig('p3h_gear_cards'),`case when ${ns}.p3h_gear_shared`,
   `case when s->>'mode' is distinct from 'team' then '[]'::jsonb when ${ns}.p3h_gear_shared`),
  // Every successful path requires a non-null cost in budget. Preserve P4
  // step cost itself, including water, flood, landings and fractional HP.
  edit(orig('legal_steps'),`cost:=${ns}.classic_step_cost(s,a,c->>'id');`,
   `cost:=${ns}.classic_step_cost(s,a,c->>'id');
 if cost is null or cost>(s#>>'{movement,remaining}')::int then continue;end if;`)
 );

 // Reuse results within a *single viewer's single projection*. No snapshot
 // or legal action ever lives in a cross-request cache.
 const stage3=edit(orig('stage3_actions'),'stage3_actions(s jsonb,a integer)','lat40_stage3(s jsonb,a integer,legal jsonb)');
 const stage4=edit(orig('stage4_actions'),'stage4_actions(s jsonb,a integer)','lat40_stage4(s jsonb,a integer,base jsonb)');
 sections.push(
  edit(stage3,`targets:=${ns}.targets(s,a,card);`,'targets:=legal->card;'),
  edit(stage4,`base jsonb:=${ns}.stage3_actions(s,a);`,''),
  edit(orig('public_view_before_stage4'),`${ns}.stage3_actions(s,viewer)`,`${ns}.lat40_stage3(s,viewer,v#>'{actions,targets}')`),
  edit(orig('public_view'),`${ns}.stage4_actions(s,viewer)`,`${ns}.lat40_stage4(s,viewer,v#>'{actions,stage3}')`)
 );

 // Spectators receive none of the discarded player actions. Derive the
 // private projection from the frozen routines, preserving all redactions.
 const noActions=(name,from,terminal)=>{
  const def=edit(orig(name),'function '+ns+'.'+name+'(','function '+ns+'.lat40_watch_'+name+'(');
  if(def.split(from).length!==2||!def.endsWith('end $$;'))throw Error('Unexpected action split: '+name);
  return def.slice(0,def.indexOf(from))+terminal+'\nend $$;';
 };
 sections.push(
  noActions('public_view_before_stage3','for card in select x',`return result||jsonb_build_object('actions',jsonb_build_object('targets','{}'::jsonb,'steps','[]'::jsonb));`),
  edit(noActions('public_view_before_stage4',"return jsonb_set(v,'{actions,stage3}'",'return v;'),
   '.public_view_before_stage3(s,viewer)','.lat40_watch_public_view_before_stage3(s,viewer)'),
  edit(noActions('public_view',"return jsonb_set(v,'{actions,stage4}'",'return v;'),
   '.public_view_before_stage4(s,viewer)','.lat40_watch_public_view_before_stage4(s,viewer)'),
  edit(edit(orig('room_view'),'.room_view(r ','.lat40_watch_room_view(r '),'.public_view(r.game,a)','.lat40_watch_public_view(r.game,a)'),
  edit(orig('watch_view'),'.room_view(r,0,at)','.lat40_watch_room_view(r,0,at)')
 );
}
// Keep refresh_room (including tick), identity, throttle, epoch and presence
// writes intact. Only omit the game for a caller explicitly offering its
// exact current room + match + game revision. Unhinted callers get full views.
const normal="if op in ('resume','view','heartbeat','offline') then perform ml_private.save_room(r);";
sections.push(edit(routine(migrations[40],'ml_private.room_v1'),normal,`${normal}
  if op='view' and r.status='playing' and r.game->>'version' in ('web-v0.1.25','web-v0.1.29')
     and p_request->'roomRevision'=to_jsonb(r.revision) and p_request->>'matchId'=r.match_id::text
     and p_request->'revision'=r.game->'revision' then
   r.game:=null;
   return jsonb_build_object('ok',true,'reuseGame',true,'snapshot',ml_private.room_view(r,a,at));
  end if;`));
// G3 added a roll class to the continuation handler and moved its dice
// event there. Both frozen engines still use the old board-guess call.
// TS finalDie uses the 'other' class; don't trigger a judgment window or
// roll again. Only this one hidden-roll call is corrected.
for(const [ns,revision] of [['ml_p4g3',39],['ml_p4g4',40]]){
 const migration=migrations[revision];
 const continuation=routine(migration,ns+'.p3g_after_die');
 if(!continuation.includes("roll_class text)")||!continuation.includes("roll_class='judgment'")||
    !continuation.includes(ns+".emit(s,'dice',reason||'：d6 = '||raw,to_jsonb(raw))"))
  throw Error('Review the hidden dice continuation in '+ns);
 const emit=ns+".emit(s,'dice','卫汶找你：d6 = '||roll,to_jsonb(roll))";
 const before=`s:=${emit};if ${ns}.p3g_enabled(s) then s:=${ns}.p3g_after_die(s,'卫汶找你',(pending->>'actor')::int,roll);roll:=(s->>'_roll')::int;s:=s-'_roll';end if;`;
 const after=`if ${ns}.p3g_enabled(s) then s:=${ns}.p3g_after_die(s,'卫汶找你',(pending->>'actor')::int,roll,'other');roll:=(s->>'_roll')::int;s:=s-'_roll';else s:=${emit};end if;`;
 sections.push(edit(routine(migration,ns+'.stage4_map_choose'),before,after));
}
const sql=sections.join('\n\n');
const defs=[],old=[],added=[],fingerprints=[];
for(const def of sections){
 const [,name,args]=def.match(/^create or replace function ((?:ml_private|ml_p4g[034])\.\w+)\(([^)]*)\) returns\b/i)??[];
 if(!name)throw Error('Unsupported DDL: '+def.slice(0,80));
 const types=args?args.split(',').map(arg=>{
  const [,type]=arg.trim().match(/^\w+\s+([\w.]+(?:\s+precision)?(?:\[\])?)$/i)??[];
  if(!type)throw Error('Unsupported parameter: '+arg);return type;
 }):[];
 const sig=name+'('+types.join(',')+')';
 if(defs.includes(sig))throw Error('Duplicate patch signature '+sig);
 defs.push(sig);
 if(name.includes('.lat40_'))added.push(sig);
 else {
  old.push(sig);
  const orig=routine(migrations[name.startsWith('ml_p4g0.')?36:name.startsWith('ml_p4g3.')?39:40],name);
  fingerprints.push(`('${sig}','${hash(orig.split('$$')[1],'md5')}')`);
 }
}

const list=arr=>'array['+arr.map(sig=>"'"+sig+"'").join(',\n ')+']::text[]';
const header='-- Generated by tools/generate-performance-v40.mjs; edit generator, not this file.\n';
const stamp=createHash('sha256').update(sql).digest('hex');
const guard=`do $guard$
declare h jsonb:=public.ml_health(); begin
 if (h @> '{"ok":true,"engineRevision":40,"schemaVersion":2,"ruleVersion":"web-v0.1.29",
   "p4G0Ready":true,"p4G4Ready":true,"courseDefinitions":8,"godDefinitions":16,
   "characterDefinitions":53,"cardInstances":191,"cardDefinitions":76}'::jsonb) is not true then
  raise exception 'Requires complete P4 / revision 40 / web-v0.1.29'; end if;
 if to_regclass('ml_private.lat31_original') is not null or to_regclass('ml_private.lat31_cache') is not null
    or exists(select 1 from pg_trigger where tgrelid='ml_private.catalog'::regclass and tgname in ('lat31_refresh','lat31_truncate'))
    or exists(select 1 from pg_proc where pronamespace='ml_private'::regnamespace and left(proname,6)='lat31_')
    then raise exception 'Unexpected v31 overlay: verify and roll back v31 at 031 before numbered P4 migrations'; end if;
 if to_regclass('ml_private.rooms') is null or to_regprocedure('public.ml_room(jsonb)') is null
    or to_regprocedure('public.ml_watch(jsonb)') is null then raise exception 'Missing room schema'; end if;
 if exists(select 1 from pg_roles r where r.rolname in ('anon','authenticated') and (has_schema_privilege(r.oid,'ml_private','USAGE')
  or has_schema_privilege(r.oid,'ml_p4g0','USAGE') or has_schema_privilege(r.oid,'ml_p4g3','USAGE') or has_schema_privilege(r.oid,'ml_p4g4','USAGE'))) then
  raise exception 'Unexpected private schema privileges'; end if;
end $guard$;`;
const start=`${header}begin;
set local search_path=pg_catalog;
lock table ml_private.catalog in share row exclusive mode;
${guard}`;
const provenance=`if (select count(*) from ml_private.lat40_original) <> ${defs.length}
 or exists(select 1 from ml_private.lat40_original b where b.signature<>all(${list(defs)}) or b.build<>'${stamp}'
  or b.installed is null or b.installed is distinct from md5(pg_get_functiondef(to_regprocedure(b.signature)))
  or (b.original is null) is distinct from (b.signature=any(${list(added)}))
  or b.original_md5 is distinct from md5(b.original)) then
 raise exception 'Overlay signature drift: inspect before replacing or rolling back v40'; end if;`;
const verify=`${guard}
do $verify$
declare v text; profile jsonb; begin
 ${provenance}
 if (select count(*) from pg_trigger t where tgrelid='ml_private.catalog'::regclass
  and ((t.tgname='lat40_refresh' and t.tgtype=29) or (t.tgname='lat40_truncate' and t.tgtype=32)) and t.tgfoid='ml_private.lat40_changed()'::regprocedure
  and t.tgenabled in ('O','A'))<>2 then raise exception 'Cache refresh triggers missing or disabled'; end if;
 if (select count(*) from pg_class where oid in ('ml_private.lat40_original'::regclass,'ml_private.lat40_cache'::regclass) and relrowsecurity)<>2 then raise exception 'Overlay RLS disabled'; end if;
 if exists (select 1 from pg_roles r where r.rolname in ('anon','authenticated') and (
  has_table_privilege(r.oid,'ml_private.lat40_original','SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
  or has_table_privilege(r.oid,'ml_private.lat40_cache','SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
  or exists(select 1 from ml_private.lat40_original b where has_function_privilege(r.oid,to_regprocedure(b.signature),'EXECUTE')))) then raise exception 'Unexpected private overlay privileges'; end if;
 foreach v in array array['web-v0.1.25','web-v0.1.29'] loop
  select value into profile from ml_private.catalog where key='ruleset:'||v;
  if profile is null or (profile#>>'{manifest,status}' in ('playable','development')) is not true
    or jsonb_typeof(profile->'runtimeData') is distinct from 'object'
    or (select data from ml_private.lat40_cache where version=v and bucket='profile' and item='') is distinct from profile
    or (select jsonb_object_agg(item,data) from ml_private.lat40_cache where version=v and bucket='runtime') is distinct from profile->'runtimeData'
    or (select jsonb_object_agg(item,data) from ml_private.lat40_cache where version=v and bucket='card') is distinct from profile#>'{runtimeData,cards}'
    or (select jsonb_object_agg(item,data) from ml_private.lat40_cache where version=v and bucket='map') is distinct from profile#>'{mapDefinition,map}'
    or (select jsonb_object_agg(item,data) from ml_private.lat40_cache where version=v and bucket='part') is distinct from
       (select jsonb_object_agg(key,value) from jsonb_each(profile) where key in ('locationPolicy','mapDefinition','characterTraits','environment','manifest','p3'))
   then raise exception 'Incomplete or stale latency cache: %',v; end if;
 end loop;
end $verify$;`;
const apply=`${start}
do $install$
declare sig text; ddl text; begin
 if to_regclass('ml_private.lat40_original') is not null then
  ${provenance}
 else
  if to_regclass('ml_private.lat40_cache') is not null or exists(
   select 1 from pg_trigger where tgrelid='ml_private.catalog'::regclass and tgname in ('lat40_refresh','lat40_truncate'))
    then raise exception 'Unexpected v40 artifacts'; end if;
  if exists(select 1 from (values ${fingerprints.join(',\n   ')}) fingerprints(sig_name,expected)
   left join pg_proc p on p.oid=to_regprocedure(sig_name)
   where md5(replace(p.prosrc,chr(13)||chr(10),chr(10))) is distinct from expected
     or p.prosecdef is distinct from (sig_name='ml_private.room_v1(jsonb)')) then
   raise exception 'Original routine differs from frozen P4; review before installing 041'; end if;
  create table ml_private.lat40_original(signature text primary key,original text,original_md5 text,installed text,build text not null);
  create table ml_private.lat40_cache(version text not null,bucket text not null,item text not null,data jsonb not null,primary key(version,bucket,item));
  alter table ml_private.lat40_cache alter column data set storage external;
  revoke all on ml_private.lat40_cache,ml_private.lat40_original from public,anon,authenticated;
  alter table ml_private.lat40_cache enable row level security;
  alter table ml_private.lat40_original enable row level security;
  foreach sig in array ${list(old)} loop
   ddl:=pg_get_functiondef(to_regprocedure(sig));
   if ddl is null then raise exception 'Missing original function %',sig; end if;
   insert into ml_private.lat40_original values(sig,ddl,md5(ddl),null,'${stamp}');
  end loop;
  foreach sig in array ${list(added)} loop
   if to_regprocedure(sig) is not null then raise exception 'Unexpected existing helper %',sig; end if;
   insert into ml_private.lat40_original values(sig,null,null,null,'${stamp}');
  end loop;
 end if;
end $install$;

${sql}

${added.map(sig=>'revoke all on function '+sig+' from public,anon,authenticated;').join('\n')}
drop trigger if exists lat40_refresh on ml_private.catalog;
drop trigger if exists lat40_truncate on ml_private.catalog;
create trigger lat40_refresh after insert or update or delete on ml_private.catalog
 for each row execute function ml_private.lat40_changed();
create trigger lat40_truncate after truncate on ml_private.catalog
 for each statement execute function ml_private.lat40_changed();
select ml_private.lat40_load(substr(key,9),value) from ml_private.catalog
 where key in ('ruleset:web-v0.1.25','ruleset:web-v0.1.29');
update ml_private.lat40_original set installed=md5(pg_get_functiondef(to_regprocedure(signature)));
${verify}
commit;`;
const rollback=`${start}
do $restore$
declare saved record; begin
 ${provenance}
 for saved in select * from ml_private.lat40_original where original is not null order by signature loop
  execute saved.original;
  if pg_get_functiondef(to_regprocedure(saved.signature)) is distinct from saved.original then
    raise exception 'Could not restore original %',saved.signature; end if;
 end loop;
end $restore$;
drop trigger lat40_refresh on ml_private.catalog;
drop trigger lat40_truncate on ml_private.catalog;
${[...added].reverse().map(sig=>'drop function '+sig+';').join('\n')}
drop table ml_private.lat40_cache,ml_private.lat40_original;
${guard}
commit;`;
for(const [name,body] of Object.entries({"041_p4_performance":apply,rollback,verify:header+'begin read only;\nset local search_path=pg_catalog;\n'+verify+'\nselect public.ml_health();\ncommit;'})){
 const path=root+'/'+name+'.sql', out=body.trimEnd()+'\n';
 if(check){if((await readFile(path,'utf8')).replaceAll('\r\n','\n')!==out)throw Error(path+' differs from generator');}
 else await writeFile(path,out);
}
console.log('Performance v40: v25/v29; '+old.length+' replacements and '+added.length+' private helpers.');
