-- Generated from 036, 041 and the 006 public entrypoints. Friends only. Do not edit released migrations.
begin;
set local search_path=pg_catalog;
set local check_function_bodies=off;
do $$begin if (public.ml_health() @> '{"ok":true,"engineRevision":40}'::jsonb) is not true or to_regclass('ml_private.lat40_original') is null then raise exception 'Friends FFA requires verified 040+041'; end if;end $$;
create or replace function ml_private.friends_ffa_seats(n integer) returns jsonb language sql immutable set search_path=pg_catalog as $$select jsonb_agg(i order by i) from generate_series(0,n-1) i$$;
create or replace function ml_private.friends_ffa_nulls(n integer) returns jsonb language sql immutable set search_path=pg_catalog as $$select jsonb_agg('null'::jsonb) from generate_series(1,n)$$;
create or replace function ml_private.friends_ffa_snapshot(v jsonb) returns jsonb language sql immutable set search_path=pg_catalog as $$select case when jsonb_typeof(v#>'{snapshot,members}')='array' then jsonb_set(v,'{snapshot,playerCount}',to_jsonb(jsonb_array_length(v#>'{snapshot,members}'))) else v end$$;
create or replace function ml_private.friends_ffa_pending_cleanup(s jsonb,a integer) returns boolean language sql immutable set search_path=pg_catalog as $$select coalesce(s->>'version'='web-v0.1.25' and s->>'mode'='ffa' and jsonb_array_length(s->'players') in (2,3) and s->>'phase'='choice'  and s#>array['players',a::text,'eliminated']='null'::jsonb and frame->'batch'=s->'batch'  and frame->'injured' @> jsonb_build_array(jsonb_build_object('target',a)),false) from (select case s#>>'{choice,kind}' when 'f-tenacity' then s#>'{choice,data}' when 'course-rescue' then s#>'{p4,c,rescue,frame}' end as frame) f$$;
create or replace function ml_p4g0.pump(s jsonb,at double precision) returns jsonb language plpgsql volatile set search_path=pg_catalog,ml_private as $$ declare t jsonb;a integer;p jsonb;due jsonb;guard integer:=0;allowed boolean;ap integer;countn numeric;cells jsonb;cursor integer;kind text;begin at:=ml_p4g0.p3g_now(s,at);s:=ml_p4g0.p3g_at(s,at);
 if s->>'version' not in ('web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then return ml_p4g0.pump_before_stage3(s,at);end if;
 while s->'choice'='null'::jsonb and s->>'phase'<>'over' loop at:=ml_p4g0.p3g_now(s,at);s:=ml_p4g0.p3h_observe_hp(s);
 due:=ml_p4g0.stage3_overflow(s,s->'order')->0;
 if due is not null then a:=(due->>'actor')::int;s:=ml_p4g0.select_choice(s,'xiao-overflow',a,at,jsonb_build_object('source',due->'collector','count',due->'count','cards',s#>array['players',a::text,'hand']));exit;end if;
 if s->>'version' in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then s:=ml_p4g0.stage4_begin_interrupt(s,at);if s->>'_interruptBegan'='true' then s:=s-'_interruptBegan';continue;end if;s:=s-'_interruptBegan';end if;
 if ml_p4g0.p3h_should_yield(s) then return ml_p4g0.end_turn(s,at);end if;if ml_p4g0.p3dw_enabled(s) and jsonb_array_length(s->'queue')=0 and not ml_p4g0.stage3_alive(s,(s->>'active')::int) then s:=ml_p4g0.finish(s,false,at);if s->>'phase'<>'over' then s:=jsonb_set(s,'{queue}',jsonb_build_array(jsonb_build_object('kind','next')));continue;end if;end if;exit when jsonb_array_length(s->'queue')=0;guard:=guard+1;perform ml_p4g0.need(guard<200,'内部流程未收敛');t:=s->'queue'->0;s:=jsonb_set(s,'{queue}',(s->'queue')-0);a:=coalesce((t->>'actor')::int,(s->>'active')::int);p:=s->'players'->a;
 case t->>'kind'
 when 'stage3' then s:=ml_p4g0.stage3_handle_task(s,t,at);if s->>'phase'='action' and s->'choice'='null'::jsonb then s:=ml_p4g0.resume(s,at);end if;
 when 'water' then if ml_p4g0.classic_owes_water(s,a) or (t#>>'{data,entry}'='true' and (p->>'hp')::numeric>0 and jsonb_array_length(p->'hand')>0) then if s->>'version' in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') and ml_p4g0.stage4_combat_gear(s,a,'basic-069') is not null and coalesce(t#>>'{data,noTang}','false')<>'true' then if ml_p4g0.stage4_ignore_location(s,a) then null;else s:=ml_p4g0.select_choice(s,'gear-terrain',a,at,jsonb_build_object('data',jsonb_build_object('task',t)));end if;else s:=ml_p4g0.select_choice(s,'water-discard',a,at,jsonb_build_object('count',1,'cards',p->'hand'));end if;end if;
 when 'classic-start' then
 for a in 0..(jsonb_array_length(s->'players')-1) loop p:=s->'players'->a;if (p->>'hp')::numeric>0 and (s->>'version' not in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') or ml_p4g0.stage4_on_board(s,a)) then p:=p||jsonb_build_object('skillUsed',false,'rewarded','[]'::jsonb);s:=ml_p4g0.put_player(s,a,p);s:=ml_p4g0.stage3_round_gain_allowed(s,a);allowed:=(s->>'_allowed')::boolean;s:=s-'_allowed';
 if allowed and (p->>'ap')::int<5+ml_p4g0.p4a_bonus(s,a) and p->>'character'<>'character-031' then s:=ml_p4g0.stage3_gain_ap(s,a,ml_p4g0.p3h_ren_round_ap(s,a,3));s:=s-'_gain';s:=ml_p4g0.emit(s,'ap',ml_p4g0.name(s,a)||' 轮开始获得'||ml_p4g0.p3h_ren_round_ap(s,a,3)||'AP → '||(s#>>array['players',a::text,'ap']));end if;end if;end loop;
 s:=ml_p4g0.classic_refresh(s);s:=ml_p4g0.emit(s,'round','第'||(s->>'round')||'轮开始，毒区：'||(select string_agg(x#>>'{}','、') from ml_p4g0.arr(s#>'{classic,poison}') x)||case when s#>>'{classic,farmClosed}'='true' then '；高唐农场已封闭' else '' end);s:=ml_p4g0.stage3_prepend(s,jsonb_build_array(jsonb_build_object('kind','after-env')));
 when 'round-next' then s:=ml_p4g0.p3h_take_extra(s,jsonb_build_array(t)||(s->'queue'));if s->>'_hExtraTaken'='true' then s:=s-'_hExtraTaken';continue;end if;s:=s-'_hExtraTaken'; s:=ml_p4g0.finish(s,false,at);if s->>'phase'<>'over' then s:=s||jsonb_build_object('round',(s->>'round')::int+1,'cursor',0);s:=ml_p4g0.start_round(s,at);end if;
 when 'walk' then if s->>'version' in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then s:=ml_p4g0.stage4_resume_walk(s,coalesce(t->'path','[]'),at);else s:=ml_p4g0.classic_walk(s,coalesce(t->'path','[]'),at);end if;
 when 'after-env' then s:=ml_p4g0.finish(s,false,at);if s->>'phase'<>'over' then cursor:=0;while not ml_p4g0.stage3_alive(s,(s->'order'->>cursor)::int) loop cursor:=cursor+1;end loop;s:=s||jsonb_build_object('cursor',cursor);s:=ml_p4g0.stage3_prepend(s,jsonb_build_array(jsonb_build_object('kind','turn-start','actor',s->'order'->cursor)));end if;
 when 'turn-start' then
 if t#>>'{data,resuming}' is distinct from 'true' then
 s:=jsonb_set(s,'{classic,shipUsed}',(select coalesce(jsonb_agg(x),'[]') from ml_p4g0.arr(s#>'{classic,shipUsed}') x where x<>to_jsonb(a)));
 s:=s||jsonb_build_object('active',a,'phase','resolving','clock',jsonb_build_object('remaining',60000,'since',at));s:=ml_p4g0.put_player(s,a,p||jsonb_build_object('moved',false,'attacks',0));s:=ml_p4g0.stage3_turn_start(s,a);if s->>'version' in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') and s#>>array['stage4','offMap',a::text]='true' then s:=ml_p4g0.stage3_prepend(s,jsonb_build_array(jsonb_build_object('kind','turn-start','actor',a,'data',jsonb_build_object('resuming',true))));s:=ml_p4g0.stage4_return(s,a,at);continue;end if;end if;
 if ml_p4g0.p3f_enabled(s) and t#>>'{data,fDriftDone}' is distinct from 'true' and ml_p4g0.stage4_on_board(s,a) and s#>>array['players',a::text,'character']='character-051' then s:=ml_p4g0.stage3_prepend(s,jsonb_build_array(ml_p4g0.stage3_task('f-drift',jsonb_build_object('actor',a,'data',jsonb_build_object('root','turn'||(s#>>'{stage3,turn}')))),jsonb_build_object('kind','turn-start','actor',a,'data',jsonb_build_object('resuming',true,'fDriftDone',true))));continue;end if;
 if ml_p4g0.p3g_enabled(s) and t#>>'{data,gCubeDone}' is distinct from 'true' and jsonb_array_length(ml_p4g0.p3g_cube_start_tasks(s,a))>0 then s:=ml_p4g0.stage3_prepend(s,ml_p4g0.p3g_cube_start_tasks(s,a)||jsonb_build_array(jsonb_build_object('kind','turn-start','actor',a,'data',coalesce(t->'data','{}')||jsonb_build_object('resuming',true,'gCubeDone',true))));continue;end if;
 if ml_p4g0.p3h_enabled(s) and t#>>'{data,hStartDone}' is distinct from 'true' and jsonb_array_length(ml_p4g0.p3h_start_tasks(s,a))>0 then s:=ml_p4g0.stage3_prepend(s,ml_p4g0.p3h_start_tasks(s,a)||jsonb_build_array(jsonb_build_object('kind','turn-start','actor',a,'data',coalesce(t->'data','{}')||jsonb_build_object('resuming',true,'hStartDone',true))));continue;end if;
 s:=ml_p4g0.stage3_start_gain_allowed(s,a);allowed:=(s->>'_allowed')::boolean;s:=s-'_allowed';p:=s->'players'->a;
 if allowed and p->>'character'='character-031' and (p->>'ap')::int<6+ml_p4g0.p4a_bonus(s,a) then p:=p||jsonb_build_object('ap',6+ml_p4g0.p4a_bonus(s,a));s:=ml_p4g0.put_player(s,a,p);s:=ml_p4g0.emit(s,'ap',ml_p4g0.name(s,a)||' 行动开始补至'||(p->>'ap')||'AP');end if;
 ap:=case when allowed then ml_p4g0.stage4_location_ap(s,a) else (p->>'ap')::int end;
 if ap>(p->>'ap')::int then s:=ml_p4g0.stage3_gain_ap(s,a,ap-(p->>'ap')::int);s:=s-'_gain';s:=ml_p4g0.emit(s,'ap',ml_p4g0.name(s,a)||' 尚德荟获得1AP → '||(s#>>array['players',a::text,'ap']));end if;
 s:=ml_p4g0.p3c_sleep(s,a,allowed);s:=ml_p4g0.emit(s,'turn',ml_p4g0.name(s,a)||' 开始行动');if (s->>'round')::int>1 and coalesce(s#>>array['stage4','drawBlocked',a::text],'false')<>'true' then if ml_p4g0.p3g_enabled(s) and p->>'character'='character-009' then null;else s:=ml_p4g0.draw(s,a,ml_p4g0.stage4_location_draw(s,a)+ml_p4g0.p3g_cube_draw(s,a));end if;elsif ml_p4g0.p3g_cube_draw(s,a)>0 then s:=ml_p4g0.draw(s,a,ml_p4g0.p3g_cube_draw(s,a));end if;
 s:=ml_p4g0.stage3_prepend(s,case when ml_p4g0.p3g_enabled(s) and p->>'character'='character-009' and (s->>'round')::int>1 and coalesce(s#>>array['stage4','drawBlocked',a::text],'false')<>'true' then jsonb_build_array(ml_p4g0.stage3_task('g-white-eye',jsonb_build_object('actor',a))) else '[]'::jsonb end||case when p->>'character'='character-010' then jsonb_build_array(ml_p4g0.stage3_task('east',jsonb_build_object('actor',a))) else '[]'::jsonb end||jsonb_build_array(jsonb_build_object('kind','action')));if p->>'character'='character-027' and (s->>'version' not in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') or s#>>array['stage4','drawBlocked',a::text]<>'true') then s:=ml_p4g0.select_choice(s,'draw-start',a,at);end if;
 when 'action' then if ml_p4g0.p3h_enabled(s) and s#>array['stage3','h','frozenBy',a::text]<>'null'::jsonb then s:=jsonb_set(s,array['stage3','h','frozenBy',a::text],'null');s:=ml_p4g0.emit(s,'skill','S'||(a+1)||' 冰封之力：跳过本次自由行动，继续个人结束结算');s:=ml_p4g0.end_turn(s,at);else s:=jsonb_set(s,'{phase}','"action"');s:=ml_p4g0.resume(s,at);end if;
 when 'end-draw' then s:=ml_p4g0.stage3_prepend(s,jsonb_build_array(jsonb_build_object('kind','cave-end')));if p->>'character'='character-027' and (p->>'hp')::numeric>0 and (s->>'version' not in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') or ml_p4g0.stage4_on_board(s,a)) and ml_p4g0.budget(s,at)>0 then s:=ml_p4g0.select_choice(s,'draw-end',a,at);end if;
 when 'cave-end' then s:=ml_p4g0.cave_ending(s,a);if jsonb_array_length(s->'_hits')>0 then s:=ml_p4g0.damage(s,s->'_hits',true);s:=ml_p4g0.stage3_prepend(s,(s->'_triggers')||jsonb_build_array(jsonb_build_object('kind','cave-after','actor',a)));s:=s-'_triggers';else s:=ml_p4g0.stage3_prepend(s,jsonb_build_array(jsonb_build_object('kind','cave-after','actor',a)));end if;s:=s-'_hits';
 when 'cave-after' then s:=ml_p4g0.finish(s,false,at);if s->>'phase'<>'over' then s:=ml_p4g0.stage3_prepend(s,jsonb_build_array(jsonb_build_object('kind','discard','actor',a)));end if;
 when 'discard' then countn:=jsonb_array_length(p->'hand')-ml_p4g0.p4a_hand_limit(s,a);s:=ml_p4g0.stage3_prepend(s,jsonb_build_array(jsonb_build_object('kind','next')));if (p->>'hp')::numeric>0 and countn>0 then s:=ml_p4g0.select_choice(s,'discard',a,at,jsonb_build_object('count',countn,'cards',p->'hand'));end if;
 when 'cleanup' then s:=ml_p4g0.exercise_discard(s,s->'resolving');s:=s||jsonb_build_object('resolving','[]'::jsonb,'attack',null);s:=ml_p4g0.finish(s,false,at);if s->>'phase'<>'over' then if ml_p4g0.stage3_alive(s,(s->>'active')::int) then s:=ml_p4g0.resume(jsonb_set(s,'{phase}','"action"'),at);else s:=ml_p4g0.stage3_prepend(s,jsonb_build_array(jsonb_build_object('kind','next')));end if;end if;when 'next' then s:=ml_p4g0.next_turn(s,at);
 when 'trigger' then
 if (p->>'hp')::numeric<=0 then continue;end if;kind:=t->>'trigger';
 if kind='lemon-reward' then if t ? 'source' and not (s#>array['players',t->>'source','rewarded'] @> jsonb_build_array(a)) then s:=ml_p4g0.select_choice(s,kind,a,at,jsonb_build_object('source',t->'source'));end if;
 elsif p->>'skillUsed'='false' then
 if (kind='lemon-support' and (p->>'ap')::int>=1) or (kind='runner-roll' and (p->>'ap')::int>=2) then s:=ml_p4g0.select_choice(s,kind,a,at);end if;
 if kind='teleport' then cells:=ml_p4g0.teleport_cells(s,a);if jsonb_array_length(cells)>0 then s:=ml_p4g0.select_choice(s,kind,a,at,jsonb_build_object('cells',cells));end if;end if;end if;
 else raise exception '未知内部任务';end case;end loop;return s;
end $$;

create or replace function ml_p4g0.classic_environment(s jsonb) returns jsonb language plpgsql volatile
set search_path=pg_catalog,ml_private as $$ declare hits jsonb:='[]';p jsonb;a integer;region text;old jsonb;danger boolean;streak integer;amount numeric;loss numeric;begin
 if s->>'version' not in ('web-v0.1.5','web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then return ml_p4g0.classic_environment_before_patch(s);end if;
 if s#>>'{p4,c,environmentPrepared}'='true' then s:=jsonb_set(s,'{p4,c,environmentPrepared}','false');else
 if ml_p4g0.p3g_enabled(s) and s#>>'{stage3,g,forecast,round}'=s->>'round' then s:=s||jsonb_build_object('_picked',s#>'{stage3,g,forecast,regions}');else s:=ml_p4g0.classic_pick(s,ml_p4g0.patch_bomb_regions(s),2,true);end if;s:=jsonb_set(s,'{classic,bombs}',s->'_picked');s:=s-'_picked';s:=jsonb_set(s,'{classic,bombRound}',s->'round');
 end if;
 for a in 0..(jsonb_array_length(s->'players')-1) loop p:=s->'players'->a;if ((p->>'hp')::numeric<=0 or s->>'version' in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') and not ml_p4g0.stage4_on_board(s,a)) then continue;end if;
  region:=ml_p4g0.region_at(s->>'version',p->>'cell');old:=s#>array['classic','exposure',a::text];danger:=s#>'{classic,poison}' ? region or s#>'{classic,bombs}' ? region;
  streak:=case when not danger then 0 when old->>'region'=region then (old->>'streak')::int+1 else 1 end;
  amount:=ml_p4g0.p4d_environment(s,a,ml_p4g0.p4a_environment(s,a,case when danger then power(2,least(30,streak-1))::int else 0 end));loss:=least((p->>'hp')::numeric,greatest(0,ml_p4g0.p4b_amount(s,jsonb_build_object('target',a,'amount',amount,'source',null),false)-(p->>'shield')::numeric));
  s:=jsonb_set(s,array['classic','exposure',a::text],case when loss>0 then jsonb_build_object('region',region,'streak',streak) else jsonb_build_object('region',null,'streak',0) end);
  hits:=hits||jsonb_build_array(jsonb_build_object('target',a,'amount',amount,'source',null,'category','environment'));
 end loop;return s||jsonb_build_object('_hits',hits);
end $$;

create or replace function ml_p4g0.classic_environment_before_patch(s jsonb) returns jsonb language plpgsql volatile
set search_path=pg_catalog,ml_private as $$ declare pool jsonb; hits jsonb:='[]'; p jsonb; a integer; region text; old jsonb; danger boolean; streak integer; amount numeric; loss numeric; begin
 select jsonb_agg(q.region order by q.first_cell) into pool from (select c->>'region' region,min(ord) first_cell from jsonb_array_elements(ml_p4g0.game_data(s,'cells')) with ordinality t(c,ord) where ml_p4g0.version_catalog(s->>'version')#>>array['mapDefinition','regions',c->>'region','exposure']='outdoor' group by c->>'region') q;
 s:=ml_p4g0.classic_pick(s,pool,2,true);s:=jsonb_set(s,'{classic,bombs}',s->'_picked');s:=s-'_picked';
 for a in 0..(jsonb_array_length(s->'players')-1) loop p:=s->'players'->a; if (p->>'hp')::numeric<=0 then continue; end if;
  region:=ml_p4g0.region_at(s->>'version',p->>'cell');old:=s#>array['classic','exposure',a::text];danger:=s#>'{classic,poison}' ? region or s#>'{classic,bombs}' ? region;
  streak:=case when not danger then 0 when old->>'region'=region then (old->>'streak')::int+1 else 1 end;
  amount:=case when danger then power(2,least(30,streak-1))::int else 0 end;loss:=least((p->>'hp')::numeric,greatest(0,amount-(p->>'shield')::numeric));
  s:=jsonb_set(s,array['classic','exposure',a::text],case when loss>0 then jsonb_build_object('region',region,'streak',streak) else jsonb_build_object('region',null,'streak',0) end);
  hits:=hits||jsonb_build_array(jsonb_build_object('target',a,'amount',amount,'source',null,'category','environment'));
 end loop;return s||jsonb_build_object('_hits',hits);
end $$;

create or replace function ml_p4g0.start_round_legacy(s jsonb,at double precision) returns jsonb language plpgsql volatile
set search_path=pg_catalog,ml_private as $$ declare a integer; p jsonb; hits jsonb:='[]'; amount numeric; r integer:=(s->>'round')::int; bomb jsonb:='null'; begin
 if (s#>>'{forecast,round}')::int=r then bomb:=s#>'{forecast,bomb}'; end if;
 s:=s||jsonb_build_object('safe',ml_p4g0.safe_for_version(s->>'version',r),'bomb',bomb,'forecast',null);
 s:=ml_p4g0.emit(s,'round','第'||r||'轮开始，安全格'||jsonb_array_length(s->'safe')||'，轰炸：'||coalesce(bomb#>>'{}','无'));
 for a in 0..(jsonb_array_length(s->'players')-1) loop p:=s->'players'->a; if (p->>'hp')::numeric>0 then p:=p||jsonb_build_object('skillUsed',false,'rewarded','[]'::jsonb);
  if (p->>'ap')::int<5 then p:=p||jsonb_build_object('ap',(p->>'ap')::int+3); s:=ml_p4g0.put_player(s,a,p); s:=ml_p4g0.emit(s,'ap',ml_p4g0.name(s,a)||' 轮开始获得3AP → '||(p->>'ap')); end if; s:=ml_p4g0.put_player(s,a,p);
  amount:=case when s->'safe' ? (p->>'cell') then 0 when r<=3 then 0 when r<=7 then 1 else 2 end+case when ml_p4g0.game_data(s,'map')->(p->>'cell')->'region'=bomb then 1 else 0 end;
  hits:=hits||jsonb_build_array(jsonb_build_object('target',a,'amount',amount,'source',null,'category','environment'));
 end if; end loop;
 s:=ml_p4g0.pause(s,at); s:=jsonb_set(s,'{phase}','"resolving"'); s:=ml_p4g0.damage(s,hits,true);
 s:=s||jsonb_build_object('queue',(s->'queue')||(s->'_triggers')||jsonb_build_array(jsonb_build_object('kind','after-env'))); s:=s-'_triggers'; return ml_p4g0.pump(s,at);
end $$;

create or replace function ml_p4g0.pump_before_stage3(s jsonb,at double precision) returns jsonb language plpgsql volatile
set search_path=pg_catalog,ml_private as $$ declare task jsonb; a integer; p jsonb; countn numeric; cards jsonb; kind text; cells jsonb; cursor integer; guard integer:=0; begin
 while s->'choice'='null'::jsonb and s->>'phase'<>'over' and jsonb_array_length(s->'queue')>0 loop
  guard:=guard+1; perform ml_p4g0.need(guard<200,'内部流程未收敛'); task:=s->'queue'->0; s:=jsonb_set(s,'{queue}',(s->'queue')-0); a:=coalesce((task->>'actor')::int,(s->>'active')::int); p:=s->'players'->a;
  case task->>'kind'
   when 'water' then if ml_p4g0.classic_owes_water(s,a) then s:=ml_p4g0.select_choice(s,'water-discard',a,at,jsonb_build_object('count',1,'cards',p->'hand'));end if;
   when 'classic-start' then
    for a in 0..(jsonb_array_length(s->'players')-1) loop p:=s->'players'->a;if (p->>'hp')::numeric>0 then p:=p||jsonb_build_object('skillUsed',false,'rewarded','[]'::jsonb);if (p->>'ap')::int<5 and (s->>'version' not in ('web-v0.1.5','web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') or p->>'character'<>'character-031') then p:=p||jsonb_build_object('ap',(p->>'ap')::int+3);s:=ml_p4g0.put_player(s,a,p);s:=ml_p4g0.emit(s,'ap',ml_p4g0.name(s,a)||' 轮开始获得3AP → '||(p->>'ap'));end if;s:=ml_p4g0.put_player(s,a,p);end if;end loop;
    s:=ml_p4g0.classic_refresh(s);s:=ml_p4g0.emit(s,'round','第'||(s->>'round')||'轮开始，毒区：'||(select string_agg(x#>>'{}','、') from ml_p4g0.arr(s#>'{classic,poison}') x)||case when (s#>>'{classic,farmClosed}')::boolean then '；高唐农场已封闭' else '' end);s:=jsonb_set(s,'{queue}',jsonb_build_array(jsonb_build_object('kind','after-env'))||(s->'queue'));
   when 'round-next' then s:=ml_p4g0.finish(s,false,at);if s->>'phase'<>'over' then s:=s||jsonb_build_object('round',(s->>'round')::int+1,'cursor',0);s:=ml_p4g0.start_round(s,at);end if;
   when 'walk' then s:=ml_p4g0.classic_walk(s,coalesce(task->'path','[]'),at);
   when 'after-env' then s:=ml_p4g0.finish(s,false,at); if s->>'phase'<>'over' then cursor:=0; while (s->'players'->(s->'order'->>cursor)::int->>'hp')::numeric<=0 loop cursor:=cursor+1; end loop; s:=s||jsonb_build_object('cursor',cursor,'queue',jsonb_build_array(jsonb_build_object('kind','turn-start','actor',s->'order'->cursor))||(s->'queue')); end if;
   when 'turn-start' then
    if s->>'version' in ('web-v0.1.4','web-v0.1.5','web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then s:=jsonb_set(s,'{classic,shipUsed}',(select coalesce(jsonb_agg(x),'[]') from ml_p4g0.arr(s#>'{classic,shipUsed}') x where x<>to_jsonb(a)));end if;
    s:=s||jsonb_build_object('active',a,'phase','resolving','clock',jsonb_build_object('remaining',60000,'since',at)); p:=p||jsonb_build_object('moved',false,'attacks',0); s:=ml_p4g0.put_player(s,a,p);
    if p->>'character'='character-031' and (p->>'ap')::int<6 then p:=p||jsonb_build_object('ap',6); s:=ml_p4g0.put_player(s,a,p); s:=ml_p4g0.emit(s,'ap',ml_p4g0.name(s,a)||' 行动开始补至6AP'); end if;
    if ml_p4g0.stage4_location_ap(s,a)>(p->>'ap')::int then p:=p||jsonb_build_object('ap',ml_p4g0.stage4_location_ap(s,a)); s:=ml_p4g0.put_player(s,a,p); s:=ml_p4g0.emit(s,'ap',ml_p4g0.name(s,a)||' 尚德荟获得1AP → '||(p->>'ap')); end if;
    s:=ml_p4g0.emit(s,'turn',ml_p4g0.name(s,a)||' 开始行动'); if (s->>'round')::int>1 then s:=ml_p4g0.draw(s,a,ml_p4g0.stage4_location_draw(s,a)); end if;
    s:=jsonb_set(s,'{queue}',jsonb_build_array(jsonb_build_object('kind','action'))||(s->'queue')); if p->>'character'='character-027' then s:=ml_p4g0.select_choice(s,'draw-start',a,at); end if;
   when 'action' then s:=jsonb_set(s,'{phase}','"action"'); s:=ml_p4g0.resume(s,at);
   when 'end-draw' then s:=jsonb_set(s,'{queue}',jsonb_build_array(jsonb_build_object('kind',case when s->>'version' in ('web-v0.1.5','web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then 'cave-end' else 'discard' end))||(s->'queue')); if p->>'character'='character-027' and (p->>'hp')::numeric>0 and ml_p4g0.budget(s,at)>0 then s:=ml_p4g0.select_choice(s,'draw-end',a,at); end if;
   when 'cave-end' then s:=ml_p4g0.cave_ending(s,a);if jsonb_array_length(s->'_hits')>0 then s:=ml_p4g0.damage(s,s->'_hits',true);s:=jsonb_set(s,'{queue}',(s->'_triggers')||jsonb_build_array(jsonb_build_object('kind','cave-after','actor',a))||(s->'queue'));s:=s-'_triggers';else s:=jsonb_set(s,'{queue}',jsonb_build_array(jsonb_build_object('kind','cave-after','actor',a))||(s->'queue'));end if;s:=s-'_hits';
   when 'cave-after' then s:=ml_p4g0.finish(s,false,at);if s->>'phase'<>'over' then s:=jsonb_set(s,'{queue}',jsonb_build_array(jsonb_build_object('kind','discard','actor',a))||(s->'queue'));end if;
   when 'discard' then countn:=jsonb_array_length(p->'hand')-greatest(0,floor((p->>'hp')::numeric)::numeric); s:=jsonb_set(s,'{queue}',jsonb_build_array(jsonb_build_object('kind','next'))||(s->'queue')); if (p->>'hp')::numeric>0 and countn>0 then s:=ml_p4g0.select_choice(s,'discard',a,at,jsonb_build_object('count',countn,'cards',p->'hand')); end if;
   when 'next' then s:=ml_p4g0.next_turn(s,at);
   when 'response' then if not (s#>'{attack,cancelled}' @> jsonb_build_array(a)) and s->'attack'<>'null'::jsonb and (p->>'hp')::numeric>0 then
    select coalesce(jsonb_agg(c),'[]') into cards from ml_p4g0.arr(p->'hand') c where ((ml_p4g0.rule_card(s,c#>>'{}')->>'id'='basic-001' and (s->>'version' not in ('web-v0.1.5','web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') or ml_p4g0.rule_card(s,s#>>'{attack,card}')->>'id'<>'basic-009')) or (ml_p4g0.rule_card(s,c#>>'{}')->>'id'='basic-002' and ml_p4g0.rule_card(s,s#>>'{attack,card}')->>'id'='basic-008')) and (p->>'ap')::int>=(ml_p4g0.rule_card(s,c#>>'{}')->>'cost')::int;
    if jsonb_array_length(cards)>0 then s:=ml_p4g0.select_choice(s,'response',a,at,jsonb_build_object('cards',cards)); end if; end if;
   when 'resolve' then s:=ml_p4g0.resolve_attack(s);
   when 'cleanup' then s:=ml_p4g0.exercise_discard(s,s->'resolving')||jsonb_build_object('resolving','[]'::jsonb,'attack',null); s:=ml_p4g0.finish(s,false,at);
    if s->>'phase'<>'over' then if (s->'players'->(s->>'active')::int->>'hp')::numeric>0 then s:=jsonb_set(s,'{phase}','"action"'); s:=ml_p4g0.resume(s,at); else s:=jsonb_set(s,'{queue}',jsonb_build_array(jsonb_build_object('kind','next'))||(s->'queue')); end if; end if;
   when 'trigger' then
    if (p->>'hp')::numeric<=0 then continue; end if; kind:=task->>'trigger';
    if kind='lemon-reward' then if task ? 'source' and not (s->'players'->(task->>'source')::int->'rewarded' @> jsonb_build_array(a)) then s:=ml_p4g0.select_choice(s,kind,a,at,jsonb_build_object('source',task->'source')); end if;
    elsif not (p->>'skillUsed')::boolean then
     if (kind='lemon-support' and (p->>'ap')::int>=1) or (kind='runner-roll' and (p->>'ap')::int>=2) then s:=ml_p4g0.select_choice(s,kind,a,at); end if;
     if kind='teleport' then cells:=ml_p4g0.teleport_cells(s,a); if jsonb_array_length(cells)>0 then s:=ml_p4g0.select_choice(s,kind,a,at,jsonb_build_object('cells',cells)); end if; end if;
    end if;
   else raise exception '未知内部任务';
  end case;
 end loop; return s;
end $$;

create or replace function ml_p4g0.damage_before_stage3(s jsonb,hits jsonb,environment boolean default false) returns jsonb language plpgsql volatile
set search_path=pg_catalog,ml_private as $$ declare h jsonb; p jsonb; a integer; src integer; blocked numeric; loss numeric; injured jsonb:='[]'; triggers jsonb:='[]'; begin
 s:=jsonb_set(s,'{batch}',to_jsonb((s->>'batch')::int+1));
 for h in select * from ml_p4g0.arr(hits) loop
  a:=(h->>'target')::int; p:=s->'players'->a; if (p->>'hp')::numeric<=0 or (h->>'amount')::numeric<=0 then continue; end if;
  blocked:=case when environment and s->>'version' not in ('web-v0.1.4','web-v0.1.5','web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then 0 else least((p->>'shield')::numeric,(h->>'amount')::numeric) end; loss:=least((p->>'hp')::numeric,(h->>'amount')::numeric-blocked);
  p:=p||jsonb_build_object('shield',(p->>'shield')::numeric-blocked,'hp',(p->>'hp')::numeric-loss); s:=ml_p4g0.put_player(s,a,p); src:=(h->>'source')::int;
  if src is not null and ml_p4g0.enemy(s,src,a) then s:=ml_p4g0.put_player(s,src,(s->'players'->src)||jsonb_build_object('damage',(s->'players'->src->>'damage')::numeric+loss,'kills',(s->'players'->src->>'kills')::int+case when (p->>'hp')::numeric=0 and loss>0 then 1 else 0 end)); end if;
  s:=ml_p4g0.emit(s,'damage',ml_p4g0.name(s,a)||' '||case when environment then '环境' else '普通' end||'伤害'||(h->>'amount')||'，护盾抵挡'||trim_scale(blocked)||'，实际失血'||trim_scale(loss),h||jsonb_build_object('blocked',blocked,'loss',loss,'batch',s->'batch'));
  if loss>0 then injured:=injured||jsonb_build_array(h||jsonb_build_object('loss',loss)); end if;
 end loop;
 for a in 0..(jsonb_array_length(s->'players')-1) loop p:=s->'players'->a; if (p->>'hp')::numeric=0 and p->'eliminated'='null'::jsonb then
  s:=ml_p4g0.exercise_discard(s,p->'hand'); p:=p||jsonb_build_object('eliminated',s->'batch','ap',0,'shield',0,'hand','[]'::jsonb); s:=ml_p4g0.put_player(s,a,p); s:=ml_p4g0.emit(s,'eliminate',ml_p4g0.name(s,a)||' 淘汰（批次'||(s->>'batch')||'）'); end if; end loop;
 for a in select ml_p4g0.n(x)::int from ml_p4g0.arr(s->'order') x loop
  p:=s->'players'->a; select x into h from ml_p4g0.arr(injured) x where (x->>'target')::int=a limit 1;
  if h is null or (p->>'hp')::numeric<=0 then continue; end if; src:=(h->>'source')::int;
  if p->>'character'='character-004' then
   if src is not null and h->>'category'='attack' and ml_p4g0.enemy(s,src,a) and (s->'players'->src->>'hp')::numeric>0 and not (p->'rewarded' @> jsonb_build_array(src)) then triggers:=triggers||jsonb_build_array(jsonb_build_object('kind','trigger','actor',src,'trigger','lemon-reward','source',a)); end if;
   triggers:=triggers||jsonb_build_array(jsonb_build_object('kind','trigger','actor',a,'trigger','lemon-support'));
  elsif p->>'character'='character-031' then triggers:=triggers||jsonb_build_array(jsonb_build_object('kind','trigger','actor',a,'trigger','runner-roll'));
  elsif p->>'character'='character-037' then triggers:=triggers||jsonb_build_array(jsonb_build_object('kind','trigger','actor',a,'trigger','teleport')); end if;
 end loop; return s||jsonb_build_object('_triggers',triggers);
end $$;

create or replace function ml_p4g0.finish_before_stage3(s jsonb,forced boolean,at double precision) returns jsonb language plpgsql volatile
set search_path=pg_catalog,ml_private as $$ declare groups jsonb:='[]'; rows jsonb:='[]'; ids jsonb; p jsonb; rowj jsonb; a integer; alive_count numeric; hp numeric; max_hp numeric; kills integer; dmg numeric; elim bigint; survivors integer:=0; i integer; j integer; cmp bigint; leftj jsonb; rightj jsonb; winners jsonb:='[]'; rankn integer; tied boolean; begin
 if s->>'mode'='ffa' then for a in 0..(jsonb_array_length(s->'players')-1) loop groups:=groups||jsonb_build_array(jsonb_build_array(a)); end loop;
 else groups:=jsonb_build_array((select jsonb_agg(member->'seat') from ml_p4g0.arr(s->'players') member where member->>'team'='A'),(select jsonb_agg(member->'seat') from ml_p4g0.arr(s->'players') member where member->>'team'='B')); end if;
 if s->>'version' in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then select coalesce(jsonb_agg(g),'[]') into groups from ml_p4g0.arr(groups) g where g<>'null'::jsonb and g<>'[]'::jsonb;end if;
 for ids in select * from ml_p4g0.arr(groups) loop
  alive_count:=0; hp:=0; max_hp:=0; kills:=0; dmg:=0; elim:=0;
  for a in select ml_p4g0.n(x)::int from ml_p4g0.arr(ids) x loop p:=s->'players'->a;
   alive_count:=alive_count+case when (p->>'hp')::numeric>0 then 1 else 0 end; hp:=hp+(p->>'hp')::numeric; max_hp:=max_hp+(p->>'maxHp')::numeric; kills:=kills+(p->>'kills')::int; dmg:=dmg+(p->>'damage')::numeric; elim:=greatest(elim,coalesce((p->>'eliminated')::bigint,1000000000000000)); end loop;
  if alive_count>0 then survivors:=survivors+1; end if;
  rows:=rows||jsonb_build_array(jsonb_build_object('label',case when s->>'mode'='ffa' then ml_p4g0.name(s,(ids->>0)::int) else (s->'players'->(ids->>0)::int->>'team')||'队' end,'players',ids,'rank',0,'alive',alive_count,'hp',hp,'maxHp',max_hp,'kills',kills,'damage',dmg,'_elim',elim));
 end loop;
 if not forced and survivors>1 then return s; end if;
 -- Stable insertion sort, using exact integer cross multiplication for HP ratios.
 for i in 1..jsonb_array_length(rows)-1 loop j:=i;
  while j>0 loop leftj:=rows->(j-1); rightj:=rows->j;
   if (leftj->>'alive')::int>0 and (rightj->>'alive')::int>0 then
    cmp:=(rightj->>'alive')::bigint-(leftj->>'alive')::bigint;
    if cmp=0 then cmp:=(rightj->>'hp')::bigint*(leftj->>'maxHp')::bigint-(leftj->>'hp')::bigint*(rightj->>'maxHp')::bigint; end if;
    if cmp=0 then cmp:=(rightj->>'kills')::bigint-(leftj->>'kills')::bigint; end if;
    if cmp=0 then cmp:=(rightj->>'damage')::bigint-(leftj->>'damage')::bigint; end if;
   elsif (leftj->>'alive')::int>0 then cmp:=-1; elsif (rightj->>'alive')::int>0 then cmp:=1; else cmp:=(rightj->>'_elim')::bigint-(leftj->>'_elim')::bigint; end if;
   exit when cmp<=0;
   rows:=jsonb_set(rows,array[(j-1)::text],rightj); rows:=jsonb_set(rows,array[j::text],leftj); j:=j-1;
  end loop;
 end loop;
 for i in 0..jsonb_array_length(rows)-1 loop
  rowj:=rows->i; rankn:=i+1;
  if i>0 then leftj:=rows->(i-1);
   if ((leftj->>'alive')::int=0 and (rowj->>'alive')::int=0 and leftj->'_elim'=rowj->'_elim') or
   ((leftj->>'alive')::int>0 and (rowj->>'alive')::int>0 and leftj->'alive'=rowj->'alive' and (leftj->>'hp')::bigint*(rowj->>'maxHp')::bigint=(rowj->>'hp')::bigint*(leftj->>'maxHp')::bigint and leftj->'kills'=rowj->'kills' and leftj->'damage'=rowj->'damage') then rankn:=(leftj->>'rank')::int; end if;
  end if;
  rows:=jsonb_set(rows,array[i::text],rowj||jsonb_build_object('rank',rankn));
 end loop;
 tied:=survivors=0 or (select count(*) from ml_p4g0.arr(rows) r where (r->>'rank')::int=1)>1;
 if not tied then for rowj in select * from ml_p4g0.arr(rows) loop if (rowj->>'rank')::int=1 then winners:=winners||(rowj->'players'); end if; end loop; end if;
 select jsonb_agg(r-'_elim') into rows from ml_p4g0.arr(rows) r;
 if s->>'version' in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then s:=ml_p4g0.stage4_discard_interrupts(s);end if;
 s:=s||jsonb_build_object('result',jsonb_build_object('reason',case when tied then 'draw' when forced then 'round-limit' else 'natural' end,'winners',winners,'ranking',rows),'phase','over','choice',null,'queue','[]'::jsonb,'movement',null);
 s:=ml_p4g0.pause(s,at); return ml_p4g0.emit(s,'result',case when tied then '对局结束：平局' else '对局结束：'||(rows->0->>'label')||' 获胜' end,s->'result');
end $$;

create or replace function ml_p4g0.choose_before_stage3(s jsonb,cmd jsonb,at double precision,timeout boolean default false) returns jsonb language plpgsql volatile
set search_path=pg_catalog,ml_private as $$ declare c jsonb:=s->'choice'; a integer:=(c->>'actor')::int; p jsonb:=s->'players'->a; kind text:=c->>'kind'; card text:=cmd->>'card'; cell text:=cmd->>'cell'; cards jsonb; actor integer; paid integer; begin
 perform ml_p4g0.need(cmd->'choice'=c->'id','选择窗口已过期'); perform ml_p4g0.need((cmd->>'actor')::int=a,'请交给待选择的座位操作');
 case kind
  when 'draw-start','draw-end' then if coalesce((cmd->>'accept')::boolean,false) then s:=ml_p4g0.draw(s,a,1); end if;
  when 'response' then if card is not null and card<>'' then perform ml_p4g0.need(c->'cards' ? card,'此牌不能响应'); paid:=(ml_p4g0.rule_card(s,card)->>'cost')::int; p:=p||jsonb_build_object('ap',(p->>'ap')::int-paid,'hand',(p->'hand')-card); s:=ml_p4g0.put_player(s,a,p); s:=s||jsonb_build_object('resolving',(s->'resolving')||to_jsonb(card)); s:=jsonb_set(s,'{attack,cancelled}',(s#>'{attack,cancelled}')||to_jsonb(a)); if ml_p4g0.rule_card(s,card)->>'id'='basic-002' then s:=jsonb_set(s,'{attack,elbows}',(s#>'{attack,elbows}')||to_jsonb(a)); end if; s:=ml_p4g0.emit(s,'response',ml_p4g0.name(s,a)||' 使用'||(ml_p4g0.rule_card(s,card)->>'name')||'，支付'||paid||'AP'); else s:=ml_p4g0.emit(s,'response',ml_p4g0.name(s,a)||' 放弃响应'); end if;
  when 'lemon-reward' then if coalesce((cmd->>'accept')::boolean,false) then actor:=(c->>'source')::int; s:=ml_p4g0.put_player(s,actor,(s->'players'->actor)||jsonb_build_object('rewarded',(s->'players'->actor->'rewarded')||to_jsonb(a))); s:=ml_p4g0.draw(s,a,1); end if;
  when 'lemon-support' then if coalesce((cmd->>'accept')::boolean,false) then perform ml_p4g0.need((p->>'ap')::int>=1 and not (p->>'skillUsed')::boolean,'支援不可用'); s:=ml_p4g0.put_player(s,a,p||jsonb_build_object('ap',(p->>'ap')::int-1,'skillUsed',true)); for actor in 0..(jsonb_array_length(s->'players')-1) loop if (s->'players'->actor->>'hp')::numeric>0 and (actor=a or (s->>'mode'='team' and s->'players'->actor->>'team'=p->>'team')) then s:=ml_p4g0.draw(s,actor,1); end if; end loop; s:=ml_p4g0.emit(s,'skill',ml_p4g0.name(s,a)||' 支援，支付1AP'); end if;
  when 'runner-roll' then if coalesce((cmd->>'accept')::boolean,false) then perform ml_p4g0.need((p->>'ap')::int>=2 and not (p->>'skillUsed')::boolean,'恢复判定不可用'); s:=ml_p4g0.put_player(s,a,p||jsonb_build_object('skillUsed',true)); s:=ml_p4g0.p3g_owned_die(s,'跑者恢复',a); paid:=(s->>'_roll')::int; s:=s-'_roll'; if paid>=4 then s:=jsonb_set(s,'{choice}','null'); return ml_p4g0.select_choice(s,'runner-pay',a,at); end if; end if;
  when 'runner-pay' then if coalesce((cmd->>'accept')::boolean,false) then perform ml_p4g0.need((p->>'ap')::int>=2,'恢复费用不足'); s:=ml_p4g0.put_player(s,a,p||jsonb_build_object('ap',(p->>'ap')::int-2)); s:=ml_p4g0.heal(s,a,1); s:=ml_p4g0.emit(s,'skill',ml_p4g0.name(s,a)||' 恢复支付2AP'); end if;
  when 'teleport' then if cell is not null and cell<>'' then perform ml_p4g0.need(c->'cells' ? cell and ml_p4g0.teleport_cells(s,a) ? cell,case when s->>'version' in ('web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then '传送须为全图合法空格' else '传送须为距离≤3的空陆地' end); s:=ml_p4g0.put_player(s,a,p||jsonb_build_object('cell',cell,'skillUsed',true));s:=ml_p4g0.classic_relocated(s,a,p->>'cell',cell); s:=ml_p4g0.emit(s,'teleport',ml_p4g0.name(s,a)||' 传送至'||cell||case when s->'safe' ? cell then '' else '（毒圈外）' end); end if;
  when 'discard','water-discard' then cards:=coalesce(cmd->'cards','[]'); perform ml_p4g0.need(jsonb_array_length(cards)=(c->>'count')::int and (select count(distinct x) from ml_p4g0.arr(cards) x)=jsonb_array_length(cards) and p->'hand' @> cards,'请选择准确数量的不同手牌弃置'); select coalesce(jsonb_agg(x),'[]') into p from ml_p4g0.arr(p->'hand') x where not (cards @> jsonb_build_array(x)); s:=ml_p4g0.put_player(s,a,(s->'players'->a)||jsonb_build_object('hand',p)); s:=ml_p4g0.exercise_discard(s,cards); s:=ml_p4g0.emit(s,case when timeout then 'timeout-discard' else 'discard' end,ml_p4g0.name(s,a)||case when timeout then ' 超时代弃' else ' 自选弃牌' end||jsonb_array_length(cards)||'张',cards);
  else raise exception '未知选择';
 end case;
 if timeout then s:=ml_p4g0.emit(s,'timeout',ml_p4g0.name(s,a)||' 选择超时：'||kind); end if;
 s:=s||jsonb_build_object('choice',null,'phase','resolving'); return ml_p4g0.pump(s,at);
end $$;

create or replace function ml_p4g0.choose_before_stage4(s jsonb,cmd jsonb,at double precision,timeout boolean default false) returns jsonb language plpgsql volatile set search_path=pg_catalog,ml_private as $$ declare c jsonb:=s->'choice';kind text:=c->>'kind';a integer:=(c->>'actor')::int;target integer:=(cmd->>'target')::int;card text:=cmd->>'card';cell text:=cmd->>'cell';pending jsonb;quoted jsonb;result jsonb;cards jsonb;cells jsonb;amount numeric;snapshot jsonb;tasks jsonb:='[]';old text;begin if ml_p4g0.p3h_enabled(s) and kind='h-birth' then return ml_p4g0.p3h_birth_choose(s,cmd,at,timeout);end if; if ml_p4g0.p3g_enabled(s) then perform ml_p4g0.need(cmd->'choice'=c->'id','选择窗口已过期');perform ml_p4g0.need((cmd->>'actor')::int=a,'请交给待选择的座位操作');end if;s:=ml_p4g0.p3dw_choose(s,cmd,at,timeout);if s->>'_hHandled'<>'true' then s:=s-'_hHandled';s:=ml_p4g0.p3h_gear_choose(s,cmd,at,timeout);end if;if s->>'_hHandled'<>'true' then s:=s-'_hHandled';s:=ml_p4g0.p3h_small_choose(s,cmd,at,timeout);end if;if s->>'_hHandled'<>'true' then s:=s-'_hHandled';s:=ml_p4g0.p3h_leap_choose(s,cmd,at,timeout);end if;if s->>'_hHandled'<>'true' then s:=s-'_hHandled';s:=ml_p4g0.p3h_ren_choose(s,cmd,at,timeout);end if;if s->>'_hHandled'<>'true' then s:=ml_p4g0.p3h_cooperate_choose(s,cmd,timeout);end if;if s->>'_hHandled'<>'true' then s:=ml_p4g0.p3h_circle_choose(s,cmd,at,timeout);end if;if s->>'_hHandled'<>'true' then s:=ml_p4g0.p3h_choose(s,cmd,at,timeout);end if;if s->>'_hHandled'='true' then s:=s-'_hHandled';if timeout then s:=ml_p4g0.emit(s,'timeout',ml_p4g0.name(s,a)||' 选择超时：'||ml_p4g0.p3h_choice_label(c->>'kind'));end if;s:=s||jsonb_build_object('choice',null,'phase','resolving');s:=ml_p4g0.pump(s,at);if s->'choice'='null'::jsonb and s->'queue'='[]'::jsonb and s->>'phase'='resolving' and s->'movement'='null'::jsonb and ml_p4g0.stage3_alive(s,(s->>'active')::int) then s:=ml_p4g0.resume(jsonb_set(s,'{phase}','"action"'),at);end if;return s;end if;s:=s-'_hHandled';s:=ml_p4g0.p3g_haki_choose(s,cmd,at,timeout);if s->>'_gHakiHandled'='true' then s:=s-'_gHakiHandled';if timeout then s:=ml_p4g0.emit(s,'timeout',ml_p4g0.name(s,a)||' 选择超时：'||(c->>'kind'));end if;s:=s||jsonb_build_object('choice',null,'phase','resolving');s:=ml_p4g0.pump(s,at);if s->'choice'='null'::jsonb and s->'queue'='[]'::jsonb and s->>'phase'='resolving' and s->'movement'='null'::jsonb and ml_p4g0.stage3_alive(s,(s->>'active')::int) then s:=ml_p4g0.resume(jsonb_set(s,'{phase}','"action"'),at);end if;return s;end if;s:=s-'_gHakiHandled';s:=ml_p4g0.p3g_food_choose(s,cmd,at,timeout);if s->>'_gFoodHandled'='true' then s:=s-'_gFoodHandled';if timeout then s:=ml_p4g0.emit(s,'timeout',ml_p4g0.name(s,a)||' 选择超时：'||(c->>'kind'));end if;s:=s||jsonb_build_object('choice',null,'phase','resolving');s:=ml_p4g0.pump(s,at);if s->'choice'='null'::jsonb and s->'queue'='[]'::jsonb and s->>'phase'='resolving' and s->'movement'='null'::jsonb and ml_p4g0.stage3_alive(s,(s->>'active')::int) then s:=ml_p4g0.resume(jsonb_set(s,'{phase}','"action"'),at);end if;return s;end if;s:=s-'_gFoodHandled';s:=ml_p4g0.p3g_observer_choose(s,cmd,at,timeout);if s->>'_gObserverHandled'='true' then s:=s-'_gObserverHandled';if timeout then s:=ml_p4g0.emit(s,'timeout',ml_p4g0.name(s,a)||' 选择超时：'||(c->>'kind'));end if;s:=s||jsonb_build_object('choice',null,'phase','resolving');s:=ml_p4g0.pump(s,at);if s->'choice'='null'::jsonb and s->'queue'='[]'::jsonb and s->>'phase'='resolving' and s->'movement'='null'::jsonb and ml_p4g0.stage3_alive(s,(s->>'active')::int) then s:=ml_p4g0.resume(jsonb_set(s,'{phase}','"action"'),at);end if;return s;end if;s:=s-'_gObserverHandled';s:=ml_p4g0.p3g_card_choose(s,cmd,at,timeout);if s->>'_gCardHandled'='true' then s:=s-'_gCardHandled';if timeout then s:=ml_p4g0.emit(s,'timeout',ml_p4g0.name(s,a)||' 选择超时：'||(c->>'kind'));end if;s:=s||jsonb_build_object('choice',null,'phase','resolving');s:=ml_p4g0.pump(s,at);if s->'choice'='null'::jsonb and s->'queue'='[]'::jsonb and s->>'phase'='resolving' and s->'movement'='null'::jsonb and ml_p4g0.stage3_alive(s,(s->>'active')::int) then s:=ml_p4g0.resume(jsonb_set(s,'{phase}','"action"'),at);end if;return s;end if;s:=s-'_gCardHandled';
 if s->>'version' not in ('web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then return ml_p4g0.choose_before_stage3(s,cmd,at,timeout);end if;perform ml_p4g0.need(cmd->'choice'=c->'id','选择窗口已过期');perform ml_p4g0.need((cmd->>'actor')::int=a,'请交给待选择的座位操作');
 case kind
 when 'f-tenacity','f-discard','f-target','f-self-harm','f-bccb','f-sting' then s:=ml_p4g0.p3f_choose(s,cmd,at,timeout);if s#>'{choice,id}'<>c->'id' then return s;end if;
 when 'move-consent','egg-move','force-step' then s:=ml_p4g0.p3e_choose(s,cmd,at,timeout);
 when 'encourage','encourage-discard' then s:=ml_p4g0.p3d_choose(s,cmd,at,timeout);
 when 'primitive-food' then if cmd->>'accept'='true' and not timeout and ml_p4g0.stage4_on_board(s,a) then s:=ml_p4g0.p3g_owned_die(s,'你要不要吃',a);amount:=(s->>'_roll')::int;s:=s-'_roll';if amount>=5 then s:=ml_p4g0.heal(s,a,1,false);end if;end if;
 when 'easy' then
 amount:=1;if cmd->>'accept'='true' and not timeout and at<(c->>'deadline')::double precision then s:=ml_p4g0.p3g_owned_die(s,'easy 太简单了',a);amount:=(s->>'_roll')::int;s:=s-'_roll';end if;s:=ml_p4g0.stage3_counter_card(s,a,coalesce(cmd->>'accept'='true',false) and not timeout,at,amount::int);result:=s->'_counterResult';s:=s-'_counterResult';s:=ml_p4g0.emit(s,'skill',case when result->>'attempted'='true' then 'S'||(a+1)||' 反制支付1AP，'||case when result->>'cancelled'='true' then '整牌失效' else '判定失败' end else 'S'||(a+1)||' 结束反制' end);if result->>'done'<>'true' then return s;end if;
 when 'response' then if card is not null and card<>'' then perform ml_p4g0.need(c->'cards' ? card,'响应牌不可用');pending:=s#>'{cardStack,stack,-1}';perform ml_p4g0.need(ml_p4g0.stage3_responses(s,a,pending) ? card,'响应牌已失效');quoted:=case when ml_p4g0.exercise_response(s,pending->>'definition',card) then jsonb_build_object('cost',0,'effect',jsonb_build_object('origin','card','actor',a,'faction',s#>array['players',a::text,'faction'],'roleModifiers','[]'::jsonb)) else ml_p4g0.stage3_card_cost(s,a,card) end;quoted:=ml_p4g0.p3g_prime_quote(s,a,quoted);s:=ml_p4g0.p3d_pay(s,a,(quoted->>'cost')::int);s:=jsonb_set(s,array['players',a::text,'hand'],(s#>array['players',a::text,'hand'])-card);s:=jsonb_set(s,'{resolving}',(s->'resolving')||jsonb_build_array(card));s:=ml_p4g0.stage3_begin_card(s,a,card,split_part(card,'#',1),'[]',quoted->'effect',at,(pending->>'serial')::int);pending:=s#>'{cardStack,stack,-1}';s:=ml_p4g0.stage3_prepend(s,jsonb_build_array(ml_p4g0.stage3_task('counter',jsonb_build_object('serial',pending->'serial')),ml_p4g0.stage3_task('continue',jsonb_build_object('serial',pending->'serial'))));s:=ml_p4g0.emit(s,'response','S'||(a+1)||' 使用'||(ml_p4g0.rule_card(s,card)->>'name')||'，支付'||(quoted->>'cost')||'AP');end if;
 when 'xiao-overflow' then
 if timeout then select coalesce(jsonb_agg(x order by x),'[]') into cards from (select x from ml_p4g0.arr(s#>array['players',a::text,'hand']) x order by x limit (c->>'count')::int) q;else cards:=coalesce(cmd->'cards','[]');end if;s:=ml_p4g0.stage3_transfer_overflow(s,a,(c->>'source')::int,cards);s:=ml_p4g0.emit(s,'transfer','S'||(a+1)||' 超限'||jsonb_array_length(cards)||'张交给S'||((c->>'source')::int+1));
 when 'qb-pursuit' then if cmd->>'accept'='true' and ml_p4g0.stage3_alive(s,(c->>'source')::int) then s:=ml_p4g0.p3g_owned_die(s,'QB 纯菜',a);target:=case when (s->>'_roll')::int>=3 then (c->>'source')::int else a end;s:=s-'_roll';s:=ml_p4g0.stage3_damage(s,jsonb_build_array(jsonb_build_object('target',target,'amount',1,'source',a,'category','response')),false,true);s:=ml_p4g0.stage3_prepend(s,s->'_triggers');s:=s-'_triggers';end if;
 when 'east-start' then if cmd ? 'action' then perform ml_p4g0.need(ml_p4g0.stage3_east_targets(s,a,cmd->>'action') @> jsonb_build_array(target),'领袖风范目标不合法');if cmd->>'action'='draw' then s:=ml_p4g0.draw(s,a,1);s:=ml_p4g0.draw(s,target,1);else cards:=s#>array['players',target::text,'hand'];s:=ml_p4g0.int(s,jsonb_array_length(cards));amount:=(s->>'_int')::int;s:=s-'_int';s:=jsonb_set(s,array['players',a::text,'hand'],(s#>array['players',a::text,'hand'])||jsonb_build_array(cards->amount));s:=jsonb_set(s,array['players',target::text,'hand'],cards-amount);s:=ml_p4g0.emit(s,'transfer','S'||(a+1)||' 从S'||(target+1)||' 随机拿1张');end if;end if;
 when 'xie-ledger' then if target is not null then perform ml_p4g0.need(c->'targets' @> jsonb_build_array(target) and ml_p4g0.stage3_alive(s,target),'阎王薄目标不合法');s:=ml_p4g0.damage(s,jsonb_build_array(jsonb_build_object('target',target,'amount',1,'source',a,'category','response')));s:=ml_p4g0.stage3_prepend(s,s->'_triggers');s:=s-'_triggers';end if;
 when 'elbow-push' then target:=(c->>'source')::int;cells:=ml_p4g0.stage3_elbow_cells(ml_p4g0.stage3_board(s),a,target);if timeout then cell:=cells->>0;end if;if cell is null then perform ml_p4g0.need(jsonb_array_length(cells)=0,'请选择一个撞飞方向');else perform ml_p4g0.need(cells ? cell,'撞飞落点已失效');if ml_p4g0.p3e_enabled(s) then s:=ml_p4g0.stage3_prepend(s,jsonb_build_array(ml_p4g0.stage3_task('e-elbow',jsonb_build_object('actor',a,'target',target,'data',jsonb_build_object('cell',cell,'root',ml_p4g0.p3e_root(s))))));else s:=ml_p4g0.stage3_relocate(s,target,cell,false);tasks:=s->'_relocationTasks';s:=s-'_relocationTasks';s:=ml_p4g0.stage3_relocate(s,a,c#>>'{data,origin}',true);tasks:=tasks||(s->'_relocationTasks');s:=ml_p4g0.stage3_prepend(s-'_relocationTasks',tasks);end if;end if;
 when 'west-carry' then s:=ml_p4g0.p4d_carry_choose(s,cmd);
 when 'equipment-loss' then old:=split_part(c#>>'{data,card}','#',1);if old='basic-054' and cmd->>'accept'='true' then s:=ml_p4g0.heal(s,a,2);elsif old='basic-063' and cell is not null then perform ml_p4g0.need(c->'cells' ? cell,'山洞落点不合法');s:=ml_p4g0.stage3_relocate(s,a,cell,true);s:=ml_p4g0.stage3_prepend(s,s->'_relocationTasks');s:=s-'_relocationTasks';end if;
 when 'revival-confirm' then if cmd->>'accept'='true' then s:=ml_p4g0.stage3_play(s,jsonb_build_object('type','play','id',cmd->'id','revision',cmd->'revision','actor',a,'card',c#>'{data,card}','targets',jsonb_build_array(c->'source')),at);end if;
 when 'teleport' then if cell is not null then perform ml_p4g0.need(c->'cells' ? cell and ml_p4g0.teleport_cells(s,a) ? cell,case when s->>'version' in ('web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then '传送须为全图合法空格' else '传送须为距离≤3的空陆地' end);s:=ml_p4g0.stage3_relocate(s,a,cell,true);s:=ml_p4g0.stage3_prepend(s,s->'_relocationTasks');s:=s-'_relocationTasks';s:=jsonb_set(s,array['players',a::text,'skillUsed'],'true');s:=ml_p4g0.emit(s,'teleport',ml_p4g0.name(s,a)||' 传送至'||cell||case when s->'safe' ? cell then '' else '（毒圈外）' end);end if;
 when 'lemon-support' then if cmd->>'accept'='true' then perform ml_p4g0.need((s#>>array['players',a::text,'ap'])::int>=1 and s#>>array['players',a::text,'skillUsed']='false','支援不可用');s:=jsonb_set(s,array['players',a::text,'ap'],to_jsonb((s#>>array['players',a::text,'ap'])::int-1));s:=jsonb_set(s,array['players',a::text,'skillUsed'],'true');for target in 0..(jsonb_array_length(s->'players')-1) loop if ml_p4g0.stage3_alive(s,target) and (target=a or (s->>'mode'='team' and s#>array['players',target::text,'team']=s#>array['players',a::text,'team'])) and ml_p4g0.character_effect_allowed(jsonb_build_object('origin','role-active','actor',a,'roleModifiers','[]'::jsonb),target,s#>>array['players',target::text,'character']) then s:=ml_p4g0.draw(s,target,1);end if;end loop;s:=ml_p4g0.emit(s,'skill',ml_p4g0.name(s,a)||' 支援，支付1AP');end if;
 else s:=ml_p4g0.choose_before_stage3(s,cmd,at,timeout);if s->'choice'='null'::jsonb and jsonb_array_length(s->'queue')=0 and s->>'phase'='resolving' and s->'movement'='null'::jsonb and ml_p4g0.stage3_alive(s,(s->>'active')::int) then s:=jsonb_set(s,'{phase}','"action"');s:=ml_p4g0.resume(s,at);end if;return s;
 end case;
 if timeout then s:=ml_p4g0.emit(s,'timeout',ml_p4g0.name(s,a)||' 选择超时：'||kind);end if;s:=s||jsonb_build_object('choice',null,'phase','resolving');s:=ml_p4g0.pump(s,at);if s->'choice'='null'::jsonb and jsonb_array_length(s->'queue')=0 and s->>'phase'='resolving' and s->'movement'='null'::jsonb and ml_p4g0.stage3_alive(s,(s->>'active')::int) then s:=jsonb_set(s,'{phase}','"action"');s:=ml_p4g0.resume(s,at);end if;return s;
end $$;

create or replace function ml_p4g0.stage3_damage_before_stage4(s jsonb,hits jsonb,environment boolean default false,skip_pursuit boolean default false) returns jsonb language plpgsql volatile
set search_path=pg_catalog,ml_private as $$ declare h jsonb; p jsonb; a integer; src integer; blocked numeric; loss numeric; injured jsonb:='[]'; triggers jsonb:='[]'; begin
 s:=jsonb_set(s,'{batch}',to_jsonb((s->>'batch')::int+1));
 for h in select * from ml_p4g0.arr(hits) loop
  a:=(h->>'target')::int; p:=s->'players'->a; if (p->>'hp')::numeric<=0 or (h->>'amount')::numeric<=0 then continue; end if;
  if s->>'version' in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then s:=ml_p4g0.stage4_prepare_hit(s,h,environment);h:=s->'_hit';s:=s-'_hit';if h='null'::jsonb then continue;end if;end if;
 if s->>'version' in ('web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') and ((not environment and p->>'character'='character-037') or ml_p4g0.stage3_equipped(s,a,'basic-059')) then h:=h||jsonb_build_object('amount',least(1,(h->>'amount')::numeric));end if;
 blocked:=case when h->>'trueDamage'='true' then 0 when environment and s->>'version' not in ('web-v0.1.4','web-v0.1.5','web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then 0 else least((p->>'shield')::numeric,(h->>'amount')::numeric) end; loss:=least((p->>'hp')::numeric,(h->>'amount')::numeric-blocked);
  p:=p||jsonb_build_object('shield',(p->>'shield')::numeric-blocked,'hp',(p->>'hp')::numeric-loss); s:=ml_p4g0.put_player(s,a,p); src:=(h->>'source')::int;
  if src is not null and ml_p4g0.enemy(s,src,a) then s:=ml_p4g0.put_player(s,src,(s->'players'->src)||jsonb_build_object('damage',(s->'players'->src->>'damage')::numeric+loss,'kills',(s->'players'->src->>'kills')::int+case when (p->>'hp')::numeric=0 and loss>0 then 1 else 0 end)); end if;
  s:=ml_p4g0.emit(s,'damage',ml_p4g0.name(s,a)||' '||case when environment then '环境' else '普通' end||'伤害'||(h->>'amount')||'，护盾抵挡'||trim_scale(blocked)||'，实际失血'||trim_scale(loss),h||jsonb_build_object('blocked',blocked,'loss',loss,'batch',s->'batch'));
  if loss>0 then injured:=injured||jsonb_build_array(h||jsonb_build_object('loss',loss)); end if;
 end loop;
 for a in 0..(jsonb_array_length(s->'players')-1) loop p:=s->'players'->a; if (p->>'hp')::numeric=0 and p->'eliminated'='null'::jsonb then
  s:=ml_p4g0.exercise_discard(s,p->'hand'); p:=p||jsonb_build_object('eliminated',s->'batch','ap',0,'shield',0,'hand','[]'::jsonb); s:=ml_p4g0.put_player(s,a,p); if s->>'version' in ('web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then s:=ml_p4g0.stage3_death(s,a);end if;s:=ml_p4g0.emit(s,'eliminate',ml_p4g0.name(s,a)||' 淘汰（批次'||(s->>'batch')||'）'); end if; end loop;
 if s->>'version' in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then s:=ml_p4g0.stage4_after_damage(s,injured,environment);triggers:=s->'_gearTriggers';s:=s-'_gearTriggers';end if;
 for a in select ml_p4g0.n(x)::int from ml_p4g0.arr(s->'order') x loop
  p:=s->'players'->a; select x into h from ml_p4g0.arr(injured) x where (x->>'target')::int=a limit 1;
  if h is null or (p->>'hp')::numeric<=0 then continue; end if; src:=(h->>'source')::int;
  if p->>'character'='character-004' then
   if src is not null and h->>'category'='attack' and ml_p4g0.enemy(s,src,a) and (s->'players'->src->>'hp')::numeric>0 and not (p->'rewarded' @> jsonb_build_array(src)) and (s->>'version' not in ('web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') or ml_p4g0.character_effect_allowed(jsonb_build_object('origin','role-locked','actor',a,'roleModifiers','[]'::jsonb),src,s#>>array['players',src::text,'character'])) then triggers:=triggers||jsonb_build_array(jsonb_build_object('kind','trigger','actor',src,'trigger','lemon-reward','source',a)); end if;
   triggers:=triggers||jsonb_build_array(jsonb_build_object('kind','trigger','actor',a,'trigger','lemon-support'));
  elsif p->>'character'='character-031' then triggers:=triggers||jsonb_build_array(jsonb_build_object('kind','trigger','actor',a,'trigger','runner-roll'));
  elsif p->>'character'='character-037' then triggers:=triggers||jsonb_build_array(jsonb_build_object('kind','trigger','actor',a,'trigger','teleport')); end if;
 end loop;
 if s->>'version' in ('web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') and not skip_pursuit then
 for h in select * from ml_p4g0.arr(injured) loop src:=(h->>'source')::int;a:=(h->>'target')::int;
 if src is null or src=a or (s#>>array['players',src::text,'hp'])::numeric<=0 or (s#>>array['players',a::text,'hp'])::numeric<=0 or s#>>array['players',src::text,'character']<>'character-005' or not ml_p4g0.character_effect_allowed(jsonb_build_object('origin','role-active','actor',src,'roleModifiers','[]'::jsonb),a,s#>>array['players',a::text,'character']) then continue;end if;
 if jsonb_array_length(s#>'{cardStack,stack}')>0 then
 if coalesce(s#>'{cardStack,stack,0,pursuits}','[]') @> jsonb_build_array(a) then continue;end if;
 s:=jsonb_set(s,'{cardStack,stack,0,pursuits}',coalesce(s#>'{cardStack,stack,0,pursuits}','[]')||jsonb_build_array(a));end if;
 triggers:=triggers||jsonb_build_array(jsonb_build_object('kind','stage3','action','qb','actor',src,'target',a));end loop;end if;
 return s||jsonb_build_object('_triggers',triggers||ml_p4g0.p3d_injury(s,injured));
end $$;

create or replace function ml_p4g0.p3f_complete_damage(s jsonb,injured jsonb,environment boolean,skip_pursuit boolean) returns jsonb language plpgsql volatile set search_path=pg_catalog,ml_private as $$ declare h jsonb;p jsonb;a integer;src integer;triggers jsonb:='[]';homes jsonb;begin
 for a in 0..(jsonb_array_length(s->'players')-1) loop
  if s->'players'->a ? 'godState' then s:=ml_p4g0.g0_before_death(s,a);end if;
 end loop;
 s:=ml_p4g0.p4c_finalize_kills(s);
 for a in 0..(jsonb_array_length(s->'players')-1) loop p:=s->'players'->a; if (p->>'hp')::numeric=0 and p->'eliminated'='null'::jsonb then
  s:=ml_p4g0.exercise_discard(s,p->'hand'); p:=p||jsonb_build_object('eliminated',s->'batch','ap',0,'shield',0,'hand','[]'::jsonb); s:=ml_p4g0.put_player(s,a,p); if exists(select 1 from ml_p4g0.arr(s->'players') member where member->'eliminated'<>'null'::jsonb) then s:=jsonb_set(s,'{stage3,f,firstDeath}','true');s:=jsonb_set(s,'{stage3,f,wounds}','[0,0,0,0]');s:=jsonb_set(s,'{stage3,f,unlimitedCeil}','[null,null,null,null]');end if;
 if s->>'version' in ('web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then s:=ml_p4g0.stage3_death(s,a);end if;s:=ml_p4g0.emit(s,'eliminate',ml_p4g0.name(s,a)||' 淘汰（批次'||(s->>'batch')||'）'); end if; end loop;
 s:=ml_p4g0.p4a_deaths(s);s:=ml_p4g0.p3h_cooperate_cleanup(s,true);s:=ml_p4g0.p3h_observe_hp(s);if s->>'version' in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then s:=ml_p4g0.stage4_after_damage(s,injured,environment);triggers:=s->'_gearTriggers';s:=s-'_gearTriggers';end if;
 select coalesce(jsonb_agg(ml_p4g0.stage3_task('f-home',jsonb_build_object('actor',(v->>'target')::int,'data',jsonb_build_object('root','home'||(s->>'batch')))) order by ord),'[]') into homes from jsonb_array_elements(injured) with ordinality q(v,ord) where s#>>array['players',v->>'target','character']='character-018' and ml_p4g0.stage4_on_board(s,(v->>'target')::int);triggers:=homes||triggers;
 for a in select ml_p4g0.n(x)::int from ml_p4g0.arr(s->'order') x loop
  p:=s->'players'->a; select x into h from ml_p4g0.arr(injured) x where (x->>'target')::int=a limit 1;
  if h is null or (p->>'hp')::numeric<=0 then continue; end if; src:=(h->>'source')::int;
  if p->>'character'='character-004' then
   if src is not null and h->>'category'='attack' and ml_p4g0.enemy(s,src,a) and (s->'players'->src->>'hp')::numeric>0 and not (p->'rewarded' @> jsonb_build_array(src)) and (s->>'version' not in ('web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') or ml_p4g0.character_effect_allowed(jsonb_build_object('origin','role-locked','actor',a,'roleModifiers','[]'::jsonb),src,s#>>array['players',src::text,'character'])) then triggers:=triggers||jsonb_build_array(jsonb_build_object('kind','trigger','actor',src,'trigger','lemon-reward','source',a)); end if;
   triggers:=triggers||jsonb_build_array(jsonb_build_object('kind','trigger','actor',a,'trigger','lemon-support'));
  elsif p->>'character'='character-031' then triggers:=triggers||jsonb_build_array(jsonb_build_object('kind','trigger','actor',a,'trigger','runner-roll'));
  elsif p->>'character'='character-037' then triggers:=triggers||jsonb_build_array(jsonb_build_object('kind','trigger','actor',a,'trigger','teleport')); end if;
 end loop;
 if s->>'version' in ('web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') and not skip_pursuit then
 for h in select * from ml_p4g0.arr(injured) loop src:=(h->>'source')::int;a:=(h->>'target')::int;
 if src is null or src=a or (s#>>array['players',src::text,'hp'])::numeric<=0 or (s#>>array['players',a::text,'hp'])::numeric<=0 or s#>>array['players',src::text,'character']<>'character-005' or not ml_p4g0.character_effect_allowed(jsonb_build_object('origin','role-active','actor',src,'roleModifiers','[]'::jsonb),a,s#>>array['players',a::text,'character']) then continue;end if;
 if jsonb_array_length(s#>'{cardStack,stack}')>0 then
 if coalesce(s#>'{cardStack,stack,0,pursuits}','[]') @> jsonb_build_array(a) then continue;end if;
 s:=jsonb_set(s,'{cardStack,stack,0,pursuits}',coalesce(s#>'{cardStack,stack,0,pursuits}','[]')||jsonb_build_array(a));end if;
 triggers:=triggers||jsonb_build_array(jsonb_build_object('kind','stage3','action','qb','actor',src,'target',a));end loop;end if;
 return s||jsonb_build_object('_triggers',triggers||ml_p4g0.p3d_injury(s,injured)||ml_p4g0.p3h_ren_injuries(s,injured)||ml_p4g0.p3dw_injuries(s,injured));
end $$;

create or replace function ml_p4g0.p3g_equipment_valid(s jsonb) returns boolean language plpgsql stable set search_path=pg_catalog,ml_private as $$declare pieces jsonb;outside jsonb;physical text;pair jsonb;part text;a integer;gear text;slot text;slots jsonb;names jsonb;n integer;begin
 if not ml_p4g0.p3g_enabled(s) then return true;end if;if jsonb_typeof(s#>'{stage3,g,pairs}') is distinct from 'object' then return false;end if;
 pieces:='[]';outside:=(s->'deck')||(s->'discard');for a in 0..(jsonb_array_length(s->'players')-1) loop outside:=outside||(s#>array['players',a::text,'hand']);slots:='{}';names:='[]';for gear in select v#>>'{}' from ml_p4g0.arr(s#>array['stage3','equipment',a::text]) v loop
  slot:=ml_p4g0.rule_card(s,gear)->>'slot';if slot is null then return false;end if;n:=coalesce((slots->>slot)::int,0)+1;slots:=jsonb_set(slots,array[slot],to_jsonb(n));if n>(case when s#>>array['players',a::text,'character']='character-021' or slot='hand' then 2 else 1 end) or s#>>array['players',a::text,'character']<>'character-021' and names ? split_part(gear,'#',1) then return false;end if;names:=names||jsonb_build_array(split_part(gear,'#',1));if gear ~ '#[0-9]{2}~g[12]$' then pieces:=pieces||jsonb_build_array(gear);end if;
 end loop;end loop;
 for part in select v#>>'{}' from ml_p4g0.arr(s->'resolving') v where v#>>'{}' ~ '#[0-9]{2}~g[12]$' loop pieces:=pieces||jsonb_build_array(part);end loop;
 if (select count(distinct v) from ml_p4g0.arr(pieces) v)<>jsonb_array_length(pieces) or exists(select 1 from ml_p4g0.arr(outside) v where v#>>'{}' ~ '#[0-9]{2}~g[12]$') then return false;end if;
 for part in select v#>>'{}' from ml_p4g0.arr(pieces) v loop if ml_p4g0.p3g_piece_physical(s,part) is null then return false;end if;end loop;
 for physical,pair in select key,value from jsonb_each(s#>'{stage3,g,pairs}') loop
  if jsonb_typeof(pair->'open') is distinct from 'boolean' or pair->'parts' is distinct from jsonb_build_array(physical||'~g1',physical||'~g2') or jsonb_typeof(pair->'removed') is distinct from 'array' then return false;end if;
  if (select count(distinct v) from ml_p4g0.arr(pair->'removed') v)<>jsonb_array_length(pair->'removed') or not((pair->'parts') @> (pair->'removed')) then return false;end if;
  if (pair->>'open'='true') is distinct from ((s->'resolving') ? physical) then return false;end if;
  for part in select v#>>'{}' from ml_p4g0.arr(pair->'parts') v loop if pair->'removed' ? part then if pieces ? part then return false;end if;elsif pair->>'open'='false' and not(pieces ? part) then return false;end if;end loop;
 end loop;return true;
end $$;

create or replace function ml_p4g0.p3h_gear_refresh(s jsonb) returns jsonb language plpgsql stable set search_path=pg_catalog,ml_private as $$declare a integer;card text;u text;begin if not ml_p4g0.p3h_enabled(s) or not exists(select 1 from ml_p4g0.arr(s->'players') q where q->>'character'='character-050') then return s;end if;
 for card in select jsonb_object_keys(coalesce(s#>'{stage3,h,sharedWatches}','{}')) loop
  for u in select jsonb_object_keys(s#>array['stage3','h','sharedWatches',card]) loop if not(ml_p4g0.p3h_gear_cards(s,u::int) ? card) or ml_p4g0.p3h_gear_owner(s,card)=u::int then s:=s#-array['stage3','h','sharedWatches',card,u];end if;end loop;
  if s#>array['stage3','h','sharedWatches',card]='{}' then s:=s#-array['stage3','h','sharedWatches',card];end if;
 end loop;
 for a in 0..(jsonb_array_length(s->'players')-1) loop s:=ml_p4g0.stage4_gear_movement(s,a);s:=ml_p4g0.p3g_terrain_refresh(s,a);end loop;return s;end $$;

create or replace function ml_p4g0.p3h_gear_public(s jsonb) returns jsonb language plpgsql stable set search_path=pg_catalog,ml_private as $$declare result jsonb:='[]';cards jsonb;card text;a integer;owner integer;d text;v jsonb;begin if not ml_p4g0.p3h_enabled(s) or not exists(select 1 from ml_p4g0.arr(s->'players') q where q->>'character'='character-050') then return '{}';end if;
 for a in 0..(jsonb_array_length(s->'players')-1) loop cards:='[]';for card in select c#>>'{}' from ml_p4g0.arr(ml_p4g0.p3h_gear_cards(s,a)) c loop owner:=ml_p4g0.p3h_gear_owner(s,card);if owner=a then continue;end if;d:=ml_p4g0.stage4_equipment_definition(s,card);v:=jsonb_build_object('card',card,'owner',owner,'definition',d);if s#>array['stage4','durability',card] is not null then v:=v||jsonb_build_object('durability',s#>array['stage4','durability',card]);end if;if d='basic-054' then v:=v||jsonb_build_object('breadRemaining',greatest(0,coalesce((s#>>array['stage3','g','gearBreadReadyAt',card])::int,0)-ml_p4g0.p3h_gear_starts(s,a,card)));end if;cards:=cards||jsonb_build_array(v);end loop;result:=result||jsonb_build_array(cards);end loop;return jsonb_build_object('sharedEquipment',result);
end $$;

create or replace function ml_p4g0.p3h_birth_choose(s jsonb,cmd jsonb,at double precision,timeout boolean) returns jsonb language plpgsql volatile set search_path=pg_catalog,ml_private as $$declare c jsonb:=s->'choice';a integer:=(c->>'actor')::int;cells jsonb:=ml_p4g0.p3h_birth_cells(s,a);cell text:=case when timeout then cells->>0 else cmd->>'cell' end;i integer;begin
 perform ml_p4g0.need(cmd->'choice'=c->'id','选择窗口已过期');perform ml_p4g0.need((cmd->>'actor')::int=a,'请交给待选择的座位操作');perform ml_p4g0.need(ml_p4g0.p3h_pending_birth(s,a) and cell is not null and c->'cells' ? cell and cells ? cell,'请选择合法的自定义出生格');
 s:=jsonb_set(s,array['players',a::text,'cell'],to_jsonb(cell));s:=jsonb_set(s,array['stage4','offMap',a::text],'false');s:=jsonb_set(s,array['stage3','h','birth',a::text],to_jsonb(cell));s:=ml_p4g0.emit(s,'teleport','S'||(a+1)||' 世界是多元的：出生于'||cell);
 if timeout then s:=ml_p4g0.emit(s,'timeout',ml_p4g0.name(s,a)||' 选择超时：'||ml_p4g0.p3h_choice_label(c->>'kind'));end if;s:=s||jsonb_build_object('choice',null,'phase','resolving');for i in 0..(jsonb_array_length(s->'players')-1) loop s:=ml_p4g0.draw(s,i,4);end loop;return ml_p4g0.start_round(s,at);end $$;

create or replace function ml_p4g0.p4a_deaths(s jsonb) returns jsonb language plpgsql immutable set search_path=pg_catalog,ml_private as $$declare a integer;begin for a in 0..(jsonb_array_length(s->'players')-1) loop if (s#>>array['players',a::text,'hp'])::numeric=0 and s#>>array['p4','applied',a::text]='true' then if s#>>array['players',a::text,'character']<>'character-019' then s:=jsonb_set(s,array['players',a::text,'maxHp'],to_jsonb(greatest(0,(s#>>array['players',a::text,'maxHp'])::numeric-1)));end if;s:=jsonb_set(s,array['p4','applied',a::text],'false');end if;end loop;return s;end$$;

create or replace function ml_p4g0.p4b_weakened(s jsonb,h jsonb) returns boolean language plpgsql stable set search_path=pg_catalog,ml_private as $$declare src integer:=(h->>'source')::int;a integer;begin if src is null then return false;end if;for a in 0..(jsonb_array_length(s->'players')-1) loop if a<>src and ml_p4g0.p4b_active(s,a,'military') and ml_p4g0.enemy(s,a,src) and ml_p4g0.character_effect_allowed(jsonb_build_object('origin','course-active','actor',a,'roleModifiers','[]'::jsonb),src,s#>>array['players',src::text,'character']) and ml_p4g0.stage4_card_range(s,a,'{"type":"attack","range":"same"}'::jsonb,s#>>array['players',src::text,'cell']) then return true;end if;end loop;return false;end$$;

create or replace function ml_p4g0.p4c_finalize_kills(s jsonb) returns jsonb language plpgsql immutable as $$declare target integer;src integer;begin for target in 0..(jsonb_array_length(s->'players')-1) loop src:=(s#>>array['p4','c','pendingKills',target::text])::int;if src is not null and (s#>>array['players',target::text,'hp'])::numeric=0 then s:=jsonb_set(s,array['players',src::text,'kills'],to_jsonb((s#>>array['players',src::text,'kills'])::int+1));end if;s:=jsonb_set(s,array['p4','c','pendingKills',target::text],'null');end loop;return s;end$$;

create or replace function ml_p4g0.next_turn(s jsonb,at double precision) returns jsonb language plpgsql volatile set search_path=pg_catalog,ml_private as $$ declare cursor integer; a integer; begin
 if s->>'version' in ('web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then if coalesce(s#>>'{stage4,interruptSkipEnd}','false')<>'true' then s:=ml_p4g0.stage3_turn_end(s,(s->>'active')::int);end if;if s->>'version' in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then s:=jsonb_set(s,'{stage4,interruptSkipEnd}','false');end if;end if;
 if s->>'version' not in ('web-v0.1.4','web-v0.1.5','web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then return ml_p4g0.next_turn_legacy(s,at);end if;
 s:=ml_p4g0.pause(s,at);a:=(s->>'active')::int;s:=ml_p4g0.put_player(s,a,(s->'players'->a)||jsonb_build_object('moved',false,'attacks',0));if s->>'version' in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') and s#>'{stage4,interruptTurn}'<>'null'::jsonb then a:=(s#>>'{stage4,interruptTurn}')::int;s:=jsonb_set(s,'{stage4,interruptTurn}','null');if ml_p4g0.p3h_enabled(s) then s:=jsonb_set(s,'{stage3,h,extraReturn}','null');end if;s:=s||jsonb_build_object('order',(select jsonb_agg((a+i)%jsonb_array_length(s->'order') order by i) from generate_series(0,jsonb_array_length(s->'order')-1) i),'round',(s->>'round')::int+1,'cursor',0);return ml_p4g0.start_round(s,at);end if;
 s:=ml_p4g0.p3h_return_extra(s);if s->>'_hExtraReturned'='true' then return s-'_hExtraReturned';end if;s:=s-'_hExtraReturned';cursor:=(s->>'cursor')::int+1;
 while cursor<jsonb_array_length(s->'order') and (s->'players'->(s->'order'->>cursor)::int->>'hp')::numeric<=0 loop cursor:=cursor+1;end loop;s:=jsonb_set(s,'{cursor}',to_jsonb(cursor));
 if cursor<jsonb_array_length(s->'order') then s:=jsonb_set(s,'{queue}',jsonb_build_array(jsonb_build_object('kind','turn-start','actor',s->'order'->cursor))||(s->'queue'));s:=ml_p4g0.p3h_take_extra(s,s->'queue');return s-'_hExtraTaken';end if;
 s:=jsonb_set(s,'{phase}','"resolving"');return ml_p4g0.p4c_environment(s);
end $$;

create or replace function ml_p4g0.next_turn_legacy(s jsonb,at double precision) returns jsonb language plpgsql volatile
set search_path=pg_catalog,ml_private as $$ declare active integer:=(s->>'active')::int; cursor integer:=(s->>'cursor')::int+1; r integer:=(s->>'round')::int; candidates jsonb; bomb jsonb:='null'; begin
 s:=ml_p4g0.pause(s,at); s:=ml_p4g0.put_player(s,active,(s->'players'->active)||jsonb_build_object('moved',false,'attacks',0));
 while cursor<jsonb_array_length(s->'order') and (s->'players'->(s->'order'->>cursor)::int->>'hp')::numeric<=0 loop cursor:=cursor+1; end loop;
 s:=jsonb_set(s,'{cursor}',to_jsonb(cursor));
 if cursor<jsonb_array_length(s->'order') then return s||jsonb_build_object('queue',jsonb_build_array(jsonb_build_object('kind','turn-start','actor',s->'order'->cursor))||(s->'queue')); end if;
 if r=12 then return ml_p4g0.finish(s,true,at); end if;
 if r>=2 then candidates:=ml_p4g0.candidates_for_version(s->>'version',r+1);
  if jsonb_array_length(s#>'{random,bombs}')>0 then bomb:=s#>'{random,bombs,0}'; s:=jsonb_set(s,'{random,bombs}',(s#>'{random,bombs}')-0);
  else s:=ml_p4g0.int(s,jsonb_array_length(candidates)); bomb:=candidates->(s->>'_int')::int; s:=s-'_int'; end if;
  perform ml_p4g0.need(candidates @> jsonb_build_array(bomb),'轰炸区域无效');
 end if;
 s:=s||jsonb_build_object('forecast',jsonb_build_object('round',r+1,'safe',ml_p4g0.safe_for_version(s->>'version',r+1),'bomb',bomb));
 s:=ml_p4g0.emit(s,'forecast','预告第'||(r+1)||'轮：安全格'||jsonb_array_length(ml_p4g0.safe_for_version(s->>'version',r+1))||'，轰炸'||coalesce(bomb#>>'{}','无'),s->'forecast');
 s:=s||jsonb_build_object('round',r+1,'cursor',0); return ml_p4g0.start_round(s,at);
end $$;

create or replace function ml_p4g0.next_turn_before_stage3(s jsonb,at double precision) returns jsonb language plpgsql volatile set search_path=pg_catalog,ml_private as $$ declare cursor integer; a integer; begin
 if s->>'version' not in ('web-v0.1.4','web-v0.1.5','web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then return ml_p4g0.next_turn_legacy(s,at);end if;
 s:=ml_p4g0.pause(s,at);a:=(s->>'active')::int;s:=ml_p4g0.put_player(s,a,(s->'players'->a)||jsonb_build_object('moved',false,'attacks',0));cursor:=(s->>'cursor')::int+1;
 while cursor<jsonb_array_length(s->'order') and (s->'players'->(s->'order'->>cursor)::int->>'hp')::numeric<=0 loop cursor:=cursor+1;end loop;s:=jsonb_set(s,'{cursor}',to_jsonb(cursor));
 if cursor<jsonb_array_length(s->'order') then return jsonb_set(s,'{queue}',jsonb_build_array(jsonb_build_object('kind','turn-start','actor',s->'order'->cursor))||(s->'queue'));end if;
 s:=jsonb_set(s,'{phase}','"resolving"');s:=ml_p4g0.classic_environment(s);s:=ml_p4g0.emit(s,'environment','第'||(s->>'round')||'轮末，轰炸：'||(select string_agg(x#>>'{}','、') from ml_p4g0.arr(s#>'{classic,bombs}') x));s:=ml_p4g0.damage(s,s->'_hits',true);s:=s-'_hits';
 s:=jsonb_set(s,'{queue}',(s->'queue')||(s->'_triggers')||jsonb_build_array(jsonb_build_object('kind','round-next')));return s-'_triggers';
end $$;

create or replace function ml_p4g0.validate(s jsonb) returns void language plpgsql stable set search_path=pg_catalog,ml_private as $$ declare p jsonb; zones jsonb; a integer;b integer;begin perform ml_p4g0.need(not s ? 'godSpawn' and not exists(select 1 from ml_p4g0.arr(s->'players') x where x ?| array['godState','godBirth']),'G0未启用神角色');perform ml_p4g0.need(ml_p4g0.p4a_valid(s),'P4课程状态无效');perform ml_p4g0.need(ml_p4g0.p3g_equipment_valid(s),'G装备实体账本无效');
 perform ml_p4g0.need(ml_p4g0.p3f_valid(s),'F批角色状态无效');
 perform ml_p4g0.need(ml_p4g0.p3e_valid(s),'E批角色状态无效');
 perform ml_p4g0.need(ml_p4g0.p3d_valid(s),'D批角色状态无效');
 perform ml_p4g0.need(ml_p4g0.p3c_valid(s),'C批角色状态无效');
 if s->>'version' not in ('web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then perform ml_p4g0.validate_before_stage3(s);return;end if;
 perform ml_p4g0.need((jsonb_array_length(s->'players')=4 or (s->>'version'='web-v0.1.25' and s->>'mode'='ffa' and jsonb_array_length(s->'players') in (2,3))) and (s->>'round')::int>=1 and (select jsonb_agg(x order by x) from ml_p4g0.arr(s->'order') x)=ml_private.friends_ffa_seats(jsonb_array_length(s->'players')),'状态版本/轮次/人数无效');
 perform ml_p4g0.need((select count(distinct member->>'character') from ml_p4g0.arr(s->'players') member)=jsonb_array_length(s->'players') and not exists(select 1 from ml_p4g0.arr(s->'players') member where not (ml_p4g0.game_data(s,'characterIds') ? (member->>'character'))),'角色/顺序无效');
 zones:=(s->'deck')||(s->'discard')||(s->'resolving');
 for a in 0..(jsonb_array_length(s->'players')-1) loop p:=s->'players'->a;zones:=zones||(p->'hand')||(s#>array['stage3','equipment',a::text]);
 perform ml_p4g0.need(((p->>'hp')::numeric*2)=trunc((p->>'hp')::numeric*2) and (p->>'hp')::numeric>=0 and case when ml_p4g0.p3f_enabled(s) then ((p->>'maxHp')::numeric*2)=trunc((p->>'maxHp')::numeric*2) and (p->>'maxHp')::numeric>=0 and case when ml_p4g0.p3f_uncapped(s,(p->>'seat')::int) then (p->>'maxHp')::numeric=2 else (p->>'hp')::numeric<=(p->>'maxHp')::numeric end else (p->>'hp')::numeric<=(p->>'maxHp')::numeric and p->'maxHp'=ml_p4g0.game_data(s,'characters')->(p->>'character')->'hp' end,'生命状态无效');
 perform ml_p4g0.need((p->>'ap')::numeric=trunc((p->>'ap')::numeric) and (p->>'ap')::int>=0 and (p->>'shield')::numeric between 0 and 2,'AP/护盾无效');perform ml_p4g0.need((ml_p4g0.game_data(s,'map') ? (p->>'cell') or ml_p4g0.p3h_pending_birth(s,(p->>'seat')::int) and s#>>'{choice,kind}'='h-birth' and s#>'{choice,actor}'=p->'seat' and not exists(select 1 from ml_p4g0.arr(s#>'{stage3,starts}') x where x<>'0'::jsonb) and not exists(select 1 from ml_p4g0.arr(s->'players') x where jsonb_array_length(x->'hand')<>0)),'位置无效');
 if (p->>'hp')::numeric=0 and not ml_p4g0.p4c_dying(s,a) and not ml_private.friends_ffa_pending_cleanup(s,a) then perform ml_p4g0.need((p->>'ap')::int=0 and (p->>'shield')::numeric=0 and p->'hand'='[]'::jsonb and p->'eliminated'<>'null'::jsonb and s#>array['stage3','equipment',a::text]='[]'::jsonb,'淘汰清理无效');end if;
 for b in 0..a-1 loop if ml_p4g0.stage3_alive(s,a) and ml_p4g0.stage3_alive(s,b) and (s->>'version' not in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') or ml_p4g0.stage4_on_board(s,a) and ml_p4g0.stage4_on_board(s,b)) and ml_p4g0.p3h_blocks(s,a,b) and p->'cell'=s->'players'->b->'cell' then perform ml_p4g0.need(ml_p4g0.p3g_haki(s,(s->>'active')::int) and (s#>>'{movement,remaining}')::int>0 and (a=(s->>'active')::int or b=(s->>'active')::int) or s->>'version' not in ('web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') and (s->>'phase'='moving' or s#>>'{choice,kind}'='water-discard') and s->'movement'<>'null'::jsonb,'稳定落点不能重叠');end if;end loop;end loop;
 zones:=ml_p4g0.p3g_equipment_zones(s,zones);perform ml_p4g0.need((select jsonb_agg(x order by x) from ml_p4g0.arr(zones) x)=(select jsonb_agg(x order by x) from ml_p4g0.arr(ml_p4g0.game_data(s,'allCards')) x),'实体不守恒或实体重复');
 perform ml_p4g0.need(jsonb_array_length(s#>'{classic,caveEnds}')=4 and not exists(select 1 from ml_p4g0.arr(s#>'{classic,caveEnds}') n where (n#>>'{}')::int not between 0 and 2),'山洞计数无效');
 perform ml_p4g0.need((s#>>'{clock,remaining}')::double precision>=0,'计时预算无效');
end $$;

create or replace function ml_p4g0.validate_before_stage3(s jsonb) returns void language plpgsql stable
set search_path=pg_catalog,ml_private as $$ declare p jsonb; zones jsonb; a integer; b integer; begin
 perform ml_p4g0.need(s->>'version' in ('web-v0.1.1','web-v0.1.2','web-v0.1.3','web-v0.1.4','web-v0.1.5','web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') and (jsonb_array_length(s->'players')=4 or (s->>'version'='web-v0.1.25' and s->>'mode'='ffa' and jsonb_array_length(s->'players') in (2,3))) and (s->>'round')::int>=1 and (s->>'version' in ('web-v0.1.4','web-v0.1.5','web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') or (s->>'round')::int<=12),'状态版本/轮次/人数无效');
 perform ml_p4g0.need((select jsonb_agg(x order by x) from ml_p4g0.arr(s->'order') x)=ml_private.friends_ffa_seats(jsonb_array_length(s->'players')) and (select jsonb_agg(member->'character' order by member->'character') from ml_p4g0.arr(s->'players') member)=(select jsonb_agg(x order by x) from ml_p4g0.arr(ml_p4g0.game_data(s,'characterIds')) x),'角色/顺序无效');
 zones:=(s->'deck')||(s->'discard')||(s->'resolving');
 for a in 0..(jsonb_array_length(s->'players')-1) loop p:=s->'players'->a; zones:=zones||(p->'hand');
  perform ml_p4g0.need(((p->>'hp')::numeric*2)=trunc((p->>'hp')::numeric*2) and (p->>'hp')::numeric>=0 and case when ml_p4g0.p3f_enabled(s) then ((p->>'maxHp')::numeric*2)=trunc((p->>'maxHp')::numeric*2) and (p->>'maxHp')::numeric>=0 and case when ml_p4g0.p3f_uncapped(s,(p->>'seat')::int) then (p->>'maxHp')::numeric=2 else (p->>'hp')::numeric<=(p->>'maxHp')::numeric end else (p->>'hp')::numeric<=(p->>'maxHp')::numeric and p->'maxHp'=ml_p4g0.game_data(s,'characters')->(p->>'character')->'hp' end,'生命状态无效');
  perform ml_p4g0.need((p->>'ap')::numeric=trunc((p->>'ap')::numeric) and (p->>'ap')::int>=0 and (p->>'shield')::numeric=trunc((p->>'shield')::numeric) and (p->>'shield')::numeric between 0 and 2,'AP/护盾无效');
  perform ml_p4g0.need(ml_p4g0.game_data(s,'map') ? (p->>'cell'),'位置无效');
  if (p->>'hp')::numeric=0 then perform ml_p4g0.need((p->>'ap')::int=0 and (p->>'shield')::numeric=0 and p->'hand'='[]'::jsonb and p->'eliminated'<>'null'::jsonb,'淘汰清理无效'); end if;
  for b in 0..a-1 loop if (p->>'hp')::numeric>0 and (s->'players'->b->>'hp')::numeric>0 and p->'cell'=s->'players'->b->'cell' then perform ml_p4g0.need((s->>'phase'='moving' or s#>>'{choice,kind}'='water-discard') and s->'movement'<>'null'::jsonb,'稳定落点不能重叠'); end if; end loop;
 end loop;
 perform ml_p4g0.need((select jsonb_agg(x order by x) from ml_p4g0.arr(zones) x)=(select jsonb_agg(x order by x) from ml_p4g0.arr(ml_p4g0.game_data(s,'allCards')) x),'64张实体不守恒或实体重复');
 if s->>'version' in ('web-v0.1.5','web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then perform ml_p4g0.need(jsonb_array_length(s#>'{classic,caveEnds}')=4 and not exists(select 1 from ml_p4g0.arr(s#>'{classic,caveEnds}') n where jsonb_typeof(n)<>'number' or (n#>>'{}')::numeric<>trunc((n#>>'{}')::numeric) or (n#>>'{}')::int not between 0 and 2),'山洞计数无效');end if;
 perform ml_p4g0.need((s#>>'{clock,remaining}')::double precision>=0,'计时预算无效');
end $$;

create or replace function ml_p4g0.allocate_spawns(v text,ids jsonb,s jsonb) returns jsonb language plpgsql volatile
set search_path=pg_catalog,ml_private as $$ declare profile jsonb:=ml_p4g0.version_catalog(v); id text; region text; groups integer; candidates jsonb; used jsonb:='[]'; cells jsonb:='[]'; cell jsonb; begin
 perform ml_p4g0.need(v in ('web-v0.1.4','web-v0.1.5','web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25'),'旧版使用固定坐标出生');
 perform ml_p4g0.need(jsonb_typeof(ids)='array' and (jsonb_array_length(ids)=4 or (v='web-v0.1.25' and jsonb_array_length(ids) in (2,3))) and (select count(distinct x) from ml_p4g0.arr(ids) x)=jsonb_array_length(ids),'角色人数不符或不唯一');
 for id in select x#>>'{}' from ml_p4g0.arr(ids) x loop
  if v in ('web-v0.1.19','web-v0.1.25') and id='character-035' then continue;end if;candidates:=ml_p4g0.spawn_candidates(v,id); region:=profile#>>array['sourceCatalog','characters',id,'spawnRegion'];
  select count(*) into groups from ml_p4g0.arr(ids) x where profile#>>array['sourceCatalog','characters',x#>>'{}','spawnRegion']=region;
  perform ml_p4g0.need(jsonb_array_length(candidates)>0 and groups<=jsonb_array_length(candidates),'出生地区空格不足');
 end loop;
 for id in select x#>>'{}' from ml_p4g0.arr(ids) x loop
  if v in ('web-v0.1.19','web-v0.1.25') and id='character-035' then cells:=cells||jsonb_build_array(''::text);continue;end if;select jsonb_agg(x) into candidates from ml_p4g0.arr(ml_p4g0.spawn_candidates(v,id)) x where not used @> jsonb_build_array(x);
  s:=ml_p4g0.int(s,jsonb_array_length(candidates)); cell:=candidates->(s->>'_int')::int;
  used:=used||jsonb_build_array(cell); cells:=cells||jsonb_build_array(cell); s:=s-'_int';
 end loop;
 return s||jsonb_build_object('_spawns',cells);
end $$;

create or replace function ml_p4g0.create_game(setup jsonb,at double precision) returns jsonb language plpgsql volatile
set search_path=pg_catalog,ml_private as $$ declare rulev text:=coalesce(setup->>'ruleVersion',case when coalesce((setup->>'secure')::boolean,false) then 'web-v0.1.5' else 'web-v0.1.1' end); s jsonb; chars jsonb; pair jsonb; teams jsonb; deck jsonb; firstn integer; a integer; c jsonb; id text; players jsonb:='[]'; randomj jsonb; begin
 perform ml_p4g0.runtime_data(rulev,'characterIds');
 perform ml_p4g0.need(jsonb_typeof(setup)='object' and setup->>'mode' in ('ffa','team') and at>=0,'开局输入无效');
 perform ml_p4g0.need((select jsonb_agg(x order by x) from ml_p4g0.arr(setup->'seats') x)=ml_private.friends_ffa_seats(jsonb_array_length(setup->'seats')),'座位必须连续且人数有效');
 perform ml_p4g0.need(jsonb_array_length(setup->'seats')=4 or (rulev='web-v0.1.25' and setup->>'mode'='ffa' and jsonb_array_length(setup->'seats') in (2,3)),'只有普通各自为战支持2至3人');
 perform ml_p4g0.need(jsonb_typeof(setup->'seed')='number' and (setup->>'seed')::numeric=trunc((setup->>'seed')::numeric) and (setup->>'seed')::numeric between 0 and 4294967295,'种子必须为uint32');
 randomj:=jsonb_build_object('seed',setup->'seed','dice',coalesce(setup->'dice','[]'),'bombs',coalesce(setup->'bombs','[]'),'reshuffles',coalesce(setup->'reshuffles','[]'),'sortedReshuffles',coalesce(setup->'sortedReshuffles','false'));
 if coalesce((setup->>'secure')::boolean,false) then randomj:=randomj||jsonb_build_object('secure',true); end if;
 s:=jsonb_build_object('version',rulev,'random',randomj);
 if setup ? 'characters' then chars:=setup->'characters'; else s:=ml_p4g0.shuffle(s,ml_p4g0.game_data(s,'characterIds')); chars:=case when rulev in ('web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then (select jsonb_agg(x order by i) from jsonb_array_elements(s->'_shuffle') with ordinality t(x,i) where i<=jsonb_array_length(setup->'seats')) else s->'_shuffle' end; s:=s-'_shuffle'; end if;
 perform ml_p4g0.need(case when rulev in ('web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then jsonb_array_length(chars)=jsonb_array_length(setup->'seats') and (select count(distinct x) from ml_p4g0.arr(chars) x)=jsonb_array_length(setup->'seats') and ml_p4g0.game_data(s,'characterIds') @> chars else (select jsonb_agg(x order by x) from ml_p4g0.arr(chars) x)=(select jsonb_agg(x order by x) from ml_p4g0.arr(ml_p4g0.game_data(s,'characterIds')) x) end,'四角色必须完整且唯一');
 s:=ml_p4g0.shuffle(s,ml_private.friends_ffa_seats(jsonb_array_length(setup->'seats'))); pair:=jsonb_build_array(s->'_shuffle'->0,s->'_shuffle'->1); s:=s-'_shuffle';
 teams:=setup->'teams'; if teams is null then teams:='[]'; for a in 0..(jsonb_array_length(setup->'seats')-1) loop teams:=teams||to_jsonb(case when pair @> jsonb_build_array(a) then 'A' else 'B' end); end loop; end if;
 if setup->>'mode'='team' then perform ml_p4g0.need(jsonb_array_length(teams)=4 and (select count(*) from ml_p4g0.arr(teams) x where x='"A"')=2 and (select count(*) from ml_p4g0.arr(teams) x where x='"B"')=2,'团战必须2对2'); end if;
 if setup ? 'first' then firstn:=(setup->>'first')::int; else s:=ml_p4g0.int(s,jsonb_array_length(setup->'seats')); firstn:=(s->>'_int')::int; s:=s-'_int'; end if; perform ml_p4g0.need(firstn between 0 and jsonb_array_length(setup->'seats')-1,'首位无效');
 if ml_p4g0.p3d_enabled(s) and chars ? 'character-020' then select ord-1 into firstn from jsonb_array_elements(chars) with ordinality q(v,ord) where v='"character-020"';end if;
 if setup ? 'deck' then deck:=setup->'deck'; else s:=ml_p4g0.shuffle(s,ml_p4g0.game_data(s,'allCards')); deck:=s->'_shuffle'; s:=s-'_shuffle'; end if;
 perform ml_p4g0.need((select jsonb_agg(x order by x) from ml_p4g0.arr(deck) x)=(select jsonb_agg(x order by x) from ml_p4g0.arr(ml_p4g0.game_data(s,'allCards')) x),'牌堆必须64实体完整排列');
 if rulev in ('web-v0.1.4','web-v0.1.5','web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then s:=ml_p4g0.allocate_spawns(rulev,chars,s); end if;
 for a in 0..(jsonb_array_length(setup->'seats')-1) loop id:=chars->>a; c:=ml_p4g0.game_data(s,'characters')->id;
  players:=players||jsonb_build_array(jsonb_build_object('seat',a,'character',id,'team',case when setup->>'mode'='team' then teams->>a else 'S'||(a+1) end,'faction',case when rulev in ('web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') and setup->>'mode'='team' then to_jsonb(case when teams->>a='A' then '机械猴子' else '帝汶家族' end) else c->'faction' end,'hp',c->'hp','maxHp',c->'hp','ap',5,'shield',0,'cell',case when rulev in ('web-v0.1.4','web-v0.1.5','web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then s->'_spawns'->a else c->'spawn' end,'hand','[]'::jsonb,'moved',false,'attacks',0,'skillUsed',false,'rewarded','[]'::jsonb,'kills',0,'damage',0,'eliminated',null));
 end loop;
 s:=s||jsonb_build_object('version',coalesce(setup->>'ruleVersion',case when coalesce((setup->>'secure')::boolean,false) then 'web-v0.1.5' else 'web-v0.1.1' end),'revision',0,'time',at,'mode',setup->'mode','players',players,'order',(select jsonb_agg((firstn+i)%jsonb_array_length(setup->'seats') order by i) from generate_series(0,jsonb_array_length(setup->'seats')-1) i),'cursor',0,'active',firstn,'round',1,'phase','resolving','deck',deck,'discard','[]'::jsonb,'resolving','[]'::jsonb,'queue','[]'::jsonb,'choice',null,'choiceSerial',0,'attack',null,'movement',null,'safe',ml_p4g0.safe_for_version(s->>'version',1),'bomb',null,'forecast',null,'clock',jsonb_build_object('remaining',60000,'since',null),'events','[]'::jsonb,'eventSerial',0,'batch',0,'reshuffleCount',0,'seen','[]'::jsonb,'result',null);
 s:=s-'_spawns'; if rulev in ('web-v0.1.4','web-v0.1.5','web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then s:=s||jsonb_build_object('classic',jsonb_build_object('poison','[]'::jsonb,'bombs','[]'::jsonb,'exposure',(select jsonb_agg(jsonb_build_object('region',null,'streak',0)) from generate_series(0,3)),'shipUsed','[]'::jsonb,'farmClosed',false)); end if;
 if rulev in ('web-v0.1.5','web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then s:=jsonb_set(s,'{classic}',(s->'classic')||jsonb_build_object('bombRound',0,'caveEnds','[0,0,0,0]'::jsonb));end if;
 if rulev in ('web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then s:=s||jsonb_build_object('stage3',ml_p4g0.stage3_initial(),'cardStack',jsonb_build_object('serial',0,'stack','[]'::jsonb));end if;
 if rulev in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then s:=s||jsonb_build_object('stage4',ml_p4g0.stage4_initial(s->'players'));end if;
 if ml_p4g0.p3d_enabled(s) then s:=ml_p4g0.p3d_start(ml_p4g0.p3c_start(s,firstn),firstn);end if;if ml_p4g0.p3e_enabled(s) then s:=ml_p4g0.p3e_start(s,firstn);end if;if ml_p4g0.p3f_enabled(s) then s:=ml_p4g0.p3f_start(s,firstn);end if;if ml_p4g0.p3g_enabled(s) then s:=jsonb_set(s,'{stage3,g}',ml_p4g0.p3g_initial_state());end if;if ml_p4g0.p3c_enabled(s) and not(s#>'{stage3}' ? 'c') then s:=jsonb_set(s,'{stage3,c}','{"feather":[false,false,false,false],"blocked":[false,false,false,false],"used":[false,false,false,false],"sleep":[false,false,false,false]}'::jsonb);end if;if ml_p4g0.p3h_enabled(s) then s:=jsonb_set(s,'{stage3,h}',ml_p4g0.p3h_initial_state());s:=ml_p4g0.p3h_observe_hp(s,true);end if;s:=ml_p4g0.p4a_initialize(s,setup->'courses');s:=ml_p4g0.emit(s,'setup',(case jsonb_array_length(setup->'seats') when 2 then '两人' when 3 then '三人' else '四人' end)||case when setup->>'mode'='ffa' then '各自为战' else '2对2' end||' · '||(s->>'version')); s:=ml_p4g0.p3h_birth_begin(s,at);if s#>>'{choice,kind}'='h-birth' then perform ml_p4g0.validate(s);return s;end if;for a in 0..(jsonb_array_length(setup->'seats')-1) loop s:=ml_p4g0.draw(s,a,4); end loop;
 if ml_p4g0.p3g_enabled(s) then return ml_p4g0.p3g_initial(s,at);end if;s:=ml_p4g0.start_round(s,at); perform ml_p4g0.validate(s); return s;
end $$;

create or replace function ml_p4g0.create_draft(setup jsonb,at double precision) returns jsonb language plpgsql volatile
set search_path=pg_catalog,ml_private as $$ declare catalogv text:=coalesce(setup->>'catalogVersion','web-v0.1.4');s jsonb; pool jsonb; i integer; a integer; overlap_count integer; key text; begin
 perform ml_p4g0.need(jsonb_typeof(setup)='object','选角输入必须为对象');perform ml_p4g0.need(catalogv in ('web-v0.1.4','web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25'),'选角目录版本无效');
 perform ml_p4g0.need(at>=0 and at<'Infinity'::double precision,'选角时钟无效');
 perform ml_p4g0.need(jsonb_typeof(setup->'order')='array' and (select jsonb_agg(x order by x) from ml_p4g0.arr(setup->'order') x)=ml_private.friends_ffa_seats(jsonb_array_length(setup->'order')),'选角需要连续座位');
 perform ml_p4g0.need(jsonb_array_length(setup->'order')=4 or (catalogv='web-v0.1.25' and setup->>'mode'='ffa' and jsonb_array_length(setup->'order') in (2,3)),'只有普通各自为战支持2至3人');
 perform ml_p4g0.need(setup->>'mode' in ('ffa','team'),'选角模式无效');perform ml_p4g0.need(jsonb_typeof(setup->'teams')='array' and jsonb_array_length(setup->'teams')=jsonb_array_length(setup->'order'),'选角阵营需要四个座位');
 if setup->>'mode'='team' then perform ml_p4g0.need((select count(*) from ml_p4g0.arr(setup->'teams') x where x='"机械猴子"')=2 and (select count(*) from ml_p4g0.arr(setup->'teams') x where x='"帝汶家族"')=2,'选角须先分配两名机械猴子和两名帝汶家族');
 else perform ml_p4g0.need(setup->'teams'=(select jsonb_agg('S'||seat_no order by seat_no) from generate_series(1,jsonb_array_length(setup->'order')) seat_no),'各自为战的选角身份无效');end if;
 perform ml_p4g0.need(jsonb_typeof(setup->'pools')='object','角色阵营池尚未完整配置');
 perform ml_p4g0.need((select jsonb_agg(k order by k) from jsonb_object_keys(setup->'pools') k)=(select jsonb_agg(x order by x) from (select distinct x from ml_p4g0.arr(setup->'teams') x) t),'角色阵营池尚未完整配置');
 for pool in select value from jsonb_each(setup->'pools') loop
  perform ml_p4g0.need(jsonb_typeof(pool)='array' and jsonb_array_length(pool)>=3 and (select count(distinct x) from ml_p4g0.arr(pool) x)=jsonb_array_length(pool) and not exists(select 1 from ml_p4g0.arr(pool) x where not ((ml_p4g0.version_catalog(catalogv)#>'{sourceCatalog,characters}') ? (x#>>'{}'))),'角色池必须包含至少三个不同的已登记角色');
 end loop;
 for i in 0..(jsonb_array_length(setup->'order')-1) loop
  a:=(setup->'order'->>i)::int;pool:=setup->'pools'->(setup->'teams'->>a);
  select count(*) into overlap_count from jsonb_array_elements(setup->'order') with ordinality t(other,n) where n<=i and exists(select 1 from ml_p4g0.arr(setup->'pools'->(setup->'teams'->>(other#>>'{}')::int)) x where pool @> jsonb_build_array(x));
  perform ml_p4g0.need(jsonb_array_length(pool)>=3+overlap_count,'角色池可能不足三个候选，请补齐阵营或中立分配');
 end loop;
 perform ml_p4g0.need(jsonb_typeof(setup->'random'->'seed')='number' and (setup#>>'{random,seed}')::numeric=trunc((setup#>>'{random,seed}')::numeric) and (setup#>>'{random,seed}')::numeric between 0 and 4294967295,'选角随机源无效');
 s:=jsonb_build_object('mode',setup->'mode','order',setup->'order','teams',setup->'teams','pools',setup->'pools','random',setup->'random','version','draft-v1','catalogVersion',catalogv,'revision',0,'time',at,'status','choosing','cursor',0,'offerSerial',0,'offer',null,'selected',ml_private.friends_ffa_nulls(jsonb_array_length(setup->'order')),'events','[]'::jsonb,'requests','[]'::jsonb);
 perform ml_p4g0.need(ml_p4g0.p3d_spawn_safe(s),'出生容量过滤后角色池可能不足三个候选，请补齐角色池');s:=ml_p4g0.draft_offer(s,at);perform ml_p4g0.validate_draft(s);return s;
end $$;

create or replace function ml_p4g0.validate_draft(s jsonb) returns void language plpgsql stable
set search_path=pg_catalog,ml_private as $$ declare chosen jsonb; a integer; i integer; o jsonb:=s->'offer'; pool jsonb; begin if s ? 'courses' then perform ml_p4g0.need(jsonb_array_length(s#>'{courses,selected}')=jsonb_array_length(s->'order') and (s#>>'{courses,cursor}')::int between 0 and jsonb_array_length(s->'order') and not exists(select 1 from ml_p4g0.arr(s#>'{courses,selected}') c where c<>'null'::jsonb and c#>>'{}' not in ('course-001','course-002','course-003','course-004','course-005','course-006','course-007','course-008')),'课程选择状态无效');perform ml_p4g0.need((s->>'cursor')::int=jsonb_array_length(s->'order') and case when (s#>>'{courses,cursor}')::int=jsonb_array_length(s->'order') then s->>'status'='complete' and s->'offer'='null'::jsonb else s->>'status'='courses' and s#>'{offer,actor}'=s->'order'->(s#>>'{courses,cursor}')::int and s#>'{offer,id}'=s->'offerSerial' and s#>'{offer,candidates}'='["course-001","course-002","course-003","course-004","course-005","course-006","course-007","course-008","none"]'::jsonb end,'课程选择窗口无效');perform ml_p4g0.validate_draft((s-'courses')||jsonb_build_object('status','complete','offer',null));return;end if;
 perform ml_p4g0.need(s->>'status' in ('choosing','complete') and s->>'version'='draft-v1' and s->>'catalogVersion' in ('web-v0.1.4','web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') and jsonb_array_length(s->'selected')=jsonb_array_length(s->'order') and (select jsonb_agg(x order by x) from ml_p4g0.arr(s->'order') x)=ml_private.friends_ffa_seats(jsonb_array_length(s->'order')),'选角状态版本或座位无效');
 select coalesce(jsonb_agg(x),'[]') into chosen from ml_p4g0.arr(s->'selected') x where x<>'null'::jsonb;
 perform ml_p4g0.need(jsonb_array_length(chosen)=(s->>'cursor')::int and (select count(distinct x) from ml_p4g0.arr(chosen) x)=jsonb_array_length(chosen) and not exists(select 1 from ml_p4g0.arr(chosen) x where not ((ml_p4g0.version_catalog(s->>'catalogVersion')#>'{sourceCatalog,characters}') ? (x#>>'{}'))),'已选角色无效或重复');
 if s->>'catalogVersion' in ('web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then for a in select (v#>>'{}')::int from ml_p4g0.arr(s->'order') v where s->'selected'->(v#>>'{}')::int<>'null'::jsonb loop perform ml_p4g0.need(ml_p4g0.p3d_spawn_pool(jsonb_set(s,array['selected',a::text],'null'),jsonb_build_array(s->'selected'->a)) @> jsonb_build_array(s->'selected'->a),'已选角色超过出生地区容量');end loop;end if;for i in 0..(jsonb_array_length(s->'order')-1) loop a:=(s->'order'->>i)::int;perform ml_p4g0.need((s->'selected'->a<>'null'::jsonb)=(i<(s->>'cursor')::int),'选角顺序不一致');end loop;
 for pool in select value from jsonb_each(s->'pools') loop perform ml_p4g0.need(not exists(select 1 from ml_p4g0.arr(pool) x where chosen @> jsonb_build_array(x)),'已选角色没有移出牌池');end loop;
 if s->>'status'='complete' then perform ml_p4g0.need((s->>'cursor')::int=jsonb_array_length(s->'order') and o='null'::jsonb,'选角结束状态无效');
 else
  perform ml_p4g0.need((s->>'cursor')::int between 0 and jsonb_array_length(s->'order')-1 and o<>'null'::jsonb and o->'actor'=s->'order'->(s->>'cursor')::int and o->'id'=s->'offerSerial' and jsonb_array_length(o->'candidates')=3 and (select count(distinct x) from ml_p4g0.arr(o->'candidates') x)=3 and ml_p4g0.p3d_spawn_pool(s,s->'pools'->(s->'teams'->>(o->>'actor')::int)) @> (o->'candidates') and (o->>'deadline')::double precision<'Infinity'::double precision,'当前候选或选择期限无效');
 end if;
end $$;

create or replace function ml_p4g0.draft_offer(s jsonb,at double precision) returns jsonb language plpgsql volatile
set search_path=pg_catalog,ml_private as $$ declare a integer; pool jsonb; candidates jsonb:='[]'; i integer; serial integer; begin
 if (s->>'cursor')::int=jsonb_array_length(s->'order') then if not(s ? 'courses') then return ml_p4g0.p4a_course_offer(s||jsonb_build_object('courses',jsonb_build_object('cursor',0,'selected',ml_private.friends_ffa_nulls(jsonb_array_length(s->'order')))),at);end if;return s||jsonb_build_object('status','complete','offer',null);end if;
 a:=(s->'order'->>(s->>'cursor')::int)::int;pool:=ml_p4g0.p3d_spawn_pool(s,s->'pools'->(s->'teams'->>a));
 perform ml_p4g0.need(jsonb_array_length(pool)>=3,'角色池不足三个候选，不能开始选择');
 for i in 0..2 loop s:=ml_p4g0.int(s,jsonb_array_length(pool));candidates:=candidates||jsonb_build_array(pool->(s->>'_int')::int);pool:=pool-(s->>'_int')::int;s:=s-'_int';end loop;
 serial:=(s->>'offerSerial')::int+1;
 return s||jsonb_build_object('offerSerial',serial,'offer',jsonb_build_object('id',serial,'actor',a,'candidates',candidates,'deadline',at+30000),'events',(s->'events')||jsonb_build_array(jsonb_build_object('seq',jsonb_array_length(s->'events')+1,'kind','offer','actor',a,'at',at)));
end $$;

create or replace function ml_p4g0.p4a_course_offer(s jsonb,at double precision) returns jsonb language plpgsql immutable set search_path=pg_catalog,ml_private as $$declare c integer:=(s#>>'{courses,cursor}')::int;a integer;serial integer;begin
 if c=jsonb_array_length(s->'order') then return s||jsonb_build_object('status','complete','offer',null);end if;a:=(s->'order'->>c)::int;serial:=(s->>'offerSerial')::int+1;return s||jsonb_build_object('status','courses','offerSerial',serial,'offer',jsonb_build_object('id',serial,'actor',a,'candidates','["course-001","course-002","course-003","course-004","course-005","course-006","course-007","course-008","none"]'::jsonb,'deadline',at+30000),'events',(s->'events')||jsonb_build_array(jsonb_build_object('seq',jsonb_array_length(s->'events')+1,'kind','offer','actor',a,'at',at)));end$$;

create or replace function ml_p4g0.p3d_spawn_safe(s jsonb) returns boolean language plpgsql stable set search_path=pg_catalog,ml_private as $$declare i integer; a integer; pool jsonb; catalog jsonb:=ml_p4g0.version_catalog(s->>'catalogVersion'); r text; slots integer; extra integer; n integer; safe boolean:=true; picked jsonb; next_s jsonb;begin
 if s->>'catalogVersion' not in ('web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') or (s->>'cursor')::int=jsonb_array_length(s->'order') then return true;end if;
 for i in (s->>'cursor')::int..(jsonb_array_length(s->'order')-1) loop a:=(s->'order'->>i)::int;select coalesce(jsonb_agg(v order by ord),'[]') into pool from jsonb_array_elements(ml_p4g0.p3d_spawn_pool(s,s->'pools'->(s->'teams'->>a))) with ordinality q(v,ord) where not(s->'selected' @> jsonb_build_array(v));
 if jsonb_array_length(pool)<3 then return false;end if;extra:=0;
 for r in select distinct catalog#>>array['sourceCatalog','characters',v#>>'{}','spawnRegion'] from ml_p4g0.arr(pool) v where not(s->>'catalogVersion' in ('web-v0.1.19','web-v0.1.25') and v#>>'{}'='character-035') loop
 select count(*) into slots from ml_p4g0.arr(catalog#>'{mapDefinition,cells}') c where c->>'region'=r;
 slots:=slots-(select count(*) from ml_p4g0.arr(s->'selected') p where p<>'null'::jsonb and catalog#>>array['sourceCatalog','characters',p#>>'{}','spawnRegion']=r);
 if slots<=i-(s->>'cursor')::int then select count(*) into n from ml_p4g0.arr(pool) p where catalog#>>array['sourceCatalog','characters',p#>>'{}','spawnRegion']=r;extra:=extra+greatest(0,n-slots);end if;end loop;
 if jsonb_array_length(pool)-(i-(s->>'cursor')::int)-extra<3 then safe:=false;end if;end loop;
 if safe then return true;end if;a:=(s->'order'->>(s->>'cursor')::int)::int;
 for picked in select * from ml_p4g0.arr(ml_p4g0.p3d_spawn_pool(s,s->'pools'->(s->'teams'->>a))) p where not(s->'selected' @> jsonb_build_array(p)) loop
 next_s:=jsonb_set(s,array['selected',a::text],picked);next_s:=jsonb_set(next_s,'{cursor}',to_jsonb((s->>'cursor')::int+1));if not ml_p4g0.p3d_spawn_safe(next_s) then return false;end if;end loop;return true;end $$;

create or replace function ml_p4g0.draft_view(s jsonb,viewer integer) returns jsonb language plpgsql stable
set search_path=pg_catalog,ml_private as $$ declare o jsonb:=s->'offer'; begin
 perform ml_p4g0.need(viewer is null or viewer between 0 and jsonb_array_length(s->'order')-1,'选角视图身份无效');
 if o<>'null'::jsonb and viewer is not null and viewer<>(o->>'actor')::int then o:=o-'candidates';end if;
 return jsonb_build_object('version',s->'version','catalogVersion',s->'catalogVersion','revision',s->'revision','mode',s->'mode','status',s->'status','order',s->'order','teams',s->'teams','selected',s->'selected','offer',o,'events',s->'events')||case when s ? 'courses' then jsonb_build_object('courses',s->'courses') else '{}'::jsonb end;
end $$;

create or replace function ml_p4g0.dispatch_draft(previous jsonb,cmd jsonb,at double precision) returns jsonb language plpgsql volatile
set search_path=pg_catalog,ml_private as $$ declare s jsonb:=previous; receipt jsonb; o jsonb; changed boolean:=false; begin
 perform ml_p4g0.need(jsonb_typeof(cmd)='object','选角命令必须为对象');perform ml_p4g0.need(cmd->>'type' in ('pick','tick'),'未知选角命令');
 perform ml_p4g0.need(not exists(select 1 from jsonb_object_keys(cmd) k where k not in ('id','revision','actor','type') and (cmd->>'type'<>'pick' or k not in ('offer','character'))),'选角命令含不允许的字段');
 perform ml_p4g0.need(jsonb_typeof(cmd->'id')='string' and length(cmd->>'id') between 1 and 100 and not (cmd->>'id' ~ '[^A-Za-z0-9_-]') and jsonb_typeof(cmd->'actor')='number' and (cmd->>'actor')::numeric=trunc((cmd->>'actor')::numeric) and (cmd->>'actor')::int between 0 and jsonb_array_length(previous->'order')-1 and jsonb_typeof(cmd->'revision')='number' and (cmd->>'revision')::numeric=trunc((cmd->>'revision')::numeric) and (cmd->>'revision')::numeric between 0 and 9007199254740991,'选角命令身份或编号无效');
 if cmd->>'type'='pick' then perform ml_p4g0.need(jsonb_typeof(cmd->'offer')='number' and (cmd->>'offer')::numeric=trunc((cmd->>'offer')::numeric) and (cmd->>'offer')::numeric between 1 and 9007199254740991 and jsonb_typeof(cmd->'character')='string','选角选择输入无效');end if;
 perform ml_p4g0.need(at>=(previous->>'time')::double precision and at<'Infinity'::double precision,'选角时钟必须单调');
 select r into receipt from ml_p4g0.arr(previous->'requests') r where r->>'id'=cmd->>'id';
 if receipt is not null then perform ml_p4g0.need(receipt->'payload'=cmd,'同一请求编号不能替换内容');return jsonb_build_object('state',previous,'ok',true,'duplicate',true);end if;
 perform ml_p4g0.need(previous->>'status' in ('choosing','courses'),'选角已经结束');perform ml_p4g0.need(cmd->'revision'=previous->'revision','选角状态版本过期');
 if cmd->>'type'='tick' then
  while s->'offer'<>'null'::jsonb and at>=(s#>>'{offer,deadline}')::double precision loop o:=s->'offer';if s->>'status'='courses' then s:=ml_p4g0.draft_pick(s,'none',(o->>'deadline')::double precision,true);else s:=ml_p4g0.int(s,3);s:=ml_p4g0.draft_pick(s,o->'candidates'->>(s->>'_int')::int,(o->>'deadline')::double precision,true);s:=s-'_int';end if;changed:=true;end loop;
  if not changed then return jsonb_build_object('state',previous,'ok',true);end if;
 else
  o:=s->'offer';perform ml_p4g0.need(o<>'null'::jsonb and at<(o->>'deadline')::double precision,'选角已经超时，请先同步时钟');
  perform ml_p4g0.need(cmd->'actor'=o->'actor' and cmd->'offer'=o->'id','请由当前选角者操作有效窗口');s:=ml_p4g0.draft_pick(s,cmd->>'character',at,false);
 end if;
 s:=s||jsonb_build_object('revision',(s->>'revision')::int+1,'time',at,'requests',(s->'requests')||jsonb_build_array(jsonb_build_object('id',cmd->'id','payload',cmd)));perform ml_p4g0.validate_draft(s);return jsonb_build_object('state',s,'ok',true);
exception when others then return jsonb_build_object('state',previous,'ok',false,'error',sqlerrm);
end $$;

create or replace function ml_p4g0.p3g_dispatch_core(previous jsonb,cmd jsonb,at double precision) returns jsonb language plpgsql volatile set search_path=pg_catalog,ml_private as $$ declare s jsonb:=previous;a integer;typ text:=cmd->>'type';p jsonb;v jsonb;cell text;cost integer;roll integer;steps integer;direction text;deadline double precision;guard integer:=0;changed boolean:=false;begin if cmd ? 'replacements' then perform ml_p4g0.need(ml_p4g0.p3g_prime(s,(cmd->>'actor')::int) and not(cmd ? 'replacement') and jsonb_typeof(cmd->'replacements')='array' and jsonb_array_length(cmd->'replacements')<=2 and (select count(distinct g_item) from ml_p4g0.arr(cmd->'replacements') g_item)=jsonb_array_length(cmd->'replacements') and not exists(select 1 from ml_p4g0.arr(cmd->'replacements') g_item where jsonb_typeof(g_item)<>'string'),'双装备替换输入无效');end if;
 if previous->>'version' not in ('web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then return ml_p4g0.dispatch_before_stage3(previous,cmd,at);end if;
 perform ml_p4g0.need(jsonb_typeof(cmd)='object','命令必须为对象');perform ml_p4g0.need(jsonb_typeof(cmd->'actor')='number' and (cmd->>'actor')::numeric=trunc((cmd->>'actor')::numeric) and (cmd->>'actor')::int between 0 and jsonb_array_length(previous->'players')-1 and jsonb_typeof(cmd->'revision')='number' and (cmd->>'revision')::numeric=trunc((cmd->>'revision')::numeric) and (cmd->>'revision')::bigint>=0,'座位/命令版本必须为有效整数');a:=(cmd->>'actor')::int;
 perform ml_p4g0.need(typ in ('play','move','step','stop','end','choose','tick','location','skill','course'),'未知命令');
 if typ='play' then perform ml_p4g0.need(jsonb_typeof(cmd->'card')='string' and jsonb_typeof(cmd->'targets')='array' and not exists(select 1 from ml_p4g0.arr(cmd->'targets') x where jsonb_typeof(x)<>'number' or (x#>>'{}')::numeric<>trunc((x#>>'{}')::numeric) or (x#>>'{}')::int not between 0 and jsonb_array_length(previous->'players')-1),'出牌/目标输入无效');perform ml_p4g0.need((not (cmd ? 'as') or cmd->>'as'='elbow' or ml_p4g0.p3d_enabled(s) and cmd->>'as'='dodge') and (not (cmd ? 'replacement') or jsonb_typeof(cmd->'replacement')='string'),'转换或替换输入无效');end if;
 if typ in ('move','play') and cmd ? 'direction' then perform ml_p4g0.need(cmd->>'direction' in ('up','right','down','left'),'方向输入无效');end if;
 if typ='skill' then perform ml_p4g0.need((not(cmd ? 'region') or jsonb_typeof(cmd->'region')='string') and (cmd->>'kind' in ('jj','bread','revival-quote') or previous->>'version' in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') and cmd->>'kind' in ('quote-cost','watch','flight','gift','terrain','mayi','feather','clan','gas','escape','execute','magma','dog','freeze','circle','cooperate','ren')) and (not (cmd ? 'target') or jsonb_typeof(cmd->'target')='number' and (cmd->>'target')::numeric=trunc((cmd->>'target')::numeric) and (cmd->>'target')::int between 0 and jsonb_array_length(previous->'players')-1) and (not (cmd ? 'card') or jsonb_typeof(cmd->'card')='string'),'技能输入无效');end if;
 if typ='skill' and s->>'version' in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then perform ml_p4g0.need((not(cmd ? 'accept') or jsonb_typeof(cmd->'accept')='boolean') and (not(cmd ? 'cell') or jsonb_typeof(cmd->'cell')='string') and (not(cmd ? 'cards') or jsonb_typeof(cmd->'cards')='array' and not exists(select 1 from ml_p4g0.arr(cmd->'cards') input_card where jsonb_typeof(input_card)<>'string')),'技能输入无效');end if;
 if typ='location' then perform ml_p4g0.need(cmd->>'kind' in ('ship','commute') and jsonb_typeof(cmd->'cell')='string','地点动作输入无效');end if;
 if typ='step' then perform ml_p4g0.need(jsonb_typeof(cmd->'path')='array' and not exists(select 1 from ml_p4g0.arr(cmd->'path') x where jsonb_typeof(x)<>'string'),'路径必须为格子数组');end if;
 if typ='choose' then
 perform ml_p4g0.need(jsonb_typeof(cmd->'choice')='number' and (cmd->>'choice')::numeric=trunc((cmd->>'choice')::numeric) and (cmd->>'choice')::bigint>0,'选择编号必须为正整数');
 perform ml_p4g0.need(not (cmd ? 'accept') or jsonb_typeof(cmd->'accept')='boolean','发动选项必须为布尔值');perform ml_p4g0.need(not (cmd ? 'card') or jsonb_typeof(cmd->'card') in ('string','null'),'响应牌输入无效');perform ml_p4g0.need(not (cmd ? 'cell') or jsonb_typeof(cmd->'cell') in ('string','null'),'传送格输入无效');
 perform ml_p4g0.need(not (cmd ? 'cards') or jsonb_typeof(cmd->'cards')='array' and not exists(select 1 from ml_p4g0.arr(cmd->'cards') x where jsonb_typeof(x)<>'string'),'弃牌必须为实体牌数组');
 perform ml_p4g0.need((not (cmd ? 'target') or jsonb_typeof(cmd->'target')='number' and (cmd->>'target')::numeric=trunc((cmd->>'target')::numeric) and (cmd->>'target')::int between 0 and jsonb_array_length(previous->'players')-1) and (not (cmd ? 'action') or (cmd->>'action' in ('draw','steal') or previous->>'version' in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') and cmd->>'action'='ap')),'技能选择输入无效');end if;
 perform ml_p4g0.need(at>=(s->>'time')::double precision and at<'Infinity'::double precision,'时钟必须单调');perform ml_p4g0.need(cmd->'revision'=s->'revision','命令版本过期');perform ml_p4g0.need(jsonb_typeof(cmd->'id')='string' and length(cmd->>'id')>0 and not (s->'seen' ? (cmd->>'id')),'重复命令');perform ml_p4g0.need(s->>'phase'<>'over','对局已经结束');
 if ml_p4g0.p3e_enabled(s) and s->'choice'='null'::jsonb and typ not in ('choose','tick') then s:=jsonb_set(s,'{stage3,e,current}',to_jsonb('revision'||(s->>'revision')));end if;
 if typ='tick' then while s->>'phase'<>'over' loop deadline:=coalesce((s#>>'{choice,deadline}')::double precision,(s#>>'{clock,since}')::double precision+(s#>>'{clock,remaining}')::double precision);exit when deadline is null or deadline>at;exit when guard>=999;guard:=guard+1;s:=ml_p4g0.expire(s,deadline);changed:=true;end loop;if not changed then return jsonb_build_object('state',previous,'ok',true);end if;
 else perform ml_p4g0.need(not (case when s->'choice'<>'null'::jsonb then at>=(s#>>'{choice,deadline}')::double precision else s#>'{clock,since}'<>'null'::jsonb and ml_p4g0.budget(s,at)=0 end),'命令已超时，请先处理时钟事件');
 if typ='choose' then perform ml_p4g0.need(s->'choice'<>'null'::jsonb,'当前没有选择窗口');s:=ml_p4g0.choose(s,cmd,at);
 elsif previous->>'version' in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') and typ='play' and split_part(cmd->>'card','#',1)='basic-017' then s:=ml_p4g0.stage4_reserve_interrupt(s,cmd);
  elsif previous->>'version' in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') and typ='skill' and cmd->>'kind'='terrain' then s:=ml_p4g0.stage3_skill(s,cmd,at);
  elsif previous->>'version' in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') and typ='skill' and cmd->>'kind'='quote-cost' and s#>>'{choice,kind}'='card-counter' and s#>'{choice,actor}'=cmd->'actor' then s:=ml_p4g0.stage4_quote(s,a,cmd->>'card');
  else p:=s->'players'->a;perform ml_p4g0.need(a=(s->>'active')::int and (p->>'hp')::numeric>0,'只有当前存活行动者可操作');perform ml_p4g0.need(s->'choice'='null'::jsonb,'请先完成当前选择');perform ml_p4g0.need(s->>'version' not in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') or ml_p4g0.stage4_on_board(s,a) or typ='end','离场期间只能结束行动');
 if typ='step' then perform ml_p4g0.need(s->>'phase'='moving' and s->'movement'<>'null'::jsonb,'尚未开始移动');perform ml_p4g0.need(jsonb_array_length(cmd->'path')>0,'移动路径不能为空');s:=ml_p4g0.classic_walk(s,cmd->'path',at);
 elsif typ='stop' then perform ml_p4g0.need(s->'movement'<>'null'::jsonb,'尚未开始移动');perform ml_p4g0.need(not ml_p4g0.occupied(s,p->>'cell',a),'不能停在占用格');s:=ml_p4g0.settle_movement(s);s:=s||jsonb_build_object('movement',null,'phase','action');s:=ml_p4g0.emit(s,'move','主动结束移动，未用额度作废');
 elsif typ='end' then perform ml_p4g0.need(s->'movement'='null'::jsonb or not ml_p4g0.occupied(s,p->>'cell',a),'不能在占用格结束行动，请先离开');s:=ml_p4g0.end_turn(s,at);
 else perform ml_p4g0.need(s->>'phase'='action','请先完成移动');
 if typ='location' then cell:=cmd->>'cell';perform ml_p4g0.need(ml_p4g0.stage3_locations(s,a,cmd->>'kind') ? cell,'地点传送当前不可用或落点不合法');if cmd->>'kind'='ship' then s:=jsonb_set(s,'{classic,shipUsed}',(s#>'{classic,shipUsed}')||jsonb_build_array(a));else s:=ml_p4g0.p3d_pay(s,a,(s#>>array['players',a::text,'ap'])::int);end if;s:=ml_p4g0.stage3_relocate(s,a,cell,true,true,'teleport');s:=jsonb_set(s,'{queue}',(s->'queue')||(s->'_relocationTasks'));s:=s-'_relocationTasks';s:=ml_p4g0.emit(s,'teleport',ml_p4g0.name(s,a)||' '||case when cmd->>'kind'='ship' then '飞船' else '通校' end||'至'||cell);
 elsif typ='move' then if ml_p4g0.p3h_leap_role(s,a) then s:=ml_p4g0.p3h_leap_move(s,cmd);elsif ml_p4g0.p3g_cube_face(s,a)=6 then s:=ml_p4g0.p3g_cube_move(s,cmd);else perform ml_p4g0.need(not(cmd ? 'cell'),'当前基础移动不接受传送落点');
 perform ml_p4g0.need(p->>'moved'='false' and coalesce(s#>>array['stage3','c','blocked',a::text],'false')<>'true','本个人回合已使用基础移动');perform ml_p4g0.need(not ml_p4g0.stage3_mount_blocked(s,a),'小白马：有坐骑者暂时不能主动位移');cost:=case when ml_p4g0.stage3_equipped(s,a,'basic-071') then 0 else ml_p4g0.stage3_fixed_cost(s,a,ml_p4g0.stage4_location_move_cost(s,a)) end;perform ml_p4g0.need((p->>'ap')::int>=cost,'移动需要1AP');
 if ml_p4g0.p3g_enabled(s) then s:=jsonb_set(s,array['players',a::text,'moved'],'true');end if;s:=ml_p4g0.p3c_move(s,a,cost);if s->>'_cMoveFailed'='true' then s:=s-'_cMoveFailed';else s:=s-'_cMoveFailed';
 if p->>'character'='character-040' then perform ml_p4g0.need(cmd ? 'direction','请先声明移动方向');s:=ml_p4g0.p3g_owned_die(s,'西帝汶方向',a);direction:=ml_p4g0.stage3_west_direction(cmd->>'direction',(s->>'_roll')::int);s:=s-'_roll';end if;
 s:=ml_p4g0.p3g_owned_die(s,'基础移动',a);roll:=(s->>'_roll')::int;s:=s-'_roll';if ml_p4g0.p3f_enabled(s) and p->>'character'='character-036' then s:=jsonb_set(s,array['stage3','f','dry','move'||(s->>'revision')||':'||a],to_jsonb(roll=6));end if;steps:=case when s#>>array['stage3','doubleMove',a::text]='true' and ml_p4g0.stage3_equipped(s,a,'basic-066') then roll else ceil(roll::numeric/2)::int end;s:=jsonb_set(s,array['stage3','basicUsed',a::text],to_jsonb((s#>>array['stage3','basicUsed',a::text])::int+1));s:=jsonb_set(s,array['players',a::text,'moved'],to_jsonb((s#>>array['stage3','basicUsed',a::text])::int>=case when s#>>array['stage3','doubleMove',a::text]='true' then 2 else 1 end));
 s:=s||jsonb_build_object('movement',jsonb_build_object('remaining',steps,'lastEmpty',p->'cell','origin',p->'cell','path',jsonb_build_array(p->'cell'),'costDue',cost>0,'carry',ml_p4g0.stage3_carry_candidates(s,a,p->>'cell'))||case when direction is null then '{}'::jsonb else jsonb_build_object('direction',direction) end,'phase','moving');if s->>'version' in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then s:=jsonb_set(s,'{movement,gearRoot}',s->'revision');end if;if ml_p4g0.p3g_enabled(s) and p->>'character'='character-049' and roll=6 and ml_p4g0.p3h_active_allowed(s,a) then s:=jsonb_set(s,'{movement,haki}','[]');end if;s:=ml_p4g0.emit(s,'cost',ml_p4g0.name(s,a)||case when cost=0 then ' 免费移动' else ' 移动结束扣费' end||'，获得'||steps||'步');
 end if;
 end if;elsif typ='course' then s:=ml_p4g0.p4d_course(s,cmd,at);elsif typ='skill' then s:=ml_p4g0.stage3_skill(s,cmd,at);
 elsif typ='play' then s:=ml_p4g0.stage3_play(s,cmd,at);else raise exception '未知命令';end if;end if;end if;end if;
 s:=ml_p4g0.pump(s,at);s:=s||jsonb_build_object('seen',(s->'seen')||jsonb_build_array(cmd->'id'),'revision',(s->>'revision')::int+1,'time',at);perform ml_p4g0.validate(s);return jsonb_build_object('state',s,'ok',true);
 exception when sqlstate 'P3G01' then raise;when others then return jsonb_build_object('state',previous,'ok',false,'error',sqlerrm);
end $$;

create or replace function ml_p4g0.p3g_dispatch_step(previous jsonb,cmd jsonb,at double precision) returns jsonb language plpgsql volatile set search_path=pg_catalog,ml_private as $$declare flow jsonb:=previous#>'{stage3,g,dice}';s jsonb;v jsonb;c jsonb:=previous->'choice';pending jsonb;w jsonb;step jsonb;events jsonb;timeout boolean;choice_at double precision;a integer;option text;begin
 if flow is null then
  v:=ml_p4g0.p3g_execute(jsonb_build_object('kind','command','base',previous,'command',cmd,'at',at),'[]','[]',at);
  if v->>'ok'<>'true' then return jsonb_build_object('state',previous,'ok',false,'error',v->'error');end if;
  s:=v->'state';if s#>'{stage3,g,dice}' is not null then s:=s||jsonb_build_object('seen',(previous->'seen')||jsonb_build_array(cmd->'id'),'revision',(previous->>'revision')::int+1,'time',at);v:=jsonb_set(v,'{state}',s);end if;return v;
 end if;
 perform ml_p4g0.need(jsonb_typeof(cmd)='object' and jsonb_typeof(cmd->'id')='string' and length(cmd->>'id')>0 and not(previous->'seen' ? (cmd->>'id')),'重复命令');
 perform ml_p4g0.need(cmd->'revision'=previous->'revision','命令版本过期');
 perform ml_p4g0.need(jsonb_typeof(cmd->'actor')='number' and (cmd->>'actor')::numeric=trunc((cmd->>'actor')::numeric) and (cmd->>'actor')::numeric between 0 and jsonb_array_length(previous->'players')-1,'座位/命令版本必须为有效整数');a:=(cmd->>'actor')::int;
 perform ml_p4g0.need(at is not null and at not in ('NaN'::double precision,'Infinity'::double precision,'-Infinity'::double precision) and at>=(previous->>'time')::double precision,'时钟必须单调');
 if coalesce(cmd->>'type','') not in ('choose','tick') then
  perform ml_p4g0.need(at<(c->>'deadline')::double precision,'命令已超时，请先处理时钟事件');s:=ml_p4g0.p3g_side_intent(previous,cmd,at,false);perform ml_p4g0.need(s->>'_gSideHandled'='true','请先完成改骰选择');s:=s-'_gSideHandled';
  s:=jsonb_set(s,'{stage3,g,dice,waiting,intents}',coalesce(s#>'{stage3,g,dice,waiting,intents}','[]')||jsonb_build_array(jsonb_build_object('command',cmd,'at',at)));s:=s||jsonb_build_object('seen',(s->'seen')||jsonb_build_array(cmd->'id'),'revision',(s->>'revision')::int+1,'time',at);return jsonb_build_object('state',s,'ok',true);
 end if;
 if cmd->>'type'='tick' and at<(c->>'deadline')::double precision then return jsonb_build_object('state',previous,'ok',true);end if;
 timeout:=cmd->>'type'='tick';choice_at:=case when timeout then (c->>'deadline')::double precision else at end;
 if not timeout then
  perform ml_p4g0.need(at<(c->>'deadline')::double precision,'命令已超时，请先处理时钟事件');perform ml_p4g0.need(cmd->'choice'=c->'id','选择窗口已过期');perform ml_p4g0.need(a=(c->>'actor')::int,'请交给待选择的座位操作');perform ml_p4g0.need(not(cmd ? 'accept') or jsonb_typeof(cmd->'accept')='boolean','发动选项必须为布尔值');
 end if;
 s:=previous;pending:=flow;w:=pending->'waiting';if ml_p4g0.p3h_enabled(s) then a:=(c->>'actor')::int;end if;
 if c->>'kind'='g-program' then
  if not timeout and cmd->>'accept'='true' then
   perform ml_p4g0.need(w->'programmer'=c->'actor' and ml_p4g0.p3h_active_allowed(s,a) and ml_p4g0.stage4_on_board(s,a) and s#>>array['stage3','g','programUsed',a::text]='false','编程次数或来源无效');
   s:=jsonb_set(s,array['stage3','g','programUsed',a::text],'true');w:=w||jsonb_build_object('programmed',true);
   s:=jsonb_set(s,'{random,_gTrace}',jsonb_build_object('index',jsonb_array_length(pending->'random'),'entries',pending->'random'));s:=ml_p4g0.p3g_raw_die(s);w:=w||jsonb_build_object('value',s->'_roll','reroll',s->'_roll');pending:=jsonb_set(pending,'{random}',s#>'{random,_gTrace,entries}');s:=(s-'_roll')#-'{random,_gTrace}';s:=ml_p4g0.emit(s,'dice','编程：d6 = '||(w->>'value'),w->'value');
  end if;
  if timeout then s:=ml_p4g0.emit(s,'timeout','S'||((c->>'actor')::int+1)||' 编程选择超时');end if;
  if ml_p4g0.p3h_can_reroll(s,(w->>'owner')::int) then return ml_p4g0.p3h_window(s,pending,w,'h-reroll',(w->>'owner')::int,choice_at,at,cmd);end if;if w->'owner'<>'null'::jsonb and ml_p4g0.p3h_active_allowed(s,(w->>'owner')::int) and ml_p4g0.stage4_on_board(s,(w->>'owner')::int) and s#>>array['players',w->>'owner','character']='character-042' then
   pending:=jsonb_set(pending,'{waiting}',w);s:=jsonb_set(s,'{stage3,g,dice}',pending);s:=ml_p4g0.select_choice(s,'g-math',(w->>'owner')::int,choice_at,jsonb_build_object('data',jsonb_build_object('owner',w->'owner','reason',w->'reason','value',w->'value')));s:=s||jsonb_build_object('seen',(s->'seen')||jsonb_build_array(cmd->'id'),'revision',(s->>'revision')::int+1,'time',at);return jsonb_build_object('state',s,'ok',true);
  end if;
 elsif c->>'kind'='h-reroll' then
  perform ml_p4g0.need(ml_p4g0.p3h_can_reroll(s,(w->>'owner')::int) and w->'owner'=c->'actor','狂叫次数或来源无效');
  if not timeout and cmd->>'accept'='true' then s:=jsonb_set(s,array['stage3','h','rerollRoots',w#>>'{h,root}'],'true');w:=jsonb_set(w,'{h,rolled}','true');s:=jsonb_set(s,'{random,_gTrace}',jsonb_build_object('index',jsonb_array_length(pending->'random'),'entries',pending->'random'));s:=ml_p4g0.p3g_raw_die(s);w:=jsonb_set(w,'{value}',s->'_roll');w:=jsonb_set(w,'{h,reroll}',s->'_roll');pending:=jsonb_set(pending,'{random}',s#>'{random,_gTrace,entries}');s:=(s-'_roll')#-'{random,_gTrace}';s:=ml_p4g0.emit(s,'dice','狂叫：d6 = '||(w->>'value'),w->'value');end if;
  if timeout then s:=ml_p4g0.emit(s,'timeout','S'||(a+1)||' 狂叫选择超时');end if;
 elsif c->>'kind'='h-six' then
  perform ml_p4g0.need(w#>'{h,sixActor}'=c->'actor' and ml_p4g0.p3h_six_actor(s,(w->>'owner')::int,(w->>'value')::int)=a,'6技能来源或最终点数无效');
  if not timeout and cmd->>'accept'='true' then w:=jsonb_set(w,'{h,draw}','true');s:=jsonb_set(s,'{random,_gTrace}',jsonb_build_object('index',jsonb_array_length(pending->'random'),'entries',pending->'random'));s:=ml_p4g0.draw(s,a,2);pending:=jsonb_set(pending,'{random}',s#>'{random,_gTrace,entries}');s:=s#-'{random,_gTrace}';s:=ml_p4g0.emit(s,'skill','S'||(a+1)||' 6：最终点数6，免费摸2');end if;
  if timeout then s:=ml_p4g0.emit(s,'timeout','S'||(a+1)||' 6选择超时');end if;
 else
  perform ml_p4g0.need(c->>'kind'='g-math' and w->'owner'=c->'actor' and ml_p4g0.p3h_active_allowed(s,a),'不是当前数学天才窗口');
  if not timeout and cmd ? 'option' then
   perform ml_p4g0.need(jsonb_typeof(cmd->'option')='string' and cmd->>'option' ~ '^[1-6]$','数学天才点数须1—6');option:=cmd->>'option';w:=jsonb_set(w,'{value}',to_jsonb(option::int));s:=ml_p4g0.emit(s,'skill','S'||((c->>'actor')::int+1)||' 数学天才：最终点数'||option);
  end if;
  if timeout then s:=ml_p4g0.emit(s,'timeout','S'||((c->>'actor')::int+1)||' 数学天才选择超时');end if;
 end if;
 if c->>'kind'<>'h-six' and ml_p4g0.p3h_six_actor(s,(w->>'owner')::int,(w->>'value')::int) is not null then a:=ml_p4g0.p3h_six_actor(s,(w->>'owner')::int,(w->>'value')::int);w:=jsonb_set(w,'{h,sixActor}',to_jsonb(a));return ml_p4g0.p3h_window(s,pending,w,'h-six',a,choice_at,at,cmd);end if;select coalesce(jsonb_agg(ev order by n),'[]') into events from jsonb_array_elements(s->'events') with ordinality q(ev,n) where n>(w->>'eventStart')::int;
 step:=(w-'value'-'eventStart')||jsonb_build_object('final',w->'value','events',events,'choiceSerial',s->'choiceSerial','remaining',s#>'{clock,remaining}','at',choice_at);
 v:=ml_p4g0.p3g_execute(pending->'driver',(pending->'steps')||jsonb_build_array(step),pending->'random',choice_at);if v->>'ok'<>'true' then return jsonb_build_object('state',previous,'ok',false,'error',v->'error');end if;
 s:=v->'state';s:=s||jsonb_build_object('seen',(previous->'seen')||jsonb_build_array(cmd->'id'),'revision',(previous->>'revision')::int+1,'time',at);return jsonb_set(v,'{state}',s);
 exception when others then return jsonb_build_object('state',previous,'ok',false,'error',sqlerrm);end $$;

create or replace function ml_p4g0.stage4_create_draft(mode text,random_state jsonb,at double precision, n integer) returns jsonb language plpgsql volatile set search_path=pg_catalog,ml_private as $$ declare s jsonb:=jsonb_build_object('random',random_state);firstn integer;pair jsonb;teams jsonb:='[]';pools jsonb:='{}';ids jsonb:=ml_p4g0.runtime_data('web-v0.1.25','characterIds');pool jsonb;family text;a integer;begin
 perform ml_p4g0.need(mode='ffa' and n in (2,3),'小房间只支持普通各自为战');
 s:=ml_p4g0.int(s,n);firstn:=(s->>'_int')::int;s:=s-'_int';s:=ml_p4g0.shuffle(s,ml_private.friends_ffa_seats(n));pair:=jsonb_build_array(s->'_shuffle'->0,s->'_shuffle'->1);s:=s-'_shuffle';
 for a in 0..n-1 loop family:=case when mode='team' then case when pair @> jsonb_build_array(a) then '机械猴子' else '帝汶家族' end else 'S'||(a+1) end;teams:=teams||jsonb_build_array(family);end loop;
 for family in select distinct x#>>'{}' from ml_p4g0.arr(teams) x loop
 select jsonb_agg(id order by ord) into pool from jsonb_array_elements(ids) with ordinality q(id,ord) where mode='ffa' or ml_p4g0.runtime_data('web-v0.1.25','characters')#>>array[id#>>'{}','faction'] in (family,'中立');pools:=jsonb_set(pools,array[family],pool);end loop;
 return ml_p4g0.create_draft(jsonb_build_object('mode',mode,'order',(select jsonb_agg((firstn+i)%n order by i) from generate_series(0,n-1) i),'teams',teams,'pools',pools,'random',s->'random','catalogVersion','web-v0.1.25'),at);
end $$;

create or replace function ml_p4g0.stage3_complete_draft(r ml_private.rooms,at bigint) returns ml_private.rooms language plpgsql volatile set search_path=pg_catalog,ml_private as $$ declare setup jsonb;start_at double precision;teams jsonb;begin
 if r.status<>'drafting' or r.draft->>'status'<>'complete' then return r;end if;
 start_at:=(r.draft#>>'{events,-1,at}')::double precision;
 select jsonb_agg(to_jsonb(case when x#>>'{}'='机械猴子' then 'A' else 'B' end) order by ord) into teams from jsonb_array_elements(r.draft->'teams') with ordinality q(x,ord);
 setup:=jsonb_build_object('mode',r.mode,'ruleVersion',case when r.draft->>'catalogVersion' in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.25') then r.draft->>'catalogVersion' else 'web-v0.1.6' end,'seed',r.draft#>'{random,seed}','seats',ml_private.friends_ffa_seats(jsonb_array_length(r.draft->'order')),'characters',r.draft->'selected','first',r.draft#>'{order,0}','secure',coalesce(r.draft#>'{random,secure}','false'),'dice',r.draft#>'{random,dice}','bombs',r.draft#>'{random,bombs}','reshuffles',r.draft#>'{random,reshuffles}','sortedReshuffles',r.draft#>'{random,sortedReshuffles}');
 setup:=setup||jsonb_build_object('courses',r.draft#>'{courses,selected}');if r.mode='team' then setup:=setup||jsonb_build_object('teams',teams);end if;
 r.game:=ml_p4g0.create_game(setup,start_at);r.status:='playing';r.revision:=r.revision+1;r.updated_at:=at;return r;
end $$;

create or replace function ml_p4g0.p4a_initialize(s jsonb,courses jsonb) returns jsonb language plpgsql immutable set search_path=pg_catalog,ml_private as $$declare a integer;begin courses:=coalesce(courses,ml_private.friends_ffa_nulls(jsonb_array_length(s->'players')));perform ml_p4g0.need(jsonb_typeof(courses)='array' and jsonb_array_length(courses)=jsonb_array_length(s->'players') and not exists(select 1 from jsonb_array_elements(courses) c where c<>'null'::jsonb and c#>>'{}' not in ('course-001','course-002','course-003','course-004','course-005','course-006','course-007','course-008')),'课程开局选择无效');s:=s||jsonb_build_object('p4',jsonb_build_object('courses',courses,'applied','[false,false,false,false]'::jsonb,'executeReadyAt','[0,0,0,0]'::jsonb));s:=jsonb_set(s,'{p4,b}',jsonb_build_object('rageUntil','[0,0,0,0]'::jsonb,'militaryUntil','[0,0,0,0]'::jsonb,'rageReadyAt','[0,0,0,0]'::jsonb,'militaryReadyAt','[0,0,0,0]'::jsonb));s:=jsonb_set(s,'{p4,c}',jsonb_build_object('runReadyAt','[0,0,0,0]'::jsonb,'medicineReadyAt','[0,0,0,0]'::jsonb,'pendingKills','[null,null,null,null]'::jsonb,'environmentPrepared',false,'rescueTarget',null,'rescue',null,'cards','{}'::jsonb));s:=jsonb_set(s,'{p4,d}',jsonb_build_object('commuteUsedAt','[-1,-1,-1,-1]'::jsonb,'bathReadyAt','[0,0,0,0]'::jsonb,'washThroughSerial','[0,0,0,0]'::jsonb,'consents','{}'::jsonb,'pendingConsent',null));for a in 0..(jsonb_array_length(s->'players')-1) loop s:=ml_p4g0.p4a_restore(s,a);end loop;return s;end$$;

create or replace function ml_p4g0.p4a_valid(s jsonb) returns boolean language plpgsql immutable set search_path=pg_catalog,ml_private as $$declare p jsonb:=s->'p4';a integer;v jsonb;begin
 if not ml_p4g0.p4d_valid(s) then return false;end if;if not ml_p4g0.p4c_valid(s) then return false;end if;if not ml_p4g0.p4b_valid(s) then return false;end if;if jsonb_typeof(p)<>'object' or p is null then return false;end if;
 if jsonb_array_length(p->'courses')<>jsonb_array_length(s->'players') or jsonb_array_length(p->'applied')<>4 or jsonb_array_length(p->'executeReadyAt')<>4 then return false;end if;
 for a in 0..(jsonb_array_length(s->'players')-1) loop for v in select value from jsonb_each(s->'players'->a) where key in ('hp','maxHp','shield') loop if jsonb_typeof(v)<>'number' or (v#>>'{}')::numeric<0 or (v#>>'{}')::numeric*2<>trunc((v#>>'{}')::numeric*2) or (v#>>'{}')::numeric*2>9007199254740991 then return false;end if;end loop;v:=p->'courses'->a;if v<>'null'::jsonb and v#>>'{}' not in ('course-001','course-002','course-003','course-004','course-005','course-006','course-007','course-008') then return false;end if;if p->'applied'->a<>to_jsonb(ml_p4g0.p4a_merit(s,a)) then return false;end if;v:=p->'executeReadyAt'->a;if jsonb_typeof(v)<>'number' or (v#>>'{}')::numeric<0 or (v#>>'{}')::numeric<>trunc((v#>>'{}')::numeric) then return false;end if;end loop;return true;exception when others then return false;end$$;

create or replace function ml_p4g0.p4a_public_base(s jsonb,viewer integer) returns jsonb language sql stable set search_path=pg_catalog,ml_private as $$select jsonb_build_object('courses',s#>'{p4,courses}','executeRemaining',(select jsonb_agg(greatest(0,(s#>>array['p4','executeReadyAt',a::text])::int-(s#>>array['stage3','starts',a::text])::int) order by a) from generate_series(0,jsonb_array_length(s->'players')-1) a),'handLimits',(select jsonb_agg(ml_p4g0.p4a_hand_limit(s,a) order by a) from generate_series(0,jsonb_array_length(s->'players')-1) a),'apBonuses',(select jsonb_agg(ml_p4g0.p4a_bonus(s,a) order by a) from generate_series(0,jsonb_array_length(s->'players')-1) a),'action',case when viewer between 0 and 3 then ml_p4g0.p4a_actions(s,viewer) else null end)$$;

create or replace function ml_p4g0.p4b_public_base(s jsonb,viewer integer) returns jsonb language sql stable set search_path=pg_catalog,ml_private as $$select ml_p4g0.p4a_public_base(s,viewer)||jsonb_build_object('rageActive',(select jsonb_agg(ml_p4g0.p4b_active(s,a,'rage') order by a) from generate_series(0,jsonb_array_length(s->'players')-1) a),'militaryActive',(select jsonb_agg(ml_p4g0.p4b_active(s,a,'military') order by a) from generate_series(0,jsonb_array_length(s->'players')-1) a),'rageRemaining',(select jsonb_agg(greatest(0,(s#>>array['p4','b','rageReadyAt',a::text])::int-(s#>>array['stage3','starts',a::text])::int) order by a) from generate_series(0,jsonb_array_length(s->'players')-1) a),'militaryRemaining',(select jsonb_agg(greatest(0,(s#>>array['p4','b','militaryReadyAt',a::text])::int-(s#>>array['stage3','starts',a::text])::int) order by a) from generate_series(0,jsonb_array_length(s->'players')-1) a))$$;

create or replace function ml_p4g0.p4c_public_base(s jsonb,viewer integer) returns jsonb language sql stable as $$select ml_p4g0.p4b_public_base(s,viewer)||jsonb_build_object('runRemaining',(select jsonb_agg(greatest(0,(s#>>array['p4','c','runReadyAt',a::text])::int-(s#>>array['stage3','starts',a::text])::int) order by a) from generate_series(0,jsonb_array_length(s->'players')-1) a),'medicineRemaining',(select jsonb_agg(greatest(0,(s#>>array['p4','c','medicineReadyAt',a::text])::int-(s#>>array['stage3','starts',a::text])::int) order by a) from generate_series(0,jsonb_array_length(s->'players')-1) a),'dying',s#>'{p4,c,rescue,target}')$$;

create or replace function ml_p4g0.p4a_public(s jsonb,viewer integer) returns jsonb language sql stable as $$select ml_p4g0.p4c_public_base(s,viewer)||jsonb_build_object('commuteUsed',(select jsonb_agg((s#>>array['p4','d','commuteUsedAt',a::text])::int=(s#>>array['stage3','starts',a::text])::int order by a) from generate_series(0,jsonb_array_length(s->'players')-1) a),'bathRemaining',(select jsonb_agg(greatest(0,(s#>>array['p4','d','bathReadyAt',a::text])::int-(s#>>array['stage3','starts',a::text])::int) order by a) from generate_series(0,jsonb_array_length(s->'players')-1) a))$$;

create or replace function ml_private.friends_ffa_room_v1(p_request jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,ml_private as $$
declare at bigint:=ml_private.now_ms(); op text:=p_request->>'op'; token text:=p_request->>'token'; hash text; req_id text:=p_request->>'requestId'; payload jsonb:=p_request-'token'-'epoch'; r ml_private.rooms; before_r ml_private.rooms; prior ml_private.intakes; receipt ml_private.receipts; a integer; m jsonb; mid uuid; pname text:=btrim(p_request->>'name'); keyname text; next_code text; attempt integer; found_room boolean:=false; outcome jsonb; reply jsonb; command jsonb; res jsonb; changed boolean:=false;
begin
 perform ml_private.need(jsonb_typeof(p_request)='object' and octet_length(p_request::text)<=16384,'请求格式无效或过大');
 perform ml_private.need(jsonb_typeof(p_request->'op')='string' and jsonb_typeof(p_request->'token')='string' and jsonb_typeof(p_request->'name')='string','身份字段必须为字符串');
 perform ml_private.need(op in ('create','join','resume','view','heartbeat','offline','ready','mode','configure-gods','start','leave','game','draft-pick'),'未知房间操作');
 if p_request ? 'playerCount' then
  perform ml_private.need(op='create' and jsonb_typeof(p_request->'playerCount')='number' and p_request->>'playerCount' in ('2','3','4'),'建房人数只能选2、3或4人');
 end if;
 if op='configure-gods' then
  perform ml_private.need(jsonb_typeof(p_request->'enabled')='boolean' and not exists(
   select 1 from jsonb_object_keys(p_request) k where k not in ('op','token','name','roomId','epoch','requestId','roomRevision','enabled')
  ),'神牌模式请求无效');
 else
  perform ml_private.need(not exists(select 1 from jsonb_object_keys(p_request) k where k not in ('op','token','requestId','name','playerCount','code','roomId','epoch','ready','mode','roomRevision','matchId','revision','intent','offer','character')),'请求含不允许的字段');
 end if;
 perform ml_private.need(token ~ '^[a-f0-9]{64}$','恢复凭据无效'); hash:=ml_private.token_hash(token);
 perform ml_private.need(length(pname) between 1 and 24 and pname !~ '[[:cntrl:]]','玩家名须为1至24个可见字符'); keyname:=lower(pname);
 if op in ('create','join','ready','mode','configure-gods','start','leave','game','draft-pick') then perform ml_private.need(jsonb_typeof(p_request->'requestId')='string' and req_id ~ '^[A-Za-z0-9_-]{1,100}$','请求编号无效'); end if;
 if op in ('create','join') then
  -- Serializes identical uncertain intake retries before assigning any seat/code.
  perform pg_advisory_xact_lock(('x'||substr(hash,1,16))::bit(64)::bigint);
  select * into prior from ml_private.intakes i where i.token_hash=hash and i.request_id=req_id;
  if found then
   perform ml_private.need(prior.payload=payload,'同一请求编号不能更换内容');
   select * into r from ml_private.rooms where id=prior.room_id for update;
   perform ml_private.need(r.status<>'closed','原房间已关闭，凭据已失效');
   for a in 0..jsonb_array_length(r.members)-1 loop if r.members->a->>'id'=prior.member_id::text then
    r:=ml_private.refresh_room(r,at); perform ml_private.save_room(r);
    perform ml_private.need(r.status<>'closed' and r.members->a->>'id'=prior.member_id::text,'原座位已释放');
    return jsonb_build_object('ok',true,'duplicate',true,'snapshot',ml_private.room_view(r,a,at));
   end if; end loop; raise exception '原座位已释放';
  end if;
  perform ml_private.throttle('intake:'||hash,at,30);
  if op='create' then
   perform ml_private.throttle('create:global',at,120);
   for attempt in 1..200 loop
    next_code:=lpad(ml_private.entropy(10000)::text,4,'0');
    begin
     insert into ml_private.rooms(code,created_at,updated_at,members) values(next_code,at,at,ml_private.friends_ffa_nulls(coalesce((p_request->>'playerCount')::int,4))) returning * into r; found_room:=true;
    exception when unique_violation then null; end;
    exit when found_room;
   end loop; perform ml_private.need(found_room,'可用房间码暂不足，请稍后重试'); a:=0;
  else
   perform ml_private.need(jsonb_typeof(p_request->'code')='string' and p_request->>'code' ~ '^[0-9]{4}$','房间码必须是4位数字');
   select * into r from ml_private.rooms where code=p_request->>'code' and status<>'closed' for update;
   perform ml_private.need(found,'房间不存在或已关闭'); r:=ml_private.refresh_room(r,at); perform ml_private.save_room(r);
   perform ml_private.need(r.status in ('lobby','finished'),'对局进行中，不能加入');
   perform ml_private.need(not exists(select 1 from ml_private.arr(r.members) x where x->>'key'=keyname),'该房间已有同名玩家，请使用原凭据恢复或换名');
   a:=null; for attempt in 0..jsonb_array_length(r.members)-1 loop if r.members->attempt='null'::jsonb then a:=attempt; exit; end if; end loop; perform ml_private.need(a is not null,'房间已满');
  end if;
  mid:=gen_random_uuid(); m:=jsonb_build_object('id',mid,'seat',a,'name',pname,'key',keyname,'tokenHash',hash,'ready',false,'lastSeen',at,'offlineSince',null,'joinedAt',at,'epoch',1);
  r.members:=jsonb_set(ml_private.clear_ready(r.members),array[a::text],m); r.host:=coalesce(r.host,mid); r.empty_since:=null; r.revision:=r.revision+1; r.updated_at:=at; perform ml_private.save_room(r);
  insert into ml_private.intakes values(hash,req_id,payload,r.id,mid,at);
  return jsonb_build_object('ok',true,'snapshot',ml_private.room_view(r,a,at));
 end if;
 perform ml_private.need(jsonb_typeof(p_request->'roomId')='string' and p_request->>'roomId' ~ '^[a-f0-9-]{36}$','房间身份无效');
 select * into r from ml_private.rooms where id=(p_request->>'roomId')::uuid for update;
 perform ml_private.need(found and r.status<>'closed','房间不存在或已关闭');
 r:=ml_private.refresh_room(r,at);
 a:=null; for attempt in 0..jsonb_array_length(r.members)-1 loop m:=r.members->attempt; if m->>'tokenHash'=hash and m->>'key'=keyname then a:=attempt; exit; end if; end loop;
 if a is null then
  perform ml_private.save_room(r);
  if op='leave' then
   select q.* into receipt from ml_private.receipts q join ml_private.intakes i on i.room_id=q.room_id and i.member_id=q.member_id where i.token_hash=hash and q.room_id=r.id and q.request_id=req_id limit 1;
   if found and receipt.payload=payload and receipt.outcome->>'left'='true' then return receipt.outcome||jsonb_build_object('duplicate',true); end if;
  end if;
  return jsonb_build_object('ok',false,'error','恢复凭据或玩家名不匹配，座位可能已释放');
 end if;
 m:=r.members->a; mid:=(m->>'id')::uuid;
 perform ml_private.throttle('member:'||mid,at,240);
 if op='resume' then m:=m||jsonb_build_object('epoch',(m->>'epoch')::bigint+1); else perform ml_private.need(jsonb_typeof(p_request->'epoch')='number' and p_request->'epoch'=m->'epoch','连接已被新页面接管，请停止重连'); end if;
 if op='offline' then m:=m||jsonb_build_object('offlineSince',at); if r.status in ('lobby','finished') then m:=m||jsonb_build_object('ready',false); r.revision:=r.revision+1; end if;
 else m:=m||jsonb_build_object('lastSeen',at,'offlineSince',null); end if;
 r.members:=jsonb_set(r.members,array[a::text],m);
 if op in ('resume','view','heartbeat','offline') then perform ml_private.save_room(r);
  if op='view' and r.status='playing' and r.game->>'version' in ('web-v0.1.25','web-v0.1.29')
     and p_request->'roomRevision'=to_jsonb(r.revision) and p_request->>'matchId'=r.match_id::text
     and p_request->'revision'=r.game->'revision' then
   r.game:=null;
   return jsonb_build_object('ok',true,'reuseGame',true,'snapshot',ml_private.room_view(r,a,at));
  end if; return jsonb_build_object('ok',true,'snapshot',ml_private.room_view(r,a,at)); end if;
 if op='configure-gods' then
  perform ml_private.need(r.host=mid and r.status='lobby','仅房主可在大厅配置神牌');
  perform ml_private.need(jsonb_typeof(p_request->'roomRevision')='number','房间版本无效');
 end if;
 select * into receipt from ml_private.receipts q where q.room_id=r.id and q.member_id=mid and q.request_id=req_id;
 if found then
  perform ml_private.save_room(r); if receipt.payload<>payload then return jsonb_build_object('ok',false,'error','同一请求编号不能更换内容','snapshot',ml_private.room_view(r,a,at)); end if;
  return receipt.outcome||jsonb_build_object('duplicate',true,'snapshot',ml_private.room_view(r,a,at));
 end if;
 -- Subtransaction catches rejected commands while preserving elapsed clock work.
 before_r:=r;
 begin
  if op in ('ready','mode','configure-gods','start','leave') then perform ml_private.need(jsonb_typeof(p_request->'roomRevision')='number' and p_request->'roomRevision'=to_jsonb(r.revision),'房间状态已更新，请查看后重试'); end if;
  if op='game' then
   perform ml_private.need(r.status='playing' and p_request->>'matchId'=r.match_id::text,'对局身份已过期');
   if r.game->>'version' in ('web-v0.1.26','web-v0.1.27','web-v0.1.28','web-v0.1.29') then
    perform ml_private.need(not exists(select 1 from jsonb_object_keys(p_request) k where k not in
     ('op','token','name','roomId','epoch','requestId','matchId','revision','intent')),'对局请求含额外字段');
   end if;
   command:=p_request->'intent'; perform ml_private.need(jsonb_typeof(command)='object' and command->>'type' in ('play','move','step','stop','end','choose','location','skill') or command->>'type'='course' and r.game->>'version' in ('web-v0.1.21','web-v0.1.22','web-v0.1.23','web-v0.1.24','web-v0.1.25','web-v0.1.26','web-v0.1.27','web-v0.1.28','web-v0.1.29'),'操作意图无效');
   perform ml_private.need(not exists(select 1 from jsonb_object_keys(command) k where k not in ('type','card','targets','path','choice','accept','cell','cards','kind','direction','as','replacement','target','action','x','region','take','item','copy','option','guess','northGroup') and not(k='replacements' and ml_private.p3g_enabled(r.game)) and not(r.game->>'version' in ('web-v0.1.28','web-v0.1.29') and (k='sixBA' and command->>'type' in ('play','choose') or k='highest' and command->>'type'='play' or k='waterOnly' and command->>'type'='move'))),'操作含不允许的字段');
   command:=command||jsonb_build_object('actor',a,'revision',p_request->'revision','id',r.match_id::text||':'||mid::text||':'||req_id);
   res:=ml_private.dispatch(r.game,command,at); perform ml_private.need((res->>'ok')::boolean,res->>'error'); r.game:=res->'state'; changed:=true;
   if r.game->>'phase'='over' then r.status:='finished'; r.members:=ml_private.clear_ready(r.members); insert into ml_private.archives values(r.match_id,r.id,r.game,at+86400000) on conflict do nothing; end if;
  elsif op='draft-pick' then
 perform ml_private.need(r.status='drafting' and p_request->>'matchId'=r.match_id::text,'选角对局身份已过期');
 if r.draft->>'catalogVersion' in ('web-v0.1.26','web-v0.1.27','web-v0.1.28','web-v0.1.29') then
    perform ml_private.need(not exists(select 1 from jsonb_object_keys(p_request) k where k not in
     ('op','token','name','roomId','epoch','requestId','matchId','revision','offer','character')),'选角请求含额外字段');
   end if;
   command:=jsonb_build_object('type','pick','actor',a,'revision',p_request->'revision','offer',p_request->'offer','character',p_request->'character','id',ml_private.token_hash(r.match_id::text||':'||mid::text||':'||req_id));
 res:=ml_private.dispatch_draft(r.draft,command,at);perform ml_private.need(res->>'ok'='true',res->>'error');r.draft:=res->'state';r:=ml_private.stage3_complete_draft(r,at);changed:=true;
 elsif op='ready' then
   perform ml_private.need(r.status in ('lobby','finished'),'对局进行中不能修改准备'); perform ml_private.need(jsonb_typeof(p_request->'ready')='boolean','准备状态无效'); r.members:=jsonb_set(r.members,array[a::text,'ready'],p_request->'ready'); changed:=true;
  elsif op='mode' then
   perform ml_private.need(r.host=mid and r.status in ('lobby','finished'),'只有房主可在开局前选择模式'); perform ml_private.need(p_request->>'mode' in ('ffa','team'),'模式无效'); perform ml_private.need(p_request->>'mode'='ffa' or jsonb_array_length(r.members)=4,'2对2需要四人房'); r.mode:=p_request->>'mode'; r.members:=ml_private.clear_ready(r.members); changed:=true;
  elsif op='configure-gods' then
   perform ml_private.need((p_request->>'enabled')::boolean=false or jsonb_array_length(r.members)=4,'神牌模式需要四人房');
   if ml_p4g1.g1_configured(r.id)<>(p_request->>'enabled')::boolean then
    if (p_request->>'enabled')::boolean then
     perform ml_p4g4.g4_require_catalog();
     insert into ml_private.p4g1_rooms(room_id) values(r.id);
    else
     delete from ml_private.p4g1_rooms where room_id=r.id;
    end if;
    r.members:=ml_private.clear_ready(r.members); changed:=true;
   end if;
  elsif op='start' then
   if ml_p4g1.g1_configured(r.id) then perform ml_p4g4.g4_require_catalog();else perform ml_p4g0.g0_require_off(false);end if;
   perform ml_private.need(not exists(select 1 from jsonb_object_keys(p_request) k where k not in ('op','token','name','roomId','epoch','requestId','roomRevision')),'开始请求含不允许的字段');
   perform ml_private.need(r.host=mid and r.status in ('lobby','finished'),'只有房主可开始新局');
   perform ml_private.need((select count(*) from ml_private.arr(r.members) x where ml_private.online(x,at) and (x->>'ready')::boolean)=jsonb_array_length(r.members),'需要房间满员、全员在线且准备');
   r.match_id:=gen_random_uuid();r.game:=null;r.draft:=case when ml_p4g1.g1_configured(r.id) then ml_p4g4.stage4_create_draft(r.mode,jsonb_build_object('seed',0,'dice','[]'::jsonb,'bombs','[]'::jsonb,'reshuffles','[]'::jsonb,'sortedReshuffles',false,'secure',true),at) when jsonb_array_length(r.members)<4 then ml_p4g0.stage4_create_draft(r.mode,jsonb_build_object('seed',0,'dice','[]'::jsonb,'bombs','[]'::jsonb,'reshuffles','[]'::jsonb,'sortedReshuffles',false,'secure',true),at,jsonb_array_length(r.members)) else ml_private.stage4_create_draft(r.mode,jsonb_build_object('seed',0,'dice','[]'::jsonb,'bombs','[]'::jsonb,'reshuffles','[]'::jsonb,'sortedReshuffles',false,'secure',true),at) end;r.status:='drafting';r.members:=ml_private.clear_ready(r.members);changed:=true;
  elsif op='leave' then
   perform ml_private.need(r.status in ('lobby','finished'),'进行中不释放座位；关闭页面后仍按原时限推进'); r.members:=jsonb_set(ml_private.clear_ready(r.members),array[a::text],'null'); r.revision:=r.revision+1; r.updated_at:=at; r:=ml_private.refresh_room(r,at); perform ml_private.save_room(r); reply:=jsonb_build_object('ok',true,'left',true); insert into ml_private.receipts values(r.id,mid,req_id,payload,reply,at); return reply;
  end if;
  if changed then r.revision:=r.revision+1; r.updated_at:=at; end if;
  outcome:=jsonb_build_object('ok',true,'appliedRevision',case when r.status='drafting' then r.draft->'revision' else r.game->'revision' end,'matchId',r.match_id);
 exception when others then r:=before_r; outcome:=jsonb_build_object('ok',false,'error',case when sqlstate='P0001' then sqlerrm else '操作未提交，服务暂不可用' end);
 end;
 perform ml_private.save_room(r); insert into ml_private.receipts values(r.id,mid,req_id,payload,outcome,at);
 return outcome||jsonb_build_object('snapshot',ml_private.room_view(r,a,at));
exception when others then return jsonb_build_object('ok',false,'error',case when sqlstate='P0001' then sqlerrm else '请求无效或服务暂不可用' end);
end $$;

create or replace function public.ml_room(p_request jsonb) returns jsonb language plpgsql security definer
set search_path=pg_catalog,ml_private as $$ declare r ml_private.rooms; at bigint:=ml_private.now_ms(); begin
 if p_request->>'op'='join' then
  perform ml_private.need(octet_length(p_request::text)<=16384,'请求过大');
  select * into r from ml_private.rooms where code=p_request->>'code' and status<>'closed' for update;
  if found then perform ml_private.need(not exists(select 1 from ml_private.spectators w where w.room_id=r.id and not ml_private.watch_expired(w,at) and w.keyname=lower(btrim(p_request->>'name'))),'玩家或观众中已有同名，请更换名字'); end if;
 end if;
 return ml_private.friends_ffa_snapshot(ml_private.friends_ffa_room_v1(p_request));
exception when others then return jsonb_build_object('ok',false,'error',case when sqlstate='P0001' then sqlerrm else '请求无效或服务暂不可用' end);
end $$;

create or replace function public.ml_watch(p_request jsonb) returns jsonb language plpgsql security definer
set search_path=pg_catalog,ml_private as $$
declare at bigint:=ml_private.now_ms(); op text:=p_request->>'op'; pname text:=btrim(p_request->>'name'); lname text:=lower(pname); hash text; req text:=p_request->>'requestId'; r ml_private.rooms; w ml_private.spectators; prior ml_private.watch_intakes; m jsonb; begin
 perform ml_private.need(jsonb_typeof(p_request)='object' and octet_length(p_request::text)<=16384,'观战请求无效或过大');
 perform ml_private.need(not exists(select 1 from jsonb_object_keys(p_request) k where k not in ('op','name','token','requestId','code','roomId','epoch')),'观战请求含不允许的字段');
 perform ml_private.need(op in ('join','resume','view','offline','leave'),'未知观战操作');
 perform ml_private.need(jsonb_typeof(p_request->'name')='string' and length(pname) between 1 and 24 and pname !~ '[[:cntrl:]]' and jsonb_typeof(p_request->'token')='string' and p_request->>'token' ~ '^[a-f0-9]{64}$','观战身份字段无效'); hash:=ml_private.token_hash(p_request->>'token');
 if op='join' then
  perform ml_private.need(jsonb_typeof(p_request->'code')='string' and p_request->>'code' ~ '^\d{4}$' and req ~ '^[A-Za-z0-9_-]{1,100}$','房间码或请求编号无效');
  perform pg_advisory_xact_lock(('x'||substr(hash,1,16))::bit(64)::bigint);
  select * into prior from ml_private.watch_intakes where token_hash=hash and request_id=req;
  if found then
   perform ml_private.need(prior.payload=p_request-'token','同一请求编号不能更换内容');
   select room.* into r from ml_private.rooms room join ml_private.spectators viewer on viewer.room_id=room.id where viewer.id=prior.spectator_id for update of room;
   select * into w from ml_private.spectators where id=prior.spectator_id;
   perform ml_private.need(not ml_private.watch_expired(w,at),'观战凭据已失效');
  else
   select * into r from ml_private.rooms where code=p_request->>'code' and status<>'closed' for update;
   perform ml_private.need(found,'房间不存在或已关闭'); r:=ml_private.refresh_room(r,at); perform ml_private.save_room(r); perform ml_private.need(r.status<>'closed','房间已关闭');
   update ml_private.spectators viewer set active=false where viewer.room_id=r.id and viewer.active and ml_private.watch_expired(viewer,at);
   perform ml_private.need(not exists(select 1 from ml_private.arr(r.members) member where member->>'key'=lname),'玩家或观众中已有同名，请更换名字');
   perform ml_private.need(not exists(select 1 from ml_private.spectators viewer where viewer.room_id=r.id and viewer.active and viewer.keyname=lname),'玩家或观众中已有同名，请更换名字');
   perform ml_private.need((select count(*) from ml_private.spectators where room_id=r.id and active)<32,'观众席已满（32人）');
   perform ml_private.throttle('watch-room:'||r.id,at,120); perform ml_private.throttle('watch-global',at,480);
   insert into ml_private.spectators(room_id,name,keyname,token_hash,last_seen,created_at) values(r.id,pname,lname,hash,at,at) returning * into w;
   insert into ml_private.watch_intakes values(hash,req,p_request-'token',w.id);
  end if;
 else
  select * into r from ml_private.rooms where id=(p_request->>'roomId')::uuid for update; perform ml_private.need(found,'房间不存在或已关闭');
  select * into w from ml_private.spectators viewer where viewer.room_id=r.id and viewer.token_hash=hash and viewer.keyname=lname;
  perform ml_private.need(found,'观战凭据或玩家名不匹配');
  if op='leave' then
   perform ml_private.need(r.status<>'closed','房间已关闭，观战凭据已失效');
   perform ml_private.need(req ~ '^[A-Za-z0-9_-]{1,100}$' and p_request->'epoch'=to_jsonb(w.epoch),'连接已被新页面接管');
   update ml_private.spectators set active=false where id=w.id; return jsonb_build_object('ok',true,'left',true);
  end if;
  perform ml_private.need(not ml_private.watch_expired(w,at),'观战凭据已失效');
  if op='resume' then w.epoch:=w.epoch+1; else perform ml_private.need(p_request->'epoch'=to_jsonb(w.epoch),'连接已被新页面接管，请停止重连'); end if;
 end if;
 r:=ml_private.refresh_room(r,at); perform ml_private.save_room(r); perform ml_private.need(r.status<>'closed','房间已关闭，观战凭据已失效');
 perform ml_private.throttle('watcher:'||w.id,at,240);
 if op='offline' then w.offline_since:=at; else w.last_seen:=at; w.offline_since:=null; end if;
 update ml_private.spectators set epoch=w.epoch,last_seen=w.last_seen,offline_since=w.offline_since where id=w.id;
 return ml_private.friends_ffa_snapshot(jsonb_build_object('ok',true,'snapshot',ml_private.watch_view(r,w,at)));
exception when others then return jsonb_build_object('ok',false,'error',case when sqlstate='P0001' then sqlerrm else '观战请求无效或服务暂不可用' end);
end $$;
revoke all on function ml_private.friends_ffa_seats(integer),ml_private.friends_ffa_nulls(integer),ml_private.friends_ffa_snapshot(jsonb),ml_private.friends_ffa_pending_cleanup(jsonb,integer),ml_private.friends_ffa_room_v1(jsonb),ml_p4g0.stage4_create_draft(text,jsonb,double precision,integer) from public,anon,authenticated;
commit;
