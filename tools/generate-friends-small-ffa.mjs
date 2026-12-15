import {readFileSync,writeFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const g0=read('database/migrations/036_p4_g0.sql');
const perf=read('database/performance/v40/041_p4_performance.sql');
const social=read('database/migrations/006_social.sql');
function fn(src,name) {
 const start=src.lastIndexOf('create or replace function '+name+'(');
 if(start<0)throw Error('Missing baseline '+name);
 const tail=src.slice(start), tag=tail.match(/\bas (\$\w*\$)/i);
 if(!tag)throw Error('Missing delimiter for '+name);
 const end=tail.indexOf(tag[1]+';',tag.index+tag[0].length);
 if(end<0)throw Error('Missing end for '+name);
 return tail.slice(0,end+tag[1].length+1);
}
function replace(s,key,value) {
 if(!s.includes(key))throw Error('Baseline drift: '+key);
 return s.replaceAll(key,value);
}
const funcs=[];
function add(name,changes,src=g0) {
 let s=fn(src,name);
 if(typeof changes==='function')s=changes(s);
 else for(const [from,to] of changes)s=replace(s,from,to);
 funcs.push(s);
}
const g=name=>'ml_p4g0.'+name;
const players="jsonb_array_length(s->'players')";
const order="jsonb_array_length(s->'order')";
const size="jsonb_array_length(setup->'seats')";
const orderSize="jsonb_array_length(setup->'order')";
const seats=n=>'ml_private.friends_ffa_seats('+n+')';
const nulls=n=>'ml_private.friends_ffa_nulls('+n+')';
const four='[0,1,2,3]';
const seatValue="'"+four+"'::jsonb";
const oldNull="'[null,null,null,null]'::jsonb";
const legacyLoops=[
 'pump','classic_environment','classic_environment_before_patch','start_round_legacy','pump_before_stage3',
 'damage_before_stage3','finish_before_stage3','choose_before_stage3','choose_before_stage4',
 'stage3_damage_before_stage4','p3f_complete_damage','p3g_equipment_valid','p3h_gear_refresh','p3h_gear_public','p3h_birth_choose',
 'p4a_deaths','p4b_weakened','p4c_finalize_kills'
];
for(const k of legacyLoops)add(g(k),[['0..3 loop','0..('+players+'-1) loop']]);
for(const k of ['next_turn','next_turn_legacy','next_turn_before_stage3'])
 add(g(k),s=>replace(s,'cursor<4','cursor<'+order).replaceAll('%4 order by i) from generate_series(0,3)','%'+order+' order by i) from generate_series(0,'+order+'-1)'));
for(const k of ['validate','validate_before_stage3'])add(g(k),s=>replace(s,seatValue,seats(players))
 .replaceAll('jsonb_array_length(s->\'players\')=4',"(jsonb_array_length(s->'players')=4 or (s->>'version'='web-v0.1.25' and s->>'mode'='ffa' and jsonb_array_length(s->'players') in (2,3)))")
 .replaceAll('0..3 loop','0..('+players+'-1) loop')
 .replaceAll("from ml_p4g0.arr(s->'players') member)=4", "from ml_p4g0.arr(s->'players') member)="+players)
 .replaceAll('not ml_p4g0.p4c_dying(s,a) then','not ml_p4g0.p4c_dying(s,a) and not ml_private.friends_ffa_pending_cleanup(s,a) then'));
add(g('allocate_spawns'),[
 ["jsonb_array_length(ids)=4","(jsonb_array_length(ids)=4 or (v='web-v0.1.25' and jsonb_array_length(ids) in (2,3)))"],
 ["count(distinct x) from ml_p4g0.arr(ids) x)=4","count(distinct x) from ml_p4g0.arr(ids) x)=jsonb_array_length(ids)"],
 ['必须有四个不同角色','角色人数不符或不唯一']
]);
 // Keep v25's RNG consumption for four seats, including the teamPair draw in FFA.
add(g('create_game'),s=>{
 s=replace(s,seatValue,seats(size));
 s=replace(s,"'必须有四个固定座位'", "'座位必须连续且人数有效'");
 s=replace(s,"'座位必须连续且人数有效');","'座位必须连续且人数有效');\n perform ml_p4g0.need("+size+"=4 or (rulev='web-v0.1.25' and setup->>'mode'='ffa' and "+size+" in (2,3)),'只有普通各自为战支持2至3人');");
 s=replace(s,"jsonb_array_length(chars)=4 and (select count(distinct x) from ml_p4g0.arr(chars) x)=4","jsonb_array_length(chars)="+size+" and (select count(distinct x) from ml_p4g0.arr(chars) x)="+size);
 s=replace(s,"jsonb_build_array(s->'_shuffle'->0,s->'_shuffle'->1,s->'_shuffle'->2,s->'_shuffle'->3)","(select jsonb_agg(x order by i) from jsonb_array_elements(s->'_shuffle') with ordinality t(x,i) where i<="+size+")");
 s=replace(s,"s:=ml_p4g0.shuffle(s,'"+four+"')","s:=ml_p4g0.shuffle(s,"+seats(size)+")");
 s=replace(s,'0..3 loop','0..('+size+'-1) loop');
 s=replace(s,'(firstn+i)%4) from generate_series(0,3)','(firstn+i)%'+size+' order by i) from generate_series(0,'+size+'-1)');
 s=replace(s,'firstn between 0 and 3','firstn between 0 and '+size+'-1');
 s=replace(s,'ml_p4g0.int(s,4)','ml_p4g0.int(s,'+size+')');
 return s.replaceAll("'四人'||","(case "+size+" when 2 then '两人' when 3 then '三人' else '四人' end)||");
});
add(g('create_draft'),[
 [seatValue,seats(orderSize)],
 ["'选角需要四个固定座位的行动顺序');","'选角需要连续座位');\n perform ml_p4g0.need("+orderSize+"=4 or (catalogv='web-v0.1.25' and setup->>'mode'='ffa' and "+orderSize+" in (2,3)),'只有普通各自为战支持2至3人');"],
 ["jsonb_array_length(setup->'teams')=4","jsonb_array_length(setup->'teams')="+orderSize],
 ["'[\"S1\",\"S2\",\"S3\",\"S4\"]'::jsonb","(select jsonb_agg('S'||seat_no order by seat_no) from generate_series(1,"+orderSize+") seat_no)"],
 ['0..3 loop','0..('+orderSize+'-1) loop'],
 [oldNull,nulls(orderSize)]
]);
add(g('validate_draft'),s=>replace(s,seatValue,seats(order))
 .replaceAll("jsonb_array_length(s#>'{courses,selected}')=4","jsonb_array_length(s#>'{courses,selected}')="+order)
 .replace(/(?<=(?:selected'\)|->'teams'\)|::int))=4/g,'='+order)
 .replaceAll('between 0 and 4','between 0 and '+order)
 .replaceAll('between 0 and 3','between 0 and '+order+'-1')
 .replaceAll('0..3 loop','0..('+order+'-1) loop'));
add(g('draft_offer'),[["(s->>'cursor')::int=4","(s->>'cursor')::int="+order],[oldNull,nulls(order)]]);
add(g('p4a_course_offer'),[['if c=4','if c='+order]]);
add(g('p3d_spawn_safe'),[["(s->>'cursor')::int=4","(s->>'cursor')::int="+order],["::int..3 loop","::int..("+order+"-1) loop"]]);
add(g('draft_view'),[['viewer between 0 and 3','viewer between 0 and '+order+'-1']]);
add(g('dispatch_draft'),[['between 0 and 3','between 0 and jsonb_array_length(previous->\'order\')-1']]);
for(const k of ['p3g_dispatch_core','p3g_dispatch_step'])
 add(g(k),[['between 0 and 3','between 0 and jsonb_array_length(previous->\'players\')-1']]);

add(g('stage4_create_draft'),s=>replace(s,'at double precision)','at double precision, n integer)')
 .replace('pool jsonb;family text;a integer;begin',"pool jsonb;family text;a integer;begin\n perform ml_p4g0.need(mode='ffa' and n in (2,3),'小房间只支持普通各自为战');")
 .replace('ml_p4g0.int(s,4)','ml_p4g0.int(s,n)')
 .replace("'"+four+"'","ml_private.friends_ffa_seats(n)")
 .replace('0..3 loop','0..n-1 loop')
 .replace('%4 order by i) from generate_series(0,3)','%n order by i) from generate_series(0,n-1)'));
add(g('stage3_complete_draft'),[["'seats',"+seatValue,"'seats',"+seats("jsonb_array_length(r.draft->'order')")]]);
add(g('p4a_initialize'),[
 ["coalesce(courses,'[null,null,null,null]')","coalesce(courses,"+nulls(players)+")"],
 ['jsonb_array_length(courses)=4','jsonb_array_length(courses)='+players],
 ['0..3 loop','0..('+players+'-1) loop']
]);
add(g('p4a_valid'),[["jsonb_array_length(p->'courses')<>4","jsonb_array_length(p->'courses')<>"+players],["0..3 loop","0..("+players+"-1) loop"]]);
for(const k of ['p4a_public_base','p4b_public_base','p4c_public_base','p4a_public'])
 add(g(k),[["generate_series(0,3)","generate_series(0,"+players+"-1)"]]);
for(const sig of ['ml_private.room_v1'])add(sig,s=>{
 const prefix="if p_request ? 'playerCount' then\n  perform ml_private.need(op='create' and jsonb_typeof(p_request->'playerCount')='number' and p_request->>'playerCount' in ('2','3','4'),'建房人数只能选2、3或4人');\n end if;\n ";
 s=replace(s,'ml_private.room_v1(', 'ml_private.friends_ffa_room_v1(');
 s=s.replace("if op='configure-gods' then",prefix+"if op='configure-gods' then");
 s=replace(s,"'op','token','requestId','name','code'","'op','token','requestId','name','playerCount','code'");
 s=replace(s,"values(next_code,at,at,'[null,null,null,null]')","values(next_code,at,at,ml_private.friends_ffa_nulls(coalesce((p_request->>'playerCount')::int,4)))");
 s=replace(s,'in 0..3 loop',"in 0..jsonb_array_length(r.members)-1 loop");
 s=replace(s,"r.mode:=p_request->>'mode';","perform ml_private.need(p_request->>'mode'='ffa' or jsonb_array_length(r.members)=4,'2对2需要四人房'); r.mode:=p_request->>'mode';");
 s=replace(s,"if ml_p4g1.g1_configured(r.id)<>(p_request->>'enabled')::boolean then","perform ml_private.need((p_request->>'enabled')::boolean=false or jsonb_array_length(r.members)=4,'神牌模式需要四人房');\n   if ml_p4g1.g1_configured(r.id)<>(p_request->>'enabled')::boolean then");
 s=replace(s,"=4,'需要四人在线且全部准备'","=jsonb_array_length(r.members),'需要房间满员、全员在线且准备'");
 const pos=s.indexOf("elsif op='start'");
 const end=s.indexOf("elsif op='leave'",pos);
 const start=s.slice(pos,end);
 const random=start.match(/ml_private\.stage4_create_draft\(r\.mode,(jsonb_build_object\(.+?\)),at\)/)?.[1];
 if(!random)throw Error('Room draft creation expected');
 return s.slice(0,pos)+replace(start,'else ml_private.stage4_create_draft(', "when jsonb_array_length(r.members)<4 then ml_p4g0.stage4_create_draft(r.mode,"+random+",at,jsonb_array_length(r.members)) else ml_private.stage4_create_draft(")+s.slice(end);
},perf);
add('public.ml_room',[
 ['return ml_private.room_v1(p_request);','return ml_private.friends_ffa_snapshot(ml_private.friends_ffa_room_v1(p_request));']
],social);
add('public.ml_watch',s=>{
 const line=s.match(/return jsonb_build_object\('ok',true,'snapshot',ml_private\.watch_view\(r,w,at\)\);/);
 if(!line)throw Error('Watch snapshot expected');
 return replace(s,line[0],line[0].replace('return ','return ml_private.friends_ffa_snapshot(').replace(/;$/,');'));
},social);
const output='-- Generated from 036, 041 and the 006 public entrypoints. Friends only. Do not edit released migrations.\n'+
"begin;\nset local search_path=pg_catalog;\nset local check_function_bodies=off;\n"+
"do $$begin if (public.ml_health() @> '{\"ok\":true,\"engineRevision\":40}'::jsonb) is not true or to_regclass('ml_private.lat40_original') is null then raise exception 'Friends FFA requires verified 040+041'; end if;end $$;\n"+
"create or replace function ml_private.friends_ffa_seats(n integer) returns jsonb language sql immutable set search_path=pg_catalog as $$select jsonb_agg(i order by i) from generate_series(0,n-1) i$$;\n"+
"create or replace function ml_private.friends_ffa_nulls(n integer) returns jsonb language sql immutable set search_path=pg_catalog as $$select jsonb_agg('null'::jsonb) from generate_series(1,n)$$;\n"+
"create or replace function ml_private.friends_ffa_snapshot(v jsonb) returns jsonb language sql immutable set search_path=pg_catalog as $$select case when jsonb_typeof(v#>'{snapshot,members}')='array' then jsonb_set(v,'{snapshot,playerCount}',to_jsonb(jsonb_array_length(v#>'{snapshot,members}'))) else v end$$;\n"+
// The base validator cannot inspect a partially processed hit batch. Allow
// a zero-health seat to await cleanup only while that exact server frame
// is suspended and lists that seat as injured. With four seats it stays false.
"create or replace function ml_private.friends_ffa_pending_cleanup(s jsonb,a integer) returns boolean language sql immutable set search_path=pg_catalog as $$"+
"select coalesce(s->>'version'='web-v0.1.25' and s->>'mode'='ffa' and jsonb_array_length(s->'players') in (2,3) and s->>'phase'='choice' "+
" and s#>array['players',a::text,'eliminated']='null'::jsonb and frame->'batch'=s->'batch' "+
" and frame->'injured' @> jsonb_build_array(jsonb_build_object('target',a)),false) "+
"from (select case s#>>'{choice,kind}' when 'f-tenacity' then s#>'{choice,data}' when 'course-rescue' then s#>'{p4,c,rescue,frame}' end as frame) f$$;\n"+
funcs.join('\n\n')+
"\nrevoke all on function ml_private.friends_ffa_seats(integer),ml_private.friends_ffa_nulls(integer),ml_private.friends_ffa_snapshot(jsonb),ml_private.friends_ffa_pending_cleanup(jsonb,integer),ml_private.friends_ffa_room_v1(jsonb),ml_p4g0.stage4_create_draft(text,jsonb,double precision,integer) from public,anon,authenticated;\ncommit;\n";
const file=new URL('../database/performance/v40/042_friends_small_ffa.sql',import.meta.url);
if(process.argv.includes('--check')){if(readFileSync(file,'utf8')!==output)throw Error('Friends SQL is stale');}
else writeFileSync(file,output);
