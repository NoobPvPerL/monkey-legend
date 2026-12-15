-- Only opt-ins are persisted. No column changes, row updates or data backfill for v1-v25 rooms.
create table if not exists ml_private.p4g1_rooms(
 room_id uuid primary key references ml_private.rooms(id) on delete cascade
);
alter table ml_private.p4g1_rooms enable row level security;
revoke all on ml_private.p4g1_rooms from public,anon,authenticated;

create or replace function ml_p4g1.g1_configured(room_id uuid) returns boolean
language sql stable set search_path=pg_catalog as $$
 select exists(select 1 from ml_private.p4g1_rooms r where r.room_id=$1)
$$;

create or replace function ml_p4g1.g1_require_catalog() returns void
language plpgsql stable set search_path=pg_catalog as $$
begin
 perform ml_p4g1.need(public.ml_health() @> '{"ok":true,"p4G1Ready":true,"godDefinitions":4}'::jsonb,'G1神牌目录无效');
end$$;

create or replace function ml_p4g1.g1_initial() returns jsonb language sql immutable set search_path=pg_catalog as $$
 select '{"allPoison":false,"banned":[[],[],[],[]],"imagineTurn":-1,"selfReclaims":[[],[],[],[]],"declarations":[]}'::jsonb
$$;

create or replace function ml_p4g1.g1_valid(s jsonb) returns boolean language plpgsql stable set search_path=pg_catalog as $$
declare g jsonb:=s#>'{p4,g1}';p jsonb;j jsonb;a integer;id text;d jsonb;deaths jsonb;cells jsonb;banned jsonb;reclaimed jsonb;
begin
 perform ml_p4g1.need(s->>'version'='web-v0.1.26' and not s ? 'godSpawn' and jsonb_typeof(g->'allPoison')='boolean'
  and (select count(*)=5 from jsonb_object_keys(g)) and (g->>'allPoison'='false' or s->'safe'='[]'::jsonb)
  and jsonb_array_length(g->'banned')=4 and jsonb_array_length(g->'selfReclaims')=4
  and jsonb_typeof(g->'declarations')='array' and jsonb_typeof(g->'imagineTurn')='number'
  and (g->>'imagineTurn')::int between -1 and (s#>>'{stage3,turn}')::int,'神牌局状态无效');
 for d in select value from jsonb_array_elements(g->'declarations') loop
  perform ml_p4g1.need(jsonb_typeof(d->'serial')='number' and (d->>'serial')::bigint between 0 and 9007199254740991
   and jsonb_typeof(d->'card')='string' and s->'order' @> jsonb_build_array(d->'actor')
   and jsonb_typeof(d->'accepted')='array' and s->'order' @> (d->'accepted')
   and (select count(distinct value)=count(*) from jsonb_array_elements(d->'accepted')),'神牌回收声明无效');
 end loop;
 for a in 0..3 loop
  p:=s->'players'->a; id:=p->>'character'; j:=p->'godState';
  banned:=g->'banned'->a;reclaimed:=g->'selfReclaims'->a;
  perform ml_p4g1.need((p->>'seat')::int=a and jsonb_typeof(banned)='array'
   and '["帝汶","外星","搏击操"]'::jsonb @> banned and jsonb_typeof(reclaimed)='array'
   and (reclaimed='[]'::jsonb or ml_p4g1.game_data(s,'allCards') @> reclaimed)
   and (select count(distinct value)=count(*) from jsonb_array_elements(banned))
   and (select count(distinct value)=count(*) from jsonb_array_elements(reclaimed)),'神牌座位无效');
  if id in ('god-003','god-006','god-009','god-010') then
   select coalesce(jsonb_agg(e->'id' order by n),'[]') into deaths
     from jsonb_array_elements(j->'events') with ordinality f(e,n) where e->>'kind'='death';
   perform ml_p4g1.need(jsonb_typeof(j)='object' and jsonb_typeof(j->'dying')='boolean' and jsonb_typeof(j->'eliminated')='boolean'
    and jsonb_typeof(j->'firstZero')='boolean' and j->'awakenings'='0'::jsonb and jsonb_typeof(j->'events')='array'
    and not exists(select 1 from jsonb_array_elements(j->'events') with ordinality f(e,n)
     where e->'id' is distinct from to_jsonb(n) or coalesce(e->>'kind','') not in ('loss','first-zero','death'))
    and (select count(*) from jsonb_array_elements(j->'events') e where e->>'kind'='first-zero')=(j->>'firstZero')::boolean::int
    and j->'confirmedDeaths'=to_jsonb(jsonb_array_length(deaths)) and deaths=j->'settled'
    and jsonb_typeof(j->'snapshots')='array' and deaths=(select coalesce(jsonb_agg(e->'id' order by n),'[]')
      from jsonb_array_elements(j->'snapshots') with ordinality f(e,n))
    and (case when p ? 'godBirth' then ml_p4g1.game_data(s,'map')->(p->>'godBirth')->>'terrain'='land'
     else p->>'cell'='' and s#>>'{choice,kind}' in ('h-birth','god-birth') and (p->>'hp')::numeric>0
      and s#>array['stage4','offMap',a::text]='true'::jsonb and s#>'{stage3,starts}'='[0,0,0,0]'::jsonb
      and not exists(select 1 from jsonb_array_elements(s->'players') b where b->'hand' is distinct from '[]'::jsonb)
     end),'神牌生命周期无效');
  else
   perform ml_p4g1.need(not p ?| array['godState','godBirth'],'普通角色不能拥有神牌状态');
  end if;
 end loop;
 if s#>>'{choice,kind}'='god-birth' then
  select v::int into a from jsonb_array_elements_text(s->'order') with ordinality t(v,n)
    where s->'players'->(v::int) ? 'godState' and not s->'players'->(v::int) ? 'godBirth' order by n limit 1;
  cells:=ml_p4g1.g0_spawn_cells(s,a);
  perform ml_p4g1.need(s#>'{choice,actor}'=to_jsonb(a) and s#>'{choice,paused}'='true'::jsonb
   and jsonb_array_length(cells)>0 and cells=s#>'{choice,cells}','神牌出生窗口无效');
 end if;
 return true;
exception when others then return false;
end$$;

-- The ordinary custom birth resolves first; the remaining gods use the actual action order.
create or replace function ml_p4g1.g1_birth(s jsonb,at double precision) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
declare a integer;cells jsonb;
begin
 for a in select value::int from jsonb_array_elements_text(s->'order') loop
  if s->'players'->a ? 'godState' and not s->'players'->a ? 'godBirth' then
   cells:=ml_p4g1.g0_spawn_cells(s,a);
   perform ml_p4g1.need(jsonb_array_length(cells)>0,'神牌出生没有合法空陆地');
   return ml_p4g1.select_choice(s,'god-birth',a,at,jsonb_build_object('cells',cells));
  end if;
 end loop;
 return s;
end$$;

create or replace function ml_p4g1.g1_choose(s jsonb,cmd jsonb,at double precision,timeout boolean) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
declare c jsonb:=s->'choice';a integer:=(c->>'actor')::int;cells jsonb;cell text:=cmd->>'cell';i integer;
begin
 perform ml_p4g1.need(cmd->'choice'=c->'id' and cmd->'actor'=c->'actor','选择窗口或操作者无效');
 if not timeout then
  perform ml_p4g1.need(not exists(select 1 from jsonb_object_keys(cmd) k where k not in
    ('type','id','revision','actor','choice',case when c->>'kind'='god-birth' then 'cell' else 'accept' end)),'神牌选择含额外字段');
 end if;
 if c->>'kind'='god-birth' then
  cells:=ml_p4g1.g0_spawn_cells(s,a);
  if timeout then
   s:=ml_p4g1.int(s,jsonb_array_length(cells));cell:=cells->>(s->>'_int')::int;s:=s-'_int';
  end if;
  perform ml_p4g1.need(cells ? cell and c->'cells' ? cell,'请选择合法空陆地');
  s:=jsonb_set(s,array['players',a::text,'cell'],to_jsonb(cell));
  s:=jsonb_set(s,array['players',a::text,'godBirth'],to_jsonb(cell));
  s:=jsonb_set(s,array['stage4','offMap',a::text],'false');
 else
  perform ml_p4g1.need(c->>'kind'='god-reclaim' and jsonb_typeof(cmd->'accept')='boolean','请确认是否声明');
  if cmd->'accept'='true'::jsonb then s:=ml_p4g1.g1_accept(s,a);end if;
 end if;
 if timeout then s:=ml_p4g1.emit(s,'timeout',ml_p4g1.name(s,a)||' 选择超时：'||ml_p4g1.p3h_choice_label(c->>'kind'));end if;
 s:=s||jsonb_build_object('choice',null,'phase','resolving');
 if c->>'kind'='god-birth' then
  s:=ml_p4g1.g1_birth(s,at);
  if s->'choice'<>'null'::jsonb then return s;end if;
  for i in 0..3 loop s:=ml_p4g1.draw(s,i,4);end loop;
  return ml_p4g1.start_round(s,at);
 end if;
 s:=ml_p4g1.pump(s,at);
 if s->'choice'='null'::jsonb and s->'queue'='[]'::jsonb and s->>'phase'='resolving' and s->'movement'='null'::jsonb and ml_p4g1.stage3_alive(s,(s->>'active')::int) then s:=ml_p4g1.resume(jsonb_set(s,'{phase}','"action"'),at);end if;
 return s;
end$$;

create or replace function ml_p4g1.g1_tag(id text) returns text language sql immutable set search_path=pg_catalog as $$
 select case id when 'god-006' then '帝汶' when 'god-009' then '外星' when 'god-010' then '搏击操' end
$$;

create or replace function ml_p4g1.g1_fall(s jsonb,a integer) returns jsonb language plpgsql stable set search_path=pg_catalog as $$
declare p jsonb:=s->'players'->a; other jsonb; tag text:=ml_p4g1.g1_tag(p->>'character');b integer;v jsonb;
begin
 s:=ml_p4g1.g0_before_death(s,a);
 if (p->>'hp')::numeric>0 or p->'eliminated'<>'null'::jsonb then return s;end if;
 s:=ml_p4g1.g0_settle(s,a,jsonb_array_length(s->'players'->a->'godState'->'events'));
 if p->>'character'='god-003' then
  return jsonb_set(jsonb_set(s,'{p4,g1,allPoison}','true'),'{safe}','[]');
 end if;
 for b in 0..3 loop
  other:=s->'players'->b;v:=s#>array['p4','g1','banned',b::text];
  if b<>a and (s->>'mode'='ffa' or p->'team'<>other->'team') and not v ? tag
    and ml_p4g1.character_effect_allowed(jsonb_build_object('origin','role-locked','actor',a),b,other->>'character') then
   s:=jsonb_set(s,array['p4','g1','banned',b::text],v||jsonb_build_array(tag));
  end if;
 end loop;
 return s;
end$$;

create or replace function ml_p4g1.g1_gifts(s jsonb,a integer,start_gain boolean) returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare b integer;n integer;role text;family text;
begin
 if not ml_p4g1.stage4_on_board(s,a) then return s;end if;
 for b in select value::int from jsonb_array_elements_text(s->'order') loop
  if not ml_p4g1.stage4_on_board(s,b) then continue; end if;
  role:=s->'players'->b->>'character';
  if role='god-003' then n:=1;
  elsif a=b and role in ('god-006','god-009') then
   family:=case when role='god-006' then '帝汶家族' else '机械猴子' end;
   select count(*) into n from generate_series(0,3) t(i) where ml_p4g1.stage4_on_board(s,i) and s->'players'->i->>'faction'=family;
  else continue;
  end if;
  if n>0 then
   if s#>>array['stage4','drawBlocked',b::text]<>'true' then s:=ml_p4g1.draw(s,b,n);end if;
   if a<>b or start_gain then s:=ml_p4g1.stage3_gain_ap(s,b,n)-'_gain';end if;
  end if;
 end loop;
 return s;
end$$;

create or replace function ml_p4g1.g1_initialize(s jsonb) returns jsonb language plpgsql immutable set search_path=pg_catalog as $$
declare a integer;
begin
 for a in 0..3 loop
  if s->'players'->a ? 'godState' then s:=jsonb_set(s,array['stage4','offMap',a::text],'true');end if;
 end loop;
 return jsonb_set(s,'{p4,g1}',ml_p4g1.g1_initial());
end$$;

-- Submission uses the effective identity. Do not inspect discarded materials, translated titles or equipment names.
create or replace function ml_p4g1.g1_banned(s jsonb,a integer,definition text) returns boolean
language sql stable set search_path=pg_catalog as $$
 select exists(select 1 from jsonb_array_elements_text(s#>array['p4','g1','banned',a::text]) t(tag)
  where ml_p4g1.game_data(s,'cardTags')->definition ? tag)
$$;

create or replace function ml_p4g1.g1_eligible(s jsonb,c jsonb,a integer) returns boolean
language sql stable set search_path=pg_catalog as $$
 select coalesce(ml_p4g1.stage4_on_board(s,a)
  and (not c ? 'g1Power' or c->'actor'<>to_jsonb(a))
  and ml_p4g1.game_data(s,'cardTags')->(c->>'definition') ? ml_p4g1.g1_tag(s->'players'->a->>'character')
  and not (c->'actor'=to_jsonb(a) and c->'actor'=s->'active' and s#>array['p4','g1','selfReclaims',a::text] ? (c->>'card')),false)
$$;

create or replace function ml_p4g1.g1_submission(s jsonb,c jsonb) returns jsonb
language plpgsql stable set search_path=pg_catalog as $$
declare active jsonb:=s#>'{p4,g1,declarations}';jobs jsonb:='[]';a integer;ignored jsonb;
begin
 if c#>>'{g,copy}'='2' then
  select d->'accepted' into ignored from ml_p4g1.arr(active) d where d->'card'=c->'card';
  if ignored is not null then s:=jsonb_set(s,'{cardStack,stack,-1,cancelled}',ignored);end if;
 else
  for a in select value::int from jsonb_array_elements_text(s->'order') loop
   if ml_p4g1.g1_eligible(s,c,a) then
    jobs:=jobs||jsonb_build_array(ml_p4g1.stage3_task('g1-claim',jsonb_build_object('serial',c->'serial','actor',a)));
   end if;
  end loop;
  if jobs<>'[]'::jsonb and not c ? 'g1Power' then
   s:=jsonb_set(s,'{p4,g1,declarations}',active||jsonb_build_object('serial',c->'serial','card',c->'card','actor',c->'actor','accepted','[]'::jsonb));
  end if;
 end if;
 return s||jsonb_build_object('_g1Jobs',jobs);
end$$;

create or replace function ml_p4g1.g1_claim(s jsonb,t jsonb,at double precision) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
declare c jsonb:=s#>'{cardStack,stack,-1}';a integer:=(t->>'actor')::int;
begin
 if t->'serial'=c->'serial' and ml_p4g1.g1_eligible(s,c,a) then
  return ml_p4g1.select_choice(s,'god-reclaim',a,at,jsonb_build_object('source',c->'actor','data',jsonb_build_object('card',c->'card')));
 end if;
 return s;
end$$;

create or replace function ml_p4g1.g1_accept(s jsonb,a integer) returns jsonb
language plpgsql stable set search_path=pg_catalog as $$
declare c jsonb:=s#>'{cardStack,stack,-1}';idx integer;accepted jsonb;
begin
 -- A virtual event can only grant self-immunity to another eligible actor.
 -- It has no physical identity, ownership declaration, or retrieval.
 if c ? 'g1Power' then
  perform ml_p4g1.need(ml_p4g1.g1_eligible(s,c,a) and not c->'cancelled' @> jsonb_build_array(a)
   and s#>'{choice,source}'=c->'actor' and s#>'{choice,data,card}'=c->'card','神牌无视窗口已过期');
  return jsonb_set(s,'{cardStack,stack,-1,cancelled}',(c->'cancelled')||jsonb_build_array(a));
 end if;
 select n-1,d->'accepted' into idx,accepted from jsonb_array_elements(s#>'{p4,g1,declarations}') with ordinality q(d,n)
  where d->'serial'=c->'serial' and d->'card'=c->'card';
 perform ml_p4g1.need(idx is not null and not accepted @> jsonb_build_array(a) and ml_p4g1.g1_eligible(s,c,a)
  and s#>'{choice,source}'=c->'actor' and s#>'{choice,data,card}'=c->'card','神牌回收窗口已过期');
 s:=jsonb_set(s,array['p4','g1','declarations',idx::text,'accepted'],accepted||jsonb_build_array(a));
 return jsonb_set(s,'{cardStack,stack,-1,cancelled}',(c->'cancelled')||jsonb_build_array(a));
end$$;

-- Close exactly once, after the final physical copy. The original gear detach
-- path collapses paired parts into a single discard, keeping its loss callbacks.
create or replace function ml_p4g1.g1_close(s jsonb,c jsonb) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
declare active jsonb:=s#>'{p4,g1,declarations}';owner integer;idx integer;card text:=c->>'card';a integer;
 gear text;snapshot jsonb;losses jsonb:='[]';locations integer:=0;zone text[];
begin
 if c ? 'g1Power' or (c#>>'{g,copy}'='1' and s->'resolving' ? (c->>'card')) then return s;end if;
 select n-1,(d#>>'{accepted,0}')::int into idx,owner from jsonb_array_elements(active) with ordinality q(d,n)
  where d->'card'=c->'card';
 if idx is null then return s;end if;
 s:=jsonb_set(s,'{p4,g1,declarations}',active-idx);
 if owner is null or not ml_p4g1.stage4_on_board(s,owner) then return s;end if;
 perform ml_p4g1.need(not exists(select 1 from ml_p4g1.arr(s#>'{cardStack,stack}') x where x->>'card'=card)
  and not s->'resolving' ? card,'神牌实体仍在结算');
 for a in select value::int from jsonb_array_elements_text(s->'order') loop
  for gear in select value from jsonb_array_elements_text(s#>array['stage3','equipment',a::text]) loop
   if gear=card or ml_p4g1.p3g_piece_physical(s,gear)=card then
    snapshot:=ml_p4g1.stage4_gear_snapshot(s,a,gear);
    s:=ml_p4g1.stage4_gear_detach(s,a,snapshot,true);
    losses:=losses||jsonb_build_array(ml_p4g1.stage3_task('gear-loss',jsonb_build_object('actor',a,'data',snapshot)));
   end if;
  end loop;
 end loop;
 for a in -1..3 loop
  zone:=case when a=-1 then array['discard'] else array['players',a::text,'hand'] end;
  if s#>zone ? card then
   locations:=locations+1;s:=jsonb_set(s,zone,(s#>zone)-card);
  end if;
 end loop;
 perform ml_p4g1.need(locations=1,'神牌回收实体归属异常');
 zone:=array['players',owner::text,'hand'];
 s:=jsonb_set(s,zone,(s#>zone)||jsonb_build_array(card));
 if to_jsonb(owner)=c->'actor' and c->'actor'=s->'active' then
  zone:=array['p4','g1','selfReclaims',owner::text];
  s:=jsonb_set(s,zone,(s#>zone)||jsonb_build_array(card));
 end if;
 return ml_p4g1.stage3_prepend(s,losses);
end$$;

create or replace function ml_p4g1.g1_actions(s jsonb,a integer) returns jsonb language plpgsql stable set search_path=pg_catalog as $$
declare p jsonb:=s->'players'->a;targets jsonb:='[]';
begin
 if p->>'character'='god-010' and s->>'phase'='action' and s->'choice'='null'::jsonb and s->'active'=to_jsonb(a)
  and ml_p4g1.stage4_on_board(s,a) and ml_p4g1.p3h_active_allowed(s,a) and s#>>array['stage3','breadBlocked',a::text]='false'
  and s#>'{p4,g1,imagineTurn}'<>s#>'{stage3,turn}' and jsonb_array_length(p->'hand')>0 and (p->>'ap')::int>=2
  and not ml_p4g1.g1_banned(s,a,'basic-004') then
  -- Only relax the team target filter; course eligibility uses the real game mode.
  select coalesce(jsonb_agg(v order by n),'[]') into targets
  from jsonb_array_elements(ml_p4g1.p4d_targets_base(jsonb_set(s,'{mode}','"ffa"'),a,'basic-004')) with ordinality q(v,n)
  where ml_p4g1.p4d_attack_allowed(s,a,(v#>>'{}')::int,'basic-004');
 end if;
 return jsonb_build_object('imagine',jsonb_build_object('available',jsonb_array_length(targets)>0,'targets',targets));
end$$;

create or replace function ml_p4g1.g1_imagine(s jsonb,cmd jsonb,at double precision) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
declare a integer:=(cmd->>'actor')::int;action jsonb:=ml_p4g1.g1_actions(s,a)->'imagine';cards jsonb:=cmd->'cards';targets jsonb:=cmd->'targets';
 p jsonb:=s->'players'->a;power integer;definition text;effect jsonb;exposed jsonb;serial jsonb;hand jsonb;
begin
 perform ml_p4g1.need(action->'available'='true'::jsonb and not exists(select 1 from jsonb_object_keys(cmd) k
  where k not in ('id','actor','revision','type','kind','cards','targets')),'想象一下当前不可用或字段无效');
 perform ml_p4g1.need(jsonb_typeof(cards)='array' and jsonb_array_length(cards) between 1 and 191 and p->'hand' @> cards
  and not exists(select 1 from ml_p4g1.arr(cards) x where jsonb_typeof(x)<>'string')
  and (select count(distinct x) from ml_p4g1.arr(cards) x)=jsonb_array_length(cards),'想象一下须弃置不同的本人手牌');
 perform ml_p4g1.need(jsonb_typeof(targets)='array' and jsonb_array_length(targets) between 1 and 3 and action->'targets' @> targets
  and not exists(select 1 from ml_p4g1.arr(targets) x where jsonb_typeof(x)<>'number')
  and (select count(distinct x) from ml_p4g1.arr(targets) x)=jsonb_array_length(targets),'想象一下目标不合法');
 power:=jsonb_array_length(cards)+1;definition:=case when power=2 then 'basic-004' else 'basic-005' end;
 effect:=ml_p4g1.stage4_attack_effect(s,a,definition,jsonb_build_object('origin','role-active','actor',a,'faction',p->'faction',
  'roleModifiers',jsonb_build_array(jsonb_build_object('actor',a,'kind','conversion'))));
 exposed:=ml_p4g1.stage3_jj_targets(s,a,definition,ml_p4g1.playtest_north_targets(s,targets),effect);
 perform ml_p4g1.playtest_north_targets(s,exposed->'targets');
 s:=ml_p4g1.p3d_pay(s,a,2);
 select coalesce(jsonb_agg(v order by n),'[]') into hand from jsonb_array_elements(p->'hand') with ordinality q(v,n) where not cards ? (v#>>'{}');
 s:=ml_p4g1.exercise_discard(jsonb_set(s,array['players',a::text,'hand'],hand),cards);
 s:=jsonb_set(s,'{p4,g1,imagineTurn}',s#>'{stage3,turn}');
 s:=jsonb_set(s,'{clock}',jsonb_build_object('remaining',60000,'since',at));
 s:=ml_p4g1.stage3_begin_card(s,a,'',definition,exposed->'targets',exposed->'effect',at,null,power);
 s:=ml_p4g1.p4c_paid(s,2);serial:=s#>'{cardStack,stack,-1,serial}';
 s:=jsonb_set(s,array['players',a::text,'attacks'],to_jsonb((p->>'attacks')::int+1));
 s:=ml_p4g1.emit(s,'play','S'||(a+1)||' 想象一下：弃'||(power-1)||'张牌，支付2AP，发动搏击操'||power,
   jsonb_build_object('actor',a,'targets',exposed->'targets'));
 s:=jsonb_set(s,'{phase}','"resolving"');
 return ml_p4g1.stage3_prepend(s,jsonb_build_array(ml_p4g1.stage3_task('counter',jsonb_build_object('serial',serial)),
   ml_p4g1.stage3_task('continue',jsonb_build_object('serial',serial))));
end$$;
