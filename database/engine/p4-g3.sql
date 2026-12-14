-- Private G3 authority. This candidate remains closed until independently accepted.
create or replace function ml_p4g3.g3_authority_complete() returns boolean
language sql immutable set search_path=pg_catalog as $$select true$$;

create or replace function ml_p4g3.g3_require_catalog() returns void
language plpgsql stable set search_path=pg_catalog as $$
begin
 perform ml_p4g3.need(public.ml_health() @> '{"ok":true,"p4G3Ready":true,"godDefinitions":12}'::jsonb,'G3神牌目录无效');
end$$;

create or replace function ml_p4g3.g3_initialize(s jsonb) returns jsonb
language sql immutable set search_path=pg_catalog as $$
 select jsonb_set(s,'{p4,g3}','{"flooded":false,"jerryBackdrop":false,"jerryUsed":[-1,-1,-1,-1],"octopusTurn":-1,"redirect":null,"dodgeFirst":[-1,-1,-1,-1],"barrage":[],"swingRoots":[]}')
$$;

create or replace function ml_p4g3.g3_projection(s jsonb) returns jsonb
language sql immutable set search_path=pg_catalog as $$
 select jsonb_build_object('flooded',s#>'{p4,g3,flooded}','jerryBackdrop',s#>'{p4,g3,jerryBackdrop}',
  'suspendedMounts',(select jsonb_agg((select coalesce(jsonb_agg(i order by n),'[]') from jsonb_array_elements(v) with ordinality z(i,n)
    where ml_p4g3.g3_flooded(s) and ml_p4g3.stage4_equipment_definition(s,i#>>'{}') in ('basic-063','basic-064')) order by k)
  from jsonb_array_elements(s#>'{stage3,equipment}') with ordinality q(v,k)))
$$;

create or replace function ml_p4g3.g3_flooded(s jsonb) returns boolean
language sql immutable set search_path=pg_catalog as $$
 select coalesce(s#>>'{p4,g3,flooded}'='true',false)
$$;

create or replace function ml_p4g3.g3_cross(left_cell text,right_cell text) returns boolean
language sql immutable set search_path=pg_catalog as $$
 select coalesce((left_cell<>'' and right_cell<>'') and
  (substring(left_cell from '^r([0-9]+)c')=substring(right_cell from '^r([0-9]+)c')
   or substring(left_cell from 'c([0-9]+)$')=substring(right_cell from 'c([0-9]+)$')),false)
$$;

create or replace function ml_p4g3.g3_jerry(s jsonb,o integer) returns integer
language sql stable set search_path=pg_catalog as $$
 select x.a from jsonb_array_elements_text(s->'order') with ordinality q(v,n)
 cross join lateral (select v::int a) x
 where o is not null and ml_p4g3.stage4_on_board(s,o) and x.a<>o
  and s->'players'->x.a->>'character'='god-002' and ml_p4g3.stage4_on_board(s,x.a) and ml_p4g3.enemy(s,x.a,o)
  and ml_p4g3.g3_cross(s->'players'->x.a->>'cell',s->'players'->o->>'cell')
  and ml_p4g3.character_effect_allowed(jsonb_build_object('origin','role-locked','actor',x.a,'roleModifiers','[]'::jsonb),o,s->'players'->o->>'character')
 order by q.n limit 1
$$;

create or replace function ml_p4g3.g3_programmer(s jsonb,o integer) returns integer
language sql stable set search_path=pg_catalog as $$
 select (v#>>'{}')::int from jsonb_array_elements(s->'order') with ordinality q(v,n)
 where (v#>>'{}')::int is distinct from o and ml_p4g3.p3h_active_allowed(s,(v#>>'{}')::int) and ml_p4g3.stage4_on_board(s,(v#>>'{}')::int)
 and s#>>array['players',v#>>'{}','character']='character-033' and s#>>array['stage3','g','programUsed',v#>>'{}']='false'
 and (o is null or ml_p4g3.character_effect_allowed(jsonb_build_object('origin','role-active','actor',(v#>>'{}')::int,'roleModifiers','[]'::jsonb),o,s->'players'->o->>'character'))
 order by n limit 1
$$;

create or replace function ml_p4g3.g3_sea(s jsonb,a integer) returns boolean
language sql stable set search_path=pg_catalog as $$
 select coalesce(s->'players'->a->>'character'='god-015' and ml_p4g3.stage4_on_board(s,a)
  and ml_p4g3.stage4_board_water(s,s->'players'->a->>'cell',a),false)
$$;

create or replace function ml_p4g3.g3_enemy_ok(s jsonb,a integer,b integer,origin text) returns boolean
language sql stable set search_path=pg_catalog as $$
 select coalesce(a<>b and ml_p4g3.enemy(s,a,b) and ml_p4g3.stage4_on_board(s,b)
  and ml_p4g3.character_effect_allowed(jsonb_build_object('origin',origin,'actor',a,'roleModifiers','[]'::jsonb),b,s->'players'->b->>'character'),false)
$$;

create or replace function ml_p4g3.g3_jerry_targets(s jsonb,a integer) returns jsonb
language sql stable set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(to_jsonb(b::int) order by n),'[]') from jsonb_array_elements_text(s->'order') with ordinality q(b,n)
 where ml_p4g3.g3_enemy_ok(s,a,b::int,'role-active')
 and not (s->'players'->(b::int)->>'character'='character-027' and jsonb_array_length(s->'players'->(b::int)->'hand')=1)
 and ml_p4g3.g3_cross(s->'players'->a->>'cell',s->'players'->(b::int)->>'cell')
$$;

create or replace function ml_p4g3.g3_actions(s jsonb,a integer) returns jsonb
language sql stable set search_path=pg_catalog as $$
 select jsonb_build_object('g3BadLuck',jsonb_build_object(
  'available',coalesce(s->'players'->a->>'character'='god-002' and s->>'phase'='action' and s->'choice'='null' and s->'active'=to_jsonb(a)
   and ml_p4g3.stage4_on_board(s,a) and ml_p4g3.p3h_active_allowed(s,a) and s#>array['p4','g3','jerryUsed',a::text]<>s#>'{stage3,turn}'
   and s->'players'->a->'hand'<>'[]'::jsonb and ml_p4g3.g3_jerry_targets(s,a)<>'[]'::jsonb,false),
  'cards',case when s->'players'->a->>'character'='god-002' then s->'players'->a->'hand' else '[]'::jsonb end,
  'targets',case when s->'players'->a->>'character'='god-002' and ml_p4g3.stage4_on_board(s,a) then ml_p4g3.g3_jerry_targets(s,a) else '[]'::jsonb end,
  'cost',0))
$$;

create or replace function ml_p4g3.g3_bad_luck(s jsonb,cmd jsonb) returns jsonb
language plpgsql stable set search_path=pg_catalog as $$
declare a integer:=(cmd->>'actor')::int;card text:=cmd->>'card';targets jsonb:=ml_p4g3.g3_jerry_targets(s,a);src jsonb;
begin
 perform ml_p4g3.need(ml_p4g3.g3_actions(s,a)#>>'{g3BadLuck,available}'='true'
  and s->'players'->a->'hand' ? card and not exists(select 1 from jsonb_object_keys(cmd) k where k not in ('type','kind','id','revision','actor','card')),
  '霉运次数、牌或十字线目标无效');
 s:=ml_p4g3.exercise_discard(jsonb_set(s,array['players',a::text,'hand'],(s->'players'->a->'hand')-card),jsonb_build_array(card));
 s:=jsonb_set(s,array['p4','g3','jerryUsed',a::text],s#>'{stage3,turn}');
 s:=ml_p4g3.g2_skill_source(s,a,'g3-bad-luck');src:=s->'_g2Source';s:=s-'_g2Source';
 s:=ml_p4g3.emit(s,'skill','S'||(a+1)||' 霉运：弃1张手牌');
 return ml_p4g3.p4a_append(jsonb_set(s,'{phase}','"resolving"'),ml_p4g3.g2_recipients(s,src,targets,
  jsonb_build_array(ml_p4g3.stage3_task('g3-bad-luck',jsonb_build_object('actor',a,'data',jsonb_build_object('src',src,'targets',targets))),
   ml_p4g3.stage3_task('p4c-end',jsonb_build_object('actor',a)))));
end$$;

create or replace function ml_p4g3.g3_damage_job(s jsonb,t jsonb) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
declare a integer:=(t->>'actor')::int;b integer;d jsonb:=t->'data';kind text:=t->>'action';src jsonb:=d->'src';hits jsonb:='[]';storm boolean:=kind='g3-storm';
begin
 if kind='g3-backdrop' then return ml_p4g3.emit(jsonb_set(s,'{p4,g3,jerryBackdrop}','true'),'effect','不玩了：洪流背景保留，不改变棋盘规则');end if;
 if kind='g3-flood' then
  s:=jsonb_set(s,'{p4,g3,flooded}','true');
  for b in 0..3 loop s:=ml_p4g3.g3_refresh_faction(s,b);end loop;
  return ml_p4g3.emit(s,'environment','风暴：全图叠加永久水层');
 end if;
 for b in select value::int from jsonb_array_elements_text(d->'targets') loop
  if not ml_p4g3.stage4_on_board(s,b) or not ml_p4g3.character_effect_allowed(jsonb_build_object('origin',case when storm then 'role-locked' else 'role-active' end,'actor',a,'roleModifiers','[]'::jsonb),b,s->'players'->b->>'character')
   or not ml_p4g3.g2_allowed(s,b,src) or (not storm and not(ml_p4g3.stage4_on_board(s,a) and ml_p4g3.enemy(s,a,b) and ml_p4g3.g3_cross(s->'players'->a->>'cell',s->'players'->b->>'cell'))) then continue;end if;
  hits:=hits||jsonb_build_array(jsonb_build_object('target',b,'source',a,'amount',case when storm then 2 else 1 end,
   'category','response','trueDamage',true,'group',true,'g2Source',src));
 end loop;
 s:=ml_p4g3.g2_clear(s,src);
 if hits<>'[]'::jsonb then s:=ml_p4g3.damage(s,hits,false);end if;
 s:=ml_p4g3.stage3_prepend(s,coalesce(s->'_triggers','[]')||case when storm then jsonb_build_array(ml_p4g3.stage3_task('g3-flood',jsonb_build_object('actor',a))) else '[]'::jsonb end)-'_triggers';
 return s;
end$$;

create or replace function ml_p4g3.g3_death(s jsonb,a integer) returns jsonb
language plpgsql stable set search_path=pg_catalog as $$
declare p jsonb:=s->'players'->a;c text:=p->>'character';shot jsonb:=p#>'{godState,snapshots,-1}';
 id integer:=(shot->>'id')::int;src jsonb;targets jsonb;tasks jsonb:='[]';
begin
 if c not in ('god-001','god-002','god-012','god-015') then return s||jsonb_build_object('_g3DeathTasks',tasks);end if;
 perform ml_p4g3.need(p#>>'{godState,events,-1,kind}'='death','G3陨落须先确认死亡');
 s:=ml_p4g3.g0_settle(s,a,id);
 if c='god-002' then
  tasks:=jsonb_build_array(ml_p4g3.stage3_task('g3-backdrop',jsonb_build_object('actor',a)));
 elsif c='god-015' then
  src:=jsonb_build_object('identity','skill:g3-windstorm','root','death:'||a||':'||id,'source',a,'active',false);
  select coalesce(jsonb_agg(v::int order by n),'[]') into targets from jsonb_array_elements_text(s->'order') with ordinality q(v,n)
   where ml_p4g3.g3_enemy_ok(s,a,v::int,'role-locked') and ml_p4g3.stage4_board_water(s,s->'players'->(v::int)->>'cell',v::int)
    and not (s->'players'->(v::int)->>'character'='character-027' and jsonb_array_length(s->'players'->(v::int)->'hand')=1);
  tasks:=jsonb_build_array(ml_p4g3.stage3_task('g3-storm',jsonb_build_object('actor',a,'data',jsonb_build_object('src',src,'targets',targets))));
 else return ml_p4g3.g3_reserve_death(s,a,shot);end if;
 return s||jsonb_build_object('_g3DeathTasks',tasks);
end$$;



create or replace function ml_p4g3.g3_refresh_faction(s jsonb,a integer) returns jsonb
language plpgsql stable set search_path=pg_catalog as $$
declare k text;
begin
 if s->'players'->a->>'character'<>'god-015' or not ml_p4g3.stage4_on_board(s,a) then return s;end if;
 k:=case when ml_p4g3.g3_sea(s,a) then null else s#>>array['stage4','conversion',a::text] end;
 s:=jsonb_set(s,array['players',a::text,'faction'],case when k is null then s#>array['stage4','baseFactions',a::text]
  else to_jsonb(case when k='monkey' then '机械猴子' else '帝汶家族' end) end);
 if s->>'mode'='team' then s:=jsonb_set(s,array['players',a::text,'team'],case when k is null then s#>array['stage4','baseTeams',a::text]
  else to_jsonb(case when k='monkey' then 'A' else 'B' end) end);end if;
 return ml_p4g3.p3h_gear_refresh(s);
end$$;

create or replace function ml_p4g3.g3_first_ball(s jsonb,a integer) returns boolean
language sql stable set search_path=pg_catalog as $$
 select coalesce(s->'players'->a->>'character'='god-012' and s->'active'=to_jsonb(a)
   and s#>array['p4','g3','dodgeFirst',a::text]<>s#>'{stage3,turn}',false)
$$;

create or replace function ml_p4g3.g3_ball_targets(s jsonb,a integer) returns jsonb
language sql stable set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(v order by n),'[]') from jsonb_array_elements(ml_p4g3.targets(s,a,'basic-009')) with ordinality q(v,n)
 where ml_p4g3.character_effect_allowed(jsonb_build_object('origin','role-locked','actor',a,'roleModifiers','[]'::jsonb),(v#>>'{}')::int,
  s->'players'->((v#>>'{}')::int)->>'character')
$$;

create or replace function ml_p4g3.g3_can_six(s jsonb,a integer) returns boolean
language sql stable set search_path=pg_catalog as $$
 select coalesce(s->'players'->a->>'character'='god-001' and ml_p4g3.stage4_on_board(s,a) and ml_p4g3.p3h_active_allowed(s,a),false)
$$;

create or replace function ml_p4g3.g3_cards_actions(s jsonb,a integer) returns jsonb
language plpgsql stable set search_path=pg_catalog as $$
declare ancestor boolean:=s->'players'->a->>'character'='god-012' and ml_p4g3.stage4_on_board(s,a) and not ml_p4g3.g1_banned(s,a,'basic-009');
begin
 return jsonb_build_object('g3Cards',jsonb_build_object('sixBA',ml_p4g3.g3_can_six(s,a),
  'firstBall',coalesce(ancestor and ml_p4g3.g3_first_ball(s,a),false),
  'ballTargets',case when ancestor then ml_p4g3.g3_ball_targets(s,a) else '[]'::jsonb end),
  'g3WaterWalk',coalesce(ml_p4g3.g3_sea(s,a) and s->'players'->a->>'moved'='false',false));
end$$;

create or replace function ml_p4g3.g3_highest(s jsonb,a integer,definition text,enabled jsonb) returns boolean
language plpgsql stable set search_path=pg_catalog as $$
begin
 if enabled is null or enabled='false'::jsonb then return false;end if;
 perform ml_p4g3.need(enabled='true' and definition='basic-009' and ml_p4g3.g3_first_ball(s,a),'本次不是始祖奶龙本个人回合首次躲避球');
 return true;
end$$;

create or replace function ml_p4g3.g3_six_roll(s jsonb,a integer,definition text,enabled jsonb) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
begin
 perform ml_p4g3.need(not ml_p4g3.g1_banned(s,a,definition),'传承：不能提交此身份牌');
 if enabled is null or enabled='false'::jsonb then return s||jsonb_build_object('_g3Face',0);end if;
 perform ml_p4g3.need(enabled='true' and ml_p4g3.g3_can_six(s,a),'当前不能发动比较强势的技能');
 s:=ml_p4g3.p3g_owned_die(s,'比较强势的技能',a,'judgment');
 return (s-'_roll')||jsonb_build_object('_g3Face',s->'_roll');
end$$;

create or replace function ml_p4g3.g3_commit_card(s jsonb,face integer,highest boolean default false) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
declare c jsonb:=s#>'{cardStack,stack,-1}';a integer:=(c->>'actor')::int;p jsonb:=s->'players'->a;idx text:=(jsonb_array_length(s#>'{cardStack,stack}')-1)::text;
 max_hp numeric;hp numeric;gain numeric;wound numeric;
begin
 if c->>'definition'='basic-009' and ml_p4g3.g3_first_ball(s,a) then s:=jsonb_set(s,array['p4','g3','dodgeFirst',a::text],s#>'{stage3,turn}');end if;
 if highest or face=1 then
  c:=c||jsonb_build_object('g3',jsonb_build_object('force',case when highest then 'first-ball' else 'six-ba' end),'counter',null);
  if ml_p4g3.rule_card(s,c->>'definition')->>'type'<>'equipment' then c:=jsonb_set(c,'{effect,roleModifiers}',(c#>'{effect,roleModifiers}')||jsonb_build_array(jsonb_build_object('actor',a,'kind',case when highest then 'other' else 'active' end)));end if;
  s:=ml_p4g3.emit(s,'skill',case when highest then '躲避球的王者：首球最高命中' else '比较强势的技能：原直接牌效强制' end);
 elsif face=2 then
  if ml_p4g3.rule_card(s,c->>'definition')->>'type'<>'equipment' then c:=jsonb_set(c,'{effect,roleModifiers}',(c#>'{effect,roleModifiers}')||jsonb_build_array(jsonb_build_object('actor',a,'kind','cost')));end if;
 elsif face=3 then
  c:=c||'{"g3":{"move":true}}'::jsonb;
  s:=ml_p4g3.stage3_prepend(s,jsonb_build_array(ml_p4g3.stage3_task('g3-six-move',jsonb_build_object('actor',a,'serial',c->'serial'))));
 elsif face=4 and ml_p4g3.rule_card(s,c->>'definition')->>'type'<>'equipment' then
  c:=c||jsonb_build_object('g3',jsonb_build_object('copy',1,'root',c->'serial'));
  c:=jsonb_set(c,'{effect,roleModifiers}',(c#>'{effect,roleModifiers}')||jsonb_build_array(jsonb_build_object('actor',a,'kind','active')));
 elsif face=5 and (s#>>array['stage4','drawBlocked',a::text]<>'true' or ml_p4g3.g3_sea(s,a)) then
  s:=ml_p4g3.draw(s,a,1);
 elsif face=6 then
  max_hp:=(p->>'maxHp')::numeric+1;hp:=(p->>'hp')::numeric;wound:=coalesce((s#>>array['stage3','f','wounds',a::text])::numeric,0);
  gain:=greatest(0,least(1,max_hp-wound-hp));
  s:=ml_p4g3.put_player(s,a,p||jsonb_build_object('maxHp',max_hp,'hp',hp+gain));s:=ml_p4g3.p3h_observe_hp(ml_p4g3.p3h_cooperate_heal(s,a,gain));
 end if;
 return jsonb_set(s,array['cardStack','stack',idx],c);
end$$;

create or replace function ml_p4g3.g3_part(c jsonb) returns text
language sql immutable set search_path=pg_catalog as $$select coalesce(c#>>'{g3,copy}',c#>>'{g,copy}')$$;
create or replace function ml_p4g3.g3_virtual(c jsonb) returns boolean
language sql immutable set search_path=pg_catalog as $$select c ? 'g1Power' or coalesce(c#>>'{g3,virtual}'='true',false)$$;


create or replace function ml_p4g3.g3_octopus_actor(s jsonb,mover integer) returns integer
language sql stable set search_path=pg_catalog as $$
 select x.a from jsonb_array_elements_text(s->'order') with ordinality q(v,n) cross join lateral(select v::int a) x
 where ml_p4g3.stage4_on_board(s,mover) and s#>'{p4,g3,redirect}'='null'::jsonb and s#>'{p4,g3,octopusTurn}'<>s#>'{stage3,turn}'
 and x.a<>mover and s->'players'->x.a->>'character'='god-015' and ml_p4g3.stage4_on_board(s,x.a) and ml_p4g3.p3h_active_allowed(s,x.a)
 and ml_p4g3.character_effect_allowed(jsonb_build_object('origin','role-active','actor',x.a,'roleModifiers','[]'::jsonb),mover,s->'players'->mover->>'character')
 and not ml_p4g3.g2_protected(s,mover,x.a)
 order by q.n limit 1
$$;

create or replace function ml_p4g3.g3_walk_options(s jsonb,path jsonb) returns jsonb
language plpgsql stable set search_path=pg_catalog as $$
declare a integer:=(s->>'active')::int;from_cell text:=s->'players'->a->>'cell';cell text;answer jsonb; depth integer:=jsonb_array_length(path);
begin
 if s->'movement'='null'::jsonb or depth not between 1 and 6 then return '{}';end if;
 for cell in select value from jsonb_array_elements_text(path) loop
  if ml_p4g3.distance_for_version(s->>'version',from_cell,cell)<>1 or ml_p4g3.occupied(s,cell,a) then return '{}';end if;
  from_cell:=cell;
 end loop;
 with recursive ways(st,trail,pid,steps) as (
  select s,'[]'::jsonb,''::text,0 union all
  select jsonb_set(jsonb_set(w.st,array['players',a::text,'cell'],to_jsonb(c.id)),'{movement,remaining}',
     to_jsonb(case when ml_p4g3.stage4_location_stops(w.st,a,c.id) then 0 else (w.st#>>'{movement,remaining}')::int-ml_p4g3.classic_step_cost(w.st,a,c.id) end)),
    w.trail||to_jsonb(c.id),case when w.pid='' then c.id else w.pid||':'||c.id end,w.steps+1
  from ways w cross join lateral jsonb_array_elements_text(ml_p4g3.legal_steps(w.st)) c(id)
  where w.steps<depth and ml_p4g3.distance_for_version(w.st->>'version',w.st->'players'->a->>'cell',c.id)=1 and not ml_p4g3.occupied(w.st,c.id,a)
 )
 select coalesce(jsonb_object_agg(pid,trail),'{}') into answer from ways where steps=depth and trail<>path;
 return answer;
end$$;

create or replace function ml_p4g3.g3_single_options(s jsonb,a integer,from_cell text,to_cell text,kind text) returns jsonb
language sql stable set search_path=pg_catalog as $$
 select coalesce(jsonb_object_agg(c->>'id',jsonb_build_array(c->'id')),'{}')
 from ml_p4g3.arr(ml_p4g3.game_data(s,'cells')) c
 where c->>'id'<>to_cell and ml_p4g3.distance_for_version(s->>'version',from_cell,c->>'id')=ml_p4g3.distance_for_version(s->>'version',from_cell,to_cell)
  and ml_p4g3.p4d_teleport_allowed(s,a,c->>'id',kind) and ml_p4g3.playtest_relocation_cell(s,a,from_cell,c->>'id')=c->>'id' and ml_p4g3.stage4_board_empty(s,a,c->>'id',jsonb_build_array(a))
  and ml_p4g3.stage3_can_enter(s,a,c->>'id')
$$;

create or replace function ml_p4g3.g3_redirect_open(s jsonb,a integer,d jsonb,at double precision) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
begin
 return ml_p4g3.select_choice(jsonb_set(s,'{p4,g3,redirect}',d),'g3-octopus',a,at,
  jsonb_build_object('source',d->'mover','options',d->'options','data',jsonb_build_object('kind',d->'kind')));
end$$;

create or replace function ml_p4g3.g3_skip_redirect(t jsonb) returns boolean
language sql immutable set search_path=pg_catalog as $$
 select coalesce(t#>>'{data,g3NoRedirect}'='true',false)
$$;

create or replace function ml_p4g3.g3_redirect_task(s jsonb,t jsonb,at double precision) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
declare d jsonb:=t->'data';a integer:=(t->>'actor')::int;m integer:=(d->>'mover')::int;src jsonb:=d->'src';allowed boolean;
begin
 if t->>'action'='g3-redirect-apply' then
  allowed:=ml_p4g3.stage4_on_board(s,m) and ml_p4g3.g2_allowed(s,m,src) and not ml_p4g3.g2_protected(s,m,a);
  return ml_p4g3.stage3_prepend(ml_p4g3.g2_clear(s,src),jsonb_build_array(case when allowed then d->'follow' else d->'original' end));
 end if;
 if ml_p4g3.g3_octopus_actor(s,m) is distinct from a or s->'players'->m->'cell' is distinct from d->'from'
 then return ml_p4g3.stage3_prepend(s,jsonb_build_array(d->'original'));end if;
 return ml_p4g3.g3_redirect_open(s,a,d,at);
end$$;

create or replace function ml_p4g3.g3_choose_redirect(s jsonb,c jsonb,cmd jsonb,timeout boolean) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
declare a integer:=(c->>'actor')::int;d jsonb:=s#>'{p4,g3,redirect}';m integer:=(d->>'mover')::int;orig jsonb:=d->'original';
 kind text:=d->>'kind';o text:=cmd->>'option';path jsonb;src jsonb;original jsonb:=orig;
begin
 perform ml_p4g3.need(d<>'null'::jsonb and s->'players'->m->'cell'=d->'from','八爪原始位移已失效');
 s:=jsonb_set(s,'{p4,g3,redirect}','null');
 if not timeout and cmd ? 'option' then
  perform ml_p4g3.need(jsonb_typeof(cmd->'option')='string' and ml_p4g3.g3_octopus_actor(s,m)=a and d->'options' ? o,'八爪替代路径无效');
  if kind='walk' then
   path:=ml_p4g3.g3_walk_options(s||'{"phase":"moving","choice":null}'::jsonb,orig->'path')->o;
   perform ml_p4g3.need(path is not null,'八爪替代路已失效');
   orig:=orig||jsonb_build_object('path',path,'data',jsonb_build_object('g3MoverSource',a,'g3NoRedirect',true));
  else
   path:=ml_p4g3.g3_single_options(s,m,d->>'from',orig#>>'{data,cell}',orig#>>'{data,kind}')->o;
   perform ml_p4g3.need(path is not null,'八爪替代格已失效');
   orig:=jsonb_set(orig,'{data}',(orig->'data')||jsonb_build_object('cell',path->0,'source',a,'voluntary',false,'carry',false,'g2Origin','role-active','g3NoRedirect',true));
  end if;
  s:=jsonb_set(s,'{p4,g3,octopusTurn}',s#>'{stage3,turn}');
  s:=ml_p4g3.emit(s,'skill','S'||(a+1)||' 八爪：S'||(m+1)||' 选择改向');
  s:=ml_p4g3.g2_skill_source(s,a,'g3-octopus');src:=s->'_g2Source';s:=s-'_g2Source';
  return ml_p4g3.stage3_prepend(s,ml_p4g3.g2_recipients(s,src,jsonb_build_array(m),jsonb_build_array(ml_p4g3.stage3_task(
   'g3-redirect-apply',jsonb_build_object('actor',a,'data',jsonb_build_object('src',src,'mover',m,'original',original,'follow',orig))))));
 end if;
 return ml_p4g3.stage3_prepend(s,jsonb_build_array(orig));
end$$;

create or replace function ml_p4g3.g3_relocation_offer(s jsonb,a integer,to_cell text,voluntary boolean,carry boolean,reactive boolean,e_cause jsonb,root text,d_kind text) returns jsonb
language plpgsql stable set search_path=pg_catalog as $$
declare oct integer;options jsonb;from_cell text:=s->'players'->a->>'cell';data jsonb;
begin
 if e_cause is null or e_cause->>'g3NoRedirect'='true' or (not voluntary and not(e_cause ? 'g2Origin')) then return null;end if;
 oct:=ml_p4g3.g3_octopus_actor(s,a);if oct is null then return null;end if;
 options:=ml_p4g3.g3_single_options(s,a,from_cell,to_cell,d_kind);if options='{}'::jsonb then return null;end if;
 data:=jsonb_build_object('cell',to_cell,'voluntary',voluntary,'carry',carry,'reactive',reactive,'source',e_cause->'source','root',root,'kind',d_kind,'g3NoRedirect',true)
  ||case when e_cause ? 'g2Origin' then jsonb_build_object('g2Origin',e_cause->'g2Origin') else '{}'::jsonb end;
 return jsonb_build_array(ml_p4g3.stage3_task('g3-redirect-offer',jsonb_build_object('actor',oct,'data',
  jsonb_build_object('kind',case when d_kind='teleport' then 'teleport' else 'step' end,'mover',a,'root',root,'from',from_cell,
   'original',ml_p4g3.stage3_task('e-relocate',jsonb_build_object('actor',a,'data',data)),'options',options))));
end$$;


create or replace function ml_p4g3.g3_death_source(a integer,id integer) returns jsonb
language sql immutable set search_path=pg_catalog as $$
 select jsonb_build_object('identity','skill:g3-abandon','root','death:'||a||':'||id,'source',a,'active',false)
$$;

create or replace function ml_p4g3.g3_reserve_death(s jsonb,a integer,shot jsonb) returns jsonb
language plpgsql stable set search_path=pg_catalog as $$
declare p jsonb:=s->'players'->a;id integer:=(shot->>'id')::int;hand jsonb:=shot->'hand';n integer:=jsonb_array_length(hand);
 ap integer:=(shot->>'ap')::int;targets jsonb;tasks jsonb:='[]';entry jsonb;
begin
 select coalesce(jsonb_agg(v::int order by k),'[]') into targets from jsonb_array_elements_text(s->'order') with ordinality q(v,k)
 where ml_p4g3.g3_enemy_ok(s,a,q.v::int,'role-locked');
 if p->>'character'='god-001' then
  if n>0 then
   select coalesce(jsonb_agg(ml_p4g3.stage3_task('g3-abandon',jsonb_build_object('actor',a,'target',v,'data',jsonb_build_object('death',id,'x',n))) order by k),'[]')
   into tasks from jsonb_array_elements(targets) with ordinality q(v,k);
  end if;
 elsif p->>'character'='god-012' and ap+n>0 and targets<>'[]' then
  perform ml_p4g3.need(ap>=0 and p->'hand' @> hand and
    (select count(distinct c)=n from jsonb_array_elements(hand) c) and
    not exists(select 1 from ml_p4g3.arr(s#>'{p4,g3,barrage}') x where x->'actor'=to_jsonb(a) and x->'death'=to_jsonb(id)),
    '陨落实体预留无效');
  s:=ml_p4g3.put_player(s,a,p||'{"hand":[],"ap":0}'::jsonb);
  entry:=jsonb_build_object('actor',a,'death',id,'origin',p->'cell','team',p->'team','cards',hand,'ap',ap,'candidates',targets,'targets',null,'sent',0);
  s:=jsonb_set(s,'{p4,g3,barrage}',(s#>'{p4,g3,barrage}')||jsonb_build_array(entry));
  tasks:=jsonb_build_array(ml_p4g3.stage3_task('g3-barrage',jsonb_build_object('actor',a,'data',jsonb_build_object('death',id))));
 end if;
 return s||jsonb_build_object('_g3DeathTasks',tasks);
end$$;

create or replace function ml_p4g3.g3_barrage_pos(s jsonb,a integer,id integer) returns integer
language sql immutable set search_path=pg_catalog as $$
 select (n-1)::int from jsonb_array_elements(s#>'{p4,g3,barrage}') with ordinality q(v,n)
 where v->'actor'=to_jsonb(a) and v->'death'=to_jsonb(id) limit 1
$$;

create or replace function ml_p4g3.g3_barrage_targets(s jsonb,b jsonb) returns jsonb
language sql stable set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(v order by n),'[]')
 from jsonb_array_elements(case when b->'targets'='null' then b->'candidates' else b->'targets' end) with ordinality q(v,n)
 cross join lateral(select (b->>'actor')::int a,(q.v#>>'{}')::int t) x
 where not ml_p4g3.g1_banned(s,x.a,'basic-009') and ml_p4g3.stage4_on_board(s,x.t)
  and (s->>'mode'='ffa' or s->'players'->x.t->'team'<>b->'team')
  and ml_p4g3.character_effect_allowed(jsonb_build_object('origin','role-locked','actor',x.a,'roleModifiers','[]'::jsonb),x.t,s->'players'->x.t->>'character')
  and ml_p4g3.p3d_ball_allowed(s,x.a,x.t) and ml_p4g3.p3g_card_target_allowed(s,x.a,x.t,'basic-009')
  and not ml_p4g3.stage4_single_protected(s,x.a,x.t)
  and ml_p4g3.g2_allowed(s,x.t,jsonb_build_object('identity','card:basic-009','root','card:'||((s#>>'{cardStack,serial}')::int+1),'source',x.a,'active',false))
  and ml_p4g3.p4d_damage_allowed(s,jsonb_build_object('target',x.t,'amount',1,'source',x.a,'category','attack','g3OriginCell',b->'origin'))
$$;

create or replace function ml_p4g3.g3_barrage_done(s jsonb,i integer) returns jsonb
language sql immutable set search_path=pg_catalog as $$
 select jsonb_set(ml_p4g3.exercise_discard(s,s#>'{p4,g3,barrage}'->i->'cards'),'{p4,g3,barrage}',(s#>'{p4,g3,barrage}')-i)
$$;

create or replace function ml_p4g3.g3_death_resolving(s jsonb) returns boolean
language sql immutable set search_path=pg_catalog as $$
 select coalesce(jsonb_array_length(s#>'{p4,g3,barrage}')>0 or s#>>'{choice,kind}'='g3-abandon'
  or exists(select 1 from ml_p4g3.arr(s->'queue') t where t->>'action' in ('g3-abandon','g3-abandon-hit')),false)
$$;

create or replace function ml_p4g3.g3_death_task(s jsonb,t jsonb,at double precision) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
declare a integer:=(t->>'actor')::int;target integer:=(t->>'target')::int;kind text:=t->>'action';d jsonb:=t->'data';
 death_id integer:=(d->>'death')::int;x integer:=(d->>'x')::int;n integer;short integer;src jsonb;
 b jsonb;path text[];i integer;targets jsonb;card text;pending jsonb;hand jsonb;sent integer;flags jsonb;
begin
 src:=ml_p4g3.g3_death_source(a,death_id);
 if kind in ('g3-abandon','g3-abandon-hit') then
  if not ml_p4g3.stage4_on_board(s,target) then return s;end if;
  if kind='g3-abandon-hit' then
   s:=ml_p4g3.damage(s,jsonb_build_array(jsonb_build_object('target',target,'amount',d->'short','source',a,'category','response','trueDamage',true,'directHp',true,'g2Source',src)));
   return ml_p4g3.stage3_prepend(s,s->'_triggers')-'_triggers';
  end if;
  if not ml_p4g3.character_effect_allowed(jsonb_build_object('origin','role-locked','actor',a,'roleModifiers','[]'::jsonb),target,s->'players'->target->>'character')
   or not ml_p4g3.p4d_damage_allowed(s,jsonb_build_object('target',target,'amount',1,'source',a,'category','response'))
   or not ml_p4g3.g2_allowed(s,target,src) then return s;end if;
  hand:=s->'players'->target->'hand';n:=least(x,jsonb_array_length(hand));short:=greatest(0,x-jsonb_array_length(hand));
  if short>0 then s:=ml_p4g3.stage3_prepend(s,jsonb_build_array(ml_p4g3.stage3_task('g3-abandon-hit',jsonb_build_object('actor',a,'target',target,
   'data',jsonb_build_object('death',death_id,'short',short)))));end if;
  if n>0 and not ml_p4g3.g2_protected(s,target,a) then s:=ml_p4g3.select_choice(s,'g3-abandon',target,at,
   jsonb_build_object('source',a,'count',n,'cards',hand,'data',jsonb_build_object('death',death_id,'x',x)));end if;
  return s;
 end if;
 i:=ml_p4g3.g3_barrage_pos(s,a,death_id);if i is null then return s;end if;
 path:=array['p4','g3','barrage',i::text];b:=s#>path;targets:=ml_p4g3.g3_barrage_targets(s,b);
 if targets='[]'::jsonb or ((b->>'ap')::int=0 and b->'cards'='[]'::jsonb) then return ml_p4g3.g3_barrage_done(s,i);end if;
 if b->'targets'='null'::jsonb then return ml_p4g3.select_choice(s,'g3-barrage',a,at,jsonb_build_object('targets',targets,'data',jsonb_build_object('death',death_id)));end if;
 sent:=(b->>'sent')::int;
 if sent>0 and sent%8=0 and coalesce(d->>'continued','false')<>'true' then
  return ml_p4g3.select_choice(s,'g3-barrage-continue',a,at,jsonb_build_object('data',jsonb_build_object('death',death_id)));
 end if;
 card:=b->'cards'->>0;
 b:=b||jsonb_build_object('sent',sent+1);
 if card is null then b:=jsonb_set(b,'{ap}',to_jsonb((b->>'ap')::int-1));
 else b:=jsonb_set(b,'{cards}',(b->'cards')-0);s:=jsonb_set(s,'{resolving}',(s->'resolving')||to_jsonb(card));end if;
 s:=jsonb_set(s,path,b);
 flags:=jsonb_build_object('death',death_id,'origin',b->'origin')||case when card is null then '{"virtual":true}'::jsonb else '{}' end;
 s:=ml_p4g3.stage3_begin_card(s,a,coalesce(card,''),'basic-009',jsonb_build_array(targets->0),
  jsonb_build_object('origin','role-locked','actor',a,'faction',s->'players'->a->'faction','roleModifiers','[]'::jsonb),at,null,null,flags);
 s:=jsonb_set(s,'{cardStack,stack,-1,stage4}','{"officeExempt":[]}');
 pending:=s#>'{cardStack,stack,-1}';
 s:=ml_p4g3.emit(jsonb_set(s,'{phase}','"resolving"'),'play','S'||(a+1)||' 始祖奶龙的陨落：第'||(sent+1)||'枚躲避球');
 return ml_p4g3.stage3_prepend(s,jsonb_build_array(
  ml_p4g3.stage3_task('counter',jsonb_build_object('serial',pending->'serial')),
  ml_p4g3.stage3_task('continue',jsonb_build_object('serial',pending->'serial')),
  ml_p4g3.stage3_task('g3-barrage',jsonb_build_object('actor',a,'data',jsonb_build_object('death',death_id)))));
end$$;


create or replace function ml_p4g3.g3_step_legal(s jsonb,a integer,from_cell text,to_cell text,kind text,voluntary boolean default false) returns boolean
language sql stable set search_path=pg_catalog as $$
 select coalesce(ml_p4g3.stage4_on_board(s,a) and (not voluntary or not ml_p4g3.stage3_mount_blocked(s,a))
  and (kind<>'move' or ml_p4g3.distance_for_version(s->>'version',from_cell,to_cell)=1) and ml_p4g3.p4d_teleport_allowed(s,a,to_cell,kind)
  and ml_p4g3.stage4_board_empty(s,a,to_cell,jsonb_build_array(a)) and ml_p4g3.stage3_can_enter(s,a,to_cell)
  and ml_p4g3.playtest_relocation_cell(s,a,from_cell,to_cell)=to_cell,false)
$$;

create or replace function ml_p4g3.g3_move_cells(s jsonb,a integer) returns jsonb
language sql stable set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(c->'id' order by n),'[]') from jsonb_array_elements(ml_p4g3.game_data(s,'cells')) with ordinality q(c,n)
 where ml_p4g3.g3_step_legal(s,a,s->'players'->a->>'cell',c->>'id','move',true)
$$;

create or replace function ml_p4g3.g3_add_swing(s jsonb,a integer,origin text,path jsonb,kind text,root text) returns jsonb
language plpgsql stable set search_path=pg_catalog as $$
declare jobs jsonb:='[]';
begin
 if s->'players'->a->>'character'='god-012' and ml_p4g3.stage4_on_board(s,a) and jsonb_array_length(path)>0 and path->>-1<>origin
   and ml_p4g3.game_data(s,'map') ? origin and path->-1=s->'players'->a->'cell' and not (s#>'{p4,g3,swingRoots}' ? root) then
  s:=jsonb_set(s,'{p4,g3,swingRoots}',(s#>'{p4,g3,swingRoots}')||to_jsonb(root));
  jobs:=jsonb_build_array(ml_p4g3.stage3_task('g3-swing',jsonb_build_object('actor',a,'data',
   jsonb_build_object('from',origin,'path',path,'kind',kind,'root',root))));
 end if;
 return s||jsonb_build_object('_g3Swing',jobs);
end$$;

create or replace function ml_p4g3.g3_swing_targets(s jsonb,a integer) returns jsonb
language sql stable set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(v::int order by n),'[]') from jsonb_array_elements_text(s->'order') with ordinality q(v,n)
 where v::int<>a and ml_p4g3.stage4_on_board(s,v::int) and not ml_p4g3.g2_protected(s,v::int,a) and
  ml_p4g3.character_effect_allowed(jsonb_build_object('origin','role-locked','actor',a,'roleModifiers','[]'::jsonb),v::int,s->'players'->(v::int)->>'character')
$$;

create or replace function ml_p4g3.g3_swing_jobs(s jsonb,a integer,b integer,d jsonb) returns jsonb
language plpgsql stable set search_path=pg_catalog as $$
declare m jsonb:=ml_p4g3.game_data(s,'map');from_cell text:=d->>'from';at_cell text:=s->'players'->b->>'cell';
 next_cell text;to_cell text;probe jsonb;kind text:=d->>'kind';route jsonb:='[]';
begin
 for next_cell in select value from jsonb_array_elements_text(d->'path') loop
  to_cell:='r'||((m->at_cell->>'row')::int+(m->next_cell->>'row')::int-(m->from_cell->>'row')::int)||
   'c'||((m->at_cell->>'col')::int+(m->next_cell->>'col')::int-(m->from_cell->>'col')::int);
  if not(m ? to_cell) or to_cell=at_cell then return '[]';end if;
  probe:=jsonb_set(s,array['players',b::text,'cell'],to_jsonb(at_cell));
  if not ml_p4g3.g3_step_legal(probe,b,at_cell,to_cell,kind) or kind='move' and m->to_cell->>'region'='山洞'
   and jsonb_array_length(route)+1<jsonb_array_length(d->'path') then return '[]';end if;
  route:=route||jsonb_build_array(ml_p4g3.stage3_task('g3-swing-step',jsonb_build_object('actor',a,'target',b,
   'data',jsonb_build_object('from',at_cell,'to',to_cell,'kind',kind,'root',d->'root'))));
  from_cell:=next_cell;at_cell:=to_cell;
 end loop;
 return route;
end$$;

create or replace function ml_p4g3.g3_move_task(s jsonb,t jsonb,at double precision) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
declare a integer:=(t->>'actor')::int;b integer:=(t->>'target')::int;k text:=t->>'action';d jsonb:=t->'data';
 c jsonb:=s#>'{cardStack,stack,-1}';choices jsonb;
begin
 if k='g3-six-move' then
  if c->'serial'=t->'serial' and c#>>'{g3,move}'='true' then
   choices:=ml_p4g3.g3_move_cells(s,a);
   if choices<>'[]'::jsonb then return ml_p4g3.select_choice(s,k,a,at,jsonb_build_object('cells',choices,'data',jsonb_build_object('serial',c->'serial')));end if;
  end if;
 elsif k='g3-swing' then
  choices:=ml_p4g3.g3_swing_targets(s,a);
  if ml_p4g3.stage4_on_board(s,a) and choices<>'[]'::jsonb then
   return ml_p4g3.select_choice(s,k,a,at,jsonb_build_object('targets',choices,'data',d));
  end if;
 elsif k='g3-swing-seat' then
  if ml_p4g3.g3_swing_targets(s,a) @> jsonb_build_array(b) then return ml_p4g3.stage3_prepend(s,ml_p4g3.g3_swing_jobs(s,a,b,d));end if;
 elsif k='g3-swing-step' then
  if s->'players'->b->'cell'=d->'from' and ml_p4g3.g3_swing_targets(s,a) @> jsonb_build_array(b) and ml_p4g3.g3_step_legal(s,b,d->>'from',d->>'to',d->>'kind') then
   s:=ml_p4g3.p3e_relocate(s,b,d->>'to',false,false,true,a,d->>'root',d->>'kind','{"g2Origin":"role-locked","g3NoRedirect":true}');
   return ml_p4g3.stage3_prepend(s,s->'_relocationTasks')-'_relocationTasks';
  end if;
 end if;
 return s;
end$$;

create or replace function ml_p4g3.g3_choose_cards(s jsonb,c jsonb,cmd jsonb,at double precision,timeout boolean) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
declare a integer:=(c->>'actor')::int;k text:=c->>'kind';d jsonb:=c->'data';cards jsonb;targets jsonb;cell text:=cmd->>'cell';
 i integer;death_id integer:=(d->>'death')::int;hand jsonb;pending jsonb;key text;msg text;task_jobs jsonb;
begin
 key:=case k when 'g3-six-move' then 'cell' when 'g3-abandon' then 'cards' when 'g3-barrage-continue' then 'accept' else 'targets' end;
 msg:=case k when 'g3-six-move' then '只接受单格移动意图' when 'g3-abandon' then '自暴自弃弃牌输入无效'
  when 'g3-barrage-continue' then '陨落续发输入无效' when 'g3-barrage' then '陨落目标或顺序无效' else '摇摆目标无效' end;
 if not timeout then perform ml_p4g3.need(not exists(select 1 from jsonb_object_keys(cmd) v where v not in ('type','actor','id','revision','choice',key)),msg);end if;
 if k='g3-six-move' then
  if not timeout then perform ml_p4g3.need(not(cmd ? 'cell') or jsonb_typeof(cmd->'cell') in ('string','null'),msg);end if;
  if not timeout and cell is not null then
   pending:=s#>'{cardStack,stack,-1}';perform ml_p4g3.need(pending->'serial'=d->'serial' and pending#>>'{g3,move}'='true'
    and c->'cells' ? cell and ml_p4g3.g3_move_cells(s,a) ? cell,'单格移动选择已失效');
   s:=jsonb_set(s,'{cardStack,stack,-1,g3,recheck}','true');
   s:=ml_p4g3.p3e_relocate(s,a,cell,true,false,true,a,'g3-six-'||(pending->>'serial'),'move');
   s:=ml_p4g3.stage3_prepend(s,s->'_relocationTasks')-'_relocationTasks';
  end if;
 elsif k='g3-swing' then
  targets:=case when timeout then '[]' else coalesce(cmd->'targets','[]') end;
  perform ml_p4g3.need(ml_p4g3.g2_seats(targets,c->'targets',0,3),msg);
  select coalesce(jsonb_agg(ml_p4g3.stage3_task('g3-swing-seat',jsonb_build_object('actor',a,'target',v,'data',d)) order by n),'[]')
  into task_jobs from jsonb_array_elements(s->'order') with ordinality q(v,n) where targets @> jsonb_build_array(v);
  s:=ml_p4g3.stage3_prepend(s,task_jobs);
 elsif k='g3-abandon' then
  hand:=s->'players'->a->'hand';
  if timeout then select coalesce(jsonb_agg(v order by v),'[]') into cards from (select v from jsonb_array_elements_text(hand) v order by v limit (c->>'count')::int) q;
  else cards:=coalesce(cmd->'cards','[]');end if;
  perform ml_p4g3.need(jsonb_typeof(cards)='array' and jsonb_array_length(cards)=(c->>'count')::int and hand @> cards and c->'cards' @> cards
   and (select count(distinct v)=count(*) from jsonb_array_elements(cards) v),msg);
  s:=ml_p4g3.exercise_discard(jsonb_set(s,array['players',a::text,'hand'],hand-array(select value from jsonb_array_elements_text(cards))),cards);
  s:=ml_p4g3.emit(s,'discard','S'||(a+1)||' 自暴自弃：弃置'||jsonb_array_length(cards)||'张牌');
 else
  i:=ml_p4g3.g3_barrage_pos(s,a,death_id);
  perform ml_p4g3.need(i is not null and (s->'players'->a->>'hp')::numeric=0,'陨落待发记录已失效');
  if k='g3-barrage' then
   targets:=case when timeout then c->'targets' else coalesce(cmd->'targets','[]') end;
   perform ml_p4g3.need(ml_p4g3.g2_seats(targets,c->'targets',0,3),msg);
   if targets='[]'::jsonb then return ml_p4g3.g3_barrage_done(s,i);end if;
   s:=jsonb_set(s,array['p4','g3','barrage',i::text,'targets'],targets);
  elsif not timeout and cmd->>'accept'='false' then return ml_p4g3.g3_barrage_done(s,i);end if;
  s:=ml_p4g3.stage3_prepend(s,jsonb_build_array(ml_p4g3.stage3_task('g3-barrage',jsonb_build_object('actor',a,'data',
   d||case when k='g3-barrage-continue' then '{"continued":true}'::jsonb else '{}' end))));
 end if;
 return s;
end$$;


create or replace function ml_p4g3.g3_valid(s jsonb) returns boolean
language plpgsql stable set search_path=pg_catalog as $$
declare g jsonb:=s#>'{p4,g3}';d jsonb;b jsonb;k text;v jsonb;turn_no integer:=(s#>>'{stage3,turn}')::int;a integer;nm integer;
begin
 if jsonb_typeof(g) is distinct from 'object' then return false;end if;
 if (select count(*) from jsonb_object_keys(g))<>8 or jsonb_typeof(g->'flooded')<>'boolean'
  or jsonb_typeof(g->'jerryBackdrop')<>'boolean' or not (g->>'octopusTurn' ~ '^(-1|[0-9]+)$')
  or (g->>'octopusTurn')::int>turn_no or jsonb_typeof(g->'barrage')<>'array' or jsonb_typeof(g->'swingRoots')<>'array'
  or (select count(distinct val)=count(*) and coalesce(bool_and(jsonb_typeof(val)='string'),true) from jsonb_array_elements(g->'swingRoots') q(val)) is distinct from true
 then return false;end if;
 foreach k in array array['jerryUsed','dodgeFirst'] loop
  if jsonb_typeof(g->k)<>'array' or jsonb_array_length(g->k)<>4 then return false;end if;
  for v in select x from jsonb_array_elements(g->k) x loop
   if jsonb_typeof(v)<>'number' or not (v#>>'{}' ~ '^(-1|[0-9]+)$') or (v#>>'{}')::int>turn_no then return false;end if;
  end loop;
 end loop;
 d:=g->'redirect';
 if d<>'null'::jsonb then
  if jsonb_typeof(d)<>'object' or s#>>'{choice,kind}'<>'g3-octopus' or not (d->>'mover' ~ '^[0-3]$')
   or not (ml_p4g3.game_data(s,'map') ? (d->>'from')) or jsonb_typeof(d->'root')<>'string' then return false;end if;
 end if;
 for b in select x from jsonb_array_elements(g->'barrage') x loop
  a:=(b->>'actor')::int;
  if jsonb_typeof(b)<>'object' or a not between 0 and 3 or s->'players'->a->>'character'<>'god-012' or (s->'players'->a->>'hp')::numeric<>0
   or not (ml_p4g3.game_data(s,'map') ? (b->>'origin')) or (b->>'death')::int<1 or (b->>'ap')::int<0 or (b->>'sent')::int<0
   or jsonb_typeof(b->'cards')<>'array' or not (ml_p4g3.game_data(s,'allCards') @> (b->'cards'))
   or not ml_p4g3.g2_seats(b->'candidates',s->'order',1,3)
   then return false;end if;
  if b->'targets'<>'null'::jsonb then
   if not ml_p4g3.g2_seats(b->'targets',b->'candidates',1,3) then return false;end if;
  end if;
 end loop;
 return (select count(*)=count(distinct (x->>'actor')||':'||(x->>'death')) from jsonb_array_elements(g->'barrage') q(x));
exception when others then return false;
end$$;
