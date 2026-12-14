-- G2 private authority. Keep the local trial hard-disabled until complete.
create or replace function ml_p4g2.g2_authority_complete() returns boolean
language sql immutable set search_path=pg_catalog as $$select true$$;

create or replace function ml_p4g2.g2_require_catalog() returns void language plpgsql stable set search_path=pg_catalog as $$
begin
 perform ml_p4g2.need(public.ml_health() @> '{"ok":true,"p4G2Ready":true,"godDefinitions":8}'::jsonb,'G2神牌目录无效');
end$$;

create or replace function ml_p4g2.g2_initialize(s jsonb) returns jsonb language sql immutable set search_path=pg_catalog as $$
 select jsonb_set(s,'{p4,g2}','{
  "opportunities":[0,0,0,0],"births":null,"fallShield":[0,0,0,0],
  "memory":[[],[],[],[]],"skip":[null,null,null,null],"guards":[[],[],[],[]],
  "silence":[[],[],[],[]],"used":[{"seal":-1,"guard":-1,"contest":-1},{"seal":-1,"guard":-1,"contest":-1},
  {"seal":-1,"guard":-1,"contest":-1},{"seal":-1,"guard":-1,"contest":-1}],"serial":0,"echo":null,"passed":{}}')
$$;

create or replace function ml_p4g2.g2_births(s jsonb) returns jsonb language sql immutable set search_path=pg_catalog as $$
 select case when s#>'{p4,g2,births}'='null'::jsonb then jsonb_set(s,'{p4,g2,births}',
  (select jsonb_agg(v->'cell' order by n) from jsonb_array_elements(s->'players') with ordinality p(v,n))) else s end
$$;

create or replace function ml_p4g2.g2_opportunity(s jsonb,a integer) returns integer language sql immutable set search_path=pg_catalog as $$
 select (s#>>array['p4','g2','opportunities',a::text])::int
$$;

create or replace function ml_p4g2.g2_shield(s jsonb,a integer) returns numeric language sql immutable set search_path=pg_catalog as $$
 select (s->'players'->a->>'shield')::numeric+(s#>>array['p4','g2','fallShield',a::text])::numeric
$$;

create or replace function ml_p4g2.g2_block(s jsonb,a integer,amount numeric) returns jsonb language plpgsql immutable set search_path=pg_catalog as $$
declare path text[]:=array['p4','g2','fallShield',a::text];p jsonb:=s->'players'->a;
 reserve numeric:=(s#>>path)::numeric;extra numeric:=least(reserve,amount);
 normal numeric:=least((p->>'shield')::numeric,greatest(0,amount-extra));
begin
 s:=jsonb_set(s,path,to_jsonb(reserve-extra));
 s:=jsonb_set(s,array['players',a::text,'shield'],to_jsonb((p->>'shield')::numeric-normal));
 return s||jsonb_build_object('_g2Blocked',extra+normal);
end$$;

create or replace function ml_p4g2.g2_protected(s jsonb,a integer,src integer,course boolean default false)
returns boolean language sql stable set search_path=pg_catalog as $$
 select coalesce(src is not null and src<>a and not course and exists(
  select 1 from jsonb_array_elements(s#>array['p4','g2','guards',a::text]) v
  where (s->'players'->((v->>'source')::int)->>'hp')::numeric>0
    and (v->>'until')::int>ml_p4g2.g2_opportunity(s,(v->>'source')::int)),false)
$$;

create or replace function ml_p4g2.g2_silenced(s jsonb,a integer) returns boolean language sql immutable set search_path=pg_catalog as $$
 select coalesce(jsonb_array_length(s#>array['p4','g2','silence',a::text])>0,false)
$$;

create or replace function ml_p4g2.g2_clear_guard(s jsonb,a integer,dead boolean) returns jsonb language plpgsql immutable set search_path=pg_catalog as $$
declare b integer;p text[];
begin
 for b in 0..3 loop
  p:=array['p4','g2','guards',b::text];
  s:=jsonb_set(s,p,(select coalesce(jsonb_agg(v order by n),'[]'::jsonb) from jsonb_array_elements(s#>p) with ordinality t(v,n)
    where v->'source'<>to_jsonb(a) or (not dead and (v->>'until')::int>ml_p4g2.g2_opportunity(s,a))));
 end loop;
 return s;
end$$;

create or replace function ml_p4g2.g2_end_opportunity(s jsonb,a integer) returns jsonb language sql immutable set search_path=pg_catalog as $$
 select jsonb_set(s,array['p4','g2','silence',a::text],(select coalesce(jsonb_agg(v order by n),'[]')
  from jsonb_array_elements(s#>array['p4','g2','silence',a::text]) with ordinality t(v,n)
  where v->'until'='null'::jsonb or (v->>'until')::int>ml_p4g2.g2_opportunity(s,a)))
$$;

create or replace function ml_p4g2.g2_begin_opportunity(s jsonb,a integer) returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare p text[]:=array['p4','g2','opportunities',a::text];n integer;skip text[]:=array['p4','g2','skip',a::text];
begin
 if not ml_p4g2.stage3_alive(s,a) then return s||jsonb_build_object('_g2Skip',false);end if;
 n:=(s#>>p)::int+1;s:=ml_p4g2.g2_clear_guard(jsonb_set(s,p,to_jsonb(n)),a,false);
 if ((s#>skip)->>'at')::int<=n then
  s:=ml_p4g2.g2_end_opportunity(jsonb_set(s,skip,'null'),a);
  return s||jsonb_build_object('_g2Skip',true);
 end if;
 return s||jsonb_build_object('_g2Skip',false);
end$$;

create or replace function ml_p4g2.g2_bath(s jsonb,a integer) returns jsonb language sql immutable set search_path=pg_catalog as $$
 select jsonb_set(jsonb_set(s,array['p4','g2','skip',a::text],'null'),array['p4','g2','silence',a::text],'[]')
$$;

create or replace function ml_p4g2.g2_remembers(s jsonb,a integer,src jsonb) returns boolean language sql immutable set search_path=pg_catalog as $$
 select coalesce(exists(select 1 from jsonb_array_elements(s#>array['p4','g2','memory',a::text]) v
  where v->'identity'=src->'identity' and v->'root'<>src->'root'),false)
$$;

create or replace function ml_p4g2.g2_strong_hurt(s jsonb,a integer,src jsonb) returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare n integer; p text[]:=array['p4','g2','memory',a::text];
begin
 if not ml_p4g2.stage4_on_board(s,a) or s->'players'->a->>'character'<>'god-005' then return s;end if;
 s:=ml_p4g2.p3g_owned_die(s,'Looking my eyes',a);n:=(s->>'_roll')::int;s:=s-'_roll';
 if n<=4 then return jsonb_set(s,array['players',a::text,'shield'],to_jsonb(least(2,(s->'players'->a->>'shield')::numeric+1)));end if;
 if src->>'identity' is not null and src ? 'root' and not exists(select 1 from jsonb_array_elements(s#>p) v where v->'identity'=src->'identity') then
  s:=jsonb_set(s,p,(s#>p)||jsonb_build_array(jsonb_build_object('identity',src->'identity','root',src->'root')));
 end if;
 return s;
end$$;

create or replace function ml_p4g2.g2_projection(s jsonb) returns jsonb language sql immutable set search_path=pg_catalog as $$
 select (s#>'{p4,g2}')-'serial'-'used'-'fallShield'-'memory'-'passed'-'echo'
$$;

create or replace function ml_p4g2.g2_player(s jsonb,p jsonb) returns jsonb language sql immutable set search_path=pg_catalog as $$
 select p||jsonb_build_object('fallShield',s#>array['p4','g2','fallShield',p->>'seat'],
  'effectiveShield',ml_p4g2.g2_shield(s,(p->>'seat')::int))
$$;


create or replace function ml_p4g2.g2_skill_source(s jsonb,a integer,id text,active boolean default true) returns jsonb
language plpgsql immutable set search_path=pg_catalog as $$
declare n integer:=(s#>>'{p4,g2,serial}')::int+1;
begin
 perform ml_p4g2.need(id ~ '^[a-z0-9]+(-[a-z0-9]+)*$','无效的G2技能身份');
 return jsonb_set(s,'{p4,g2,serial}',to_jsonb(n))||jsonb_build_object('_g2Source',
  jsonb_build_object('identity','skill:'||id,'root',n,'source',a,'active',active));
end$$;

create or replace function ml_p4g2.g2_stamp_ok(v jsonb) returns boolean language sql immutable set search_path=pg_catalog as $$
 select coalesce(jsonb_typeof(v->'source')='number' and v->>'source' ~ '^[0-3]$' and
  (jsonb_typeof(v->'root')='number' and v->>'root' ~ '^[1-9][0-9]*$'
  or jsonb_typeof(v->'root')='string' and v->>'root' ~ '^(card:[1-9][0-9]*|death:[0-3]:[1-9][0-9]*)$'),false)
$$;
create or replace function ml_p4g2.g2_source_ok(v jsonb) returns boolean language sql immutable set search_path=pg_catalog as $$
 select coalesce((select count(*)=4 from jsonb_object_keys(v)) and ml_p4g2.g2_stamp_ok(v) and jsonb_typeof(v->'active')='boolean'
  and v->>'identity' ~ '^(card:basic-[0-9]{3}|skill:[a-z0-9]+(-[a-z0-9]+)*)$',false)
$$;

create or replace function ml_p4g2.g2_valid(s jsonb) returns boolean language plpgsql stable set search_path=pg_catalog as $$
declare g jsonb:=s#>'{p4,g2}';a integer;k text;v jsonb;j jsonb;amount numeric;n integer;
begin
 perform ml_p4g2.need(jsonb_typeof(g)='object' and (select count(*)=11 from jsonb_object_keys(g)) and
  jsonb_typeof(g->'passed')='object' and g->>'serial' ~ '^(0|[1-9][0-9]*)$' and
  (g->'echo'='null'::jsonb or s#>>'{choice,kind}'='g2-echo' and ml_p4g2.g2_source_ok(g->'echo')),'G2对局字段无效');
 foreach k in array array['opportunities','fallShield','memory','skip','guards','silence','used'] loop
  perform ml_p4g2.need(jsonb_typeof(g->k)='array' and jsonb_array_length(g->k)=4,'G2座位账本无效');
 end loop;
 if g->'births'='null'::jsonb then
  perform ml_p4g2.need(s#>>'{choice,kind}' in ('god-birth','h-birth') and s#>'{stage3,starts}'='[0,0,0,0]'::jsonb,'G2出生快照无效');
 else
  perform ml_p4g2.need(jsonb_array_length(g->'births')=4 and (select count(distinct x)=4 from ml_p4g2.arr(g->'births') x),'G2出生快照无效');
 end if;
 for k,v in select * from jsonb_each(g->'passed') loop
  perform ml_p4g2.need(k ~ '^(card:)?[1-9][0-9]*:[0-3]$' and (v#>>'{}') in ('offered','cancelled'),'G2回复账本无效');
 end loop;
 for a in 0..3 loop
  n:=ml_p4g2.g2_opportunity(s,a);amount:=(g->'fallShield'->>a)::numeric;
  perform ml_p4g2.need(g->'opportunities'->>a ~ '^(0|[1-9][0-9]*)$' and jsonb_typeof(g->'fallShield'->a)='number'
   and amount>=0 and amount*2=trunc(amount*2) and (s->'players'->a->'eliminated'='null'::jsonb or amount=0),'G2机会号或护盾无效');
  if g->'births'<>'null'::jsonb then
   perform ml_p4g2.need(ml_p4g2.game_data(s,'map') ? (g->'births'->>a) and
    (not s->'players'->a ? 'godBirth' or s->'players'->a->'godBirth'=g->'births'->a),'G2出生格无效');
  end if;
  v:=g->'skip'->a;
  perform ml_p4g2.need(v='null'::jsonb or ml_p4g2.g2_stamp_ok(v) and (v->>'at')::int=n+1 and
   (select count(*)=3 from jsonb_object_keys(v)),'G2跳过状态无效');
  v:=g->'used'->a;
  perform ml_p4g2.need((select count(*)=3 from jsonb_object_keys(v)) and not exists(select 1 from unnest(array['seal','guard','contest']) x
    where coalesce(v->>x,'') !~ '^(-1|0|[1-9][0-9]*)$' or (v->>x)::int>(s#>>'{stage3,turn}')::int),'G2技能次数无效');
  foreach k in array array['memory','guards','silence'] loop
   v:=g->k->a;
   perform ml_p4g2.need(jsonb_typeof(v)='array','G2子账本无效');
   for j in select value from jsonb_array_elements(v) loop
    if k='memory' then
     perform ml_p4g2.need(ml_p4g2.g2_source_ok(j||jsonb_build_object('source',a,'active',true))
      and (select count(*)=1 from jsonb_array_elements(v) d where d->'identity'=j->'identity'),'G2免疫账本无效');
    else
     perform ml_p4g2.need(ml_p4g2.g2_stamp_ok(j) and j->'source'<>to_jsonb(a) and (select count(*)=3 from jsonb_object_keys(j))
      and case when k='guards' then (j->>'until')::int=ml_p4g2.g2_opportunity(s,(j->>'source')::int)+1
       else j->'until'='null'::jsonb or (j->>'until')::int in (n,n+1) end
      and (select count(*)=1 from jsonb_array_elements(v) d where d->'source'=j->'source' and (d->'until'='null'::jsonb)=(j->'until'='null'::jsonb)),'G2持续标记无效');
    end if;
   end loop;
  end loop;
 end loop;
 return true;
exception when others then return false;
end$$;

create or replace function ml_p4g2.g2_death_cleanup(s jsonb,a integer) returns jsonb language plpgsql immutable set search_path=pg_catalog as $$
begin
 return ml_p4g2.g2_clear_guard(jsonb_set(s,array['p4','g2','fallShield',a::text],'0'),a,true);
end$$;

create or replace function ml_p4g2.g2_dying(s jsonb,a integer) returns jsonb language plpgsql stable set search_path=pg_catalog as $$
begin
 if s->'players'->a->>'character' in ('god-005','god-007','god-013','god-014') then return ml_p4g2.g0_before_death(s,a);end if;
 return ml_p4g2.g1_fall(s,a);
end$$;

create or replace function ml_p4g2.g2_death_tasks(s jsonb,a integer) returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare p jsonb:=s->'players'->a;event jsonb:=p#>'{godState,events,-1}';c text:=p->>'character';
 root text:='death:'||a||':'||(event->>'id');b integer;enemy boolean;region text;
 tasks jsonb:='[]'; targets jsonb:='[]';
begin
 if c not in ('god-005','god-007','god-013','god-014') then return s||jsonb_build_object('_g2DeathTasks',tasks);end if;
 perform ml_p4g2.need(event->>'kind'='death','G2陨落须先确认死亡');
 s:=ml_p4g2.g0_settle(s,a,(event->>'id')::int);
 region:=ml_p4g2.region_at(s->>'version',p->>'cell');
 for b in select value::int from jsonb_array_elements_text(s->'order') loop
  enemy:=ml_p4g2.enemy(s,a,b);
  if b=a or not ml_p4g2.stage4_on_board(s,b) or enemy=(c='god-005') or
   not ml_p4g2.character_effect_allowed(jsonb_build_object('origin','role-locked','actor',a,'roleModifiers','[]'::jsonb),b,s->'players'->b->>'character') then continue;end if;
  if c='god-005' then
   tasks:=tasks||jsonb_build_array(ml_p4g2.stage3_task('g2-strong-fall',jsonb_build_object('actor',b,'data',jsonb_build_object('source',a,'root',root))));
  elsif c<>'god-007' or coalesce(region=ml_p4g2.region_at(s->>'version',s->'players'->b->>'cell') or
    ml_p4g2.neighbor_for_version(s->>'version',region,ml_p4g2.region_at(s->>'version',s->'players'->b->>'cell')),false) then
   targets:=targets||to_jsonb(b);
  end if;
 end loop;
 if jsonb_array_length(targets)>0 then tasks:=tasks||jsonb_build_array(ml_p4g2.stage3_task(case when c='god-014' then 'g2-xi-return' else 'g2-silence-fall' end,
  jsonb_build_object('actor',a,'data',case when c='god-014' then targets else jsonb_build_object('root',root,'permanent',c='god-007','targets',targets) end)));end if;
 return s||jsonb_build_object('_g2DeathTasks',tasks);
end$$;

create or replace function ml_p4g2.g2_strong_fall(s jsonb,t jsonb) returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare a integer:=(t->>'actor')::int;n integer;path text[]:=array['p4','g2','fallShield',a::text];
begin
 if not ml_p4g2.stage4_on_board(s,a) then return s;end if;
 s:=ml_p4g2.p3g_owned_die(s,'空调的力量',a);n:=(s->>'_roll')::int;s:=s-'_roll';
 s:=jsonb_set(s,path,to_jsonb((s#>>path)::numeric+n));
 return ml_p4g2.emit(s,'shield','S'||(a+1)||' 空调的力量：判定'||n||'，获得'||n||'陨落盾');
end$$;


create or replace function ml_p4g2.g2_allowed(s jsonb,a integer,src jsonb) returns boolean language sql immutable set search_path=pg_catalog as $$
 select not ml_p4g2.g2_remembers(s,a,src) and coalesce(s#>>array['p4','g2','passed',concat(src->>'root',':',a)],'')<>'cancelled'
$$;
create or replace function ml_p4g2.g2_clear(s jsonb,src jsonb) returns jsonb language sql immutable set search_path=pg_catalog as $$
 select case when src->>'root' is not null then jsonb_set(s,'{p4,g2,passed}',(s#>'{p4,g2,passed}') -
  array[(src->>'root')||':0',(src->>'root')||':1',(src->>'root')||':2',(src->>'root')||':3']) else s end
$$;
create or replace function ml_p4g2.g2_can_echo(s jsonb,a integer,src jsonb) returns boolean language sql stable set search_path=pg_catalog as $$
 select (src->>'source')::int<>a and ml_p4g2.stage4_on_board(s,a) and s->'players'->a->>'character'='god-007'
  and (src->>'active'='true' or src->>'identity' like 'card:%') and ml_p4g2.p3h_active_allowed(s,a) and ml_p4g2.g2_allowed(s,a,src)
$$;
create or replace function ml_p4g2.g2_recipients(s jsonb,src jsonb,targets jsonb,after_tasks jsonb) returns jsonb language sql stable set search_path=pg_catalog as $$
 select coalesce((select jsonb_agg(ml_p4g2.stage3_task('g2-echo',jsonb_build_object('actor',v,'data',src)) order by n)
  from jsonb_array_elements(s->'order') with ordinality t(v,n) where targets @> jsonb_build_array(v)
   and ml_p4g2.g2_can_echo(s,(v#>>'{}')::int,src)),'[]')||after_tasks
$$;
create or replace function ml_p4g2.g2_card_targets(c jsonb) returns jsonb language sql immutable set search_path=pg_catalog as $$
 select case when c->'responseTo'='null'::jsonb then c->'targets'
  when c->>'definition' in ('basic-002','basic-028') and c#>'{g2,responseTarget}' is not null
   then jsonb_build_array(c#>'{g2,responseTarget}') else '[]'::jsonb end
$$;
create or replace function ml_p4g2.g2_card_actual(s jsonb,c jsonb,a integer) returns boolean language sql stable set search_path=pg_catalog as $$
 select ml_p4g2.stage4_on_board(s,a) and not c->'cancelled' @> jsonb_build_array(a)
  and ml_p4g2.stage3_card_allowed(s,a,c->>'definition',c->'effect') and ml_p4g2.p4d_recipient(s,c,a)
  and not coalesce(c#>'{stage4,officeExempt}','[]'::jsonb) @> jsonb_build_array(a)
$$;
create or replace function ml_p4g2.g2_actual(s jsonb,a integer,src jsonb) returns boolean language sql stable set search_path=pg_catalog as $$
 select case when src->>'identity' like 'skill:%' then ml_p4g2.character_effect_allowed(
  jsonb_build_object('origin','role-active','actor',src->'source','roleModifiers','[]'::jsonb),a,s->'players'->a->>'character')
 else exists(select 1 from (select s#>'{cardStack,stack,-1}' c) q where c#>'{g2,source,root}'=src->'root'
  and c->>'countered'='false' and ml_p4g2.g2_card_targets(c) @> jsonb_build_array(a) and ml_p4g2.g2_card_actual(s,c,a)) end
$$;
create or replace function ml_p4g2.g2_card_scan(s jsonb,t jsonb) returns jsonb language plpgsql stable set search_path=pg_catalog as $$
declare c jsonb:=s#>'{cardStack,stack,-1}';src jsonb:=c#>'{g2,source}';a integer;actualn jsonb:='[]';jobs jsonb;
begin
 if src is null or c#>>'{g2,checked}'='true' or c->>'countered'='true' then return s||jsonb_build_object('_g2CardQueued',false);end if;
 c:=jsonb_set(c,'{g2,checked}','true');
 for a in select value::int from jsonb_array_elements_text(ml_p4g2.g2_card_targets(c)) loop
  if ml_p4g2.g2_card_actual(s,c,a) then
   actualn:=actualn||to_jsonb(a);
   if not ml_p4g2.g2_allowed(s,a,src) then c:=ml_p4g2.g2_deny(c,a);end if;
  end if;
 end loop;
 s:=jsonb_set(s,'{cardStack,stack,-1}',c);jobs:=ml_p4g2.g2_recipients(s,src,actualn,'[]');
 if jobs='[]'::jsonb then return s||jsonb_build_object('_g2CardQueued',false);end if;
 return ml_p4g2.stage3_prepend(s,jobs||jsonb_build_array(t))||jsonb_build_object('_g2CardQueued',true);
end$$;
create or replace function ml_p4g2.g2_card_close(s jsonb,c jsonb,aborted boolean default false) returns jsonb language sql immutable set search_path=pg_catalog as $$
 select case when c#>>'{g,copy}'='1' and not aborted then s else ml_p4g2.g2_clear(s,c#>'{g2,source}') end
$$;
create or replace function ml_p4g2.g2_step_ok(s jsonb,a integer,cell text) returns boolean language sql stable set search_path=pg_catalog as $$
 select ml_p4g2.stage4_on_board(s,a) and not ml_p4g2.stage3_mount_blocked(s,a)
  and ml_p4g2.distance_for_version(s->>'version',s->'players'->a->>'cell',cell)=1
  and ml_p4g2.stage3_empty_entry(ml_p4g2.stage3_board(s),a,cell,jsonb_build_array(a))
  and ml_p4g2.stage3_can_enter(s,a,cell) and ml_p4g2.playtest_relocation_cell(s,a,s->'players'->a->>'cell',cell)=cell
$$;
create or replace function ml_p4g2.g2_echo_paths(s jsonb,a integer) returns jsonb language sql stable set search_path=pg_catalog as $$
 select coalesce(jsonb_object_agg((u->>'id')||':'||(v->>'id'),jsonb_build_array(u->'id',v->'id')),'{}'::jsonb)
 from ml_p4g2.arr(ml_p4g2.game_data(s,'cells')) u, ml_p4g2.arr(ml_p4g2.game_data(s,'cells')) v
 where ml_p4g2.g2_step_ok(s,a,u->>'id') and u->>'region'<>'山洞' and v->'id'<>s->'players'->a->'cell'
  and ml_p4g2.g2_step_ok(jsonb_set(s,array['players',a::text,'cell'],u->'id'),a,v->>'id')
$$;
create or replace function ml_p4g2.g2_recipient_task(s jsonb,t jsonb,at double precision) returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare a integer:=(t->>'actor')::int;src jsonb:=t->'data';p text[]:=array['p4','g2','passed',concat(src->>'root',':',a)];
begin
 if t->>'action'='g2-echo' then
  if not ml_p4g2.g2_can_echo(s,a,src) or not ml_p4g2.g2_actual(s,a,src) or s#>p is not null then return s;end if;
  s:=jsonb_set(jsonb_set(s,p,'"offered"'),'{p4,g2,echo}',src);
  return ml_p4g2.select_choice(s,'g2-echo',a,at,jsonb_build_object('source',src->'source','data',jsonb_build_object('identity',src->'identity')));
 end if;
 if s->'players'->a->'cell'=src->'from' and ml_p4g2.g2_step_ok(s,a,src->>'to') then
  s:=ml_p4g2.stage3_relocate(s||jsonb_build_object('_eCause',jsonb_build_object('source',a,'root',src->'root')),a,src->>'to',true,false,'move');
  s:=ml_p4g2.stage3_prepend(s,s->'_relocationTasks')-'_relocationTasks';
 end if;
 return s;
end$$;
create or replace function ml_p4g2.g2_recipient_choose(s jsonb,c jsonb,cmd jsonb,at double precision,timeout boolean)
returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare a integer:=(c->>'actor')::int;src jsonb:=s#>'{p4,g2,echo}';p text[]:=array['p4','g2','passed',concat(src->>'root',':',a)];
 n integer;card jsonb:=s#>'{cardStack,stack,-1}';opt jsonb;path jsonb;root text;hp numeric;ceiling numeric;
begin
 if c->>'kind'='g2-echo' then
  perform ml_p4g2.need(timeout or jsonb_typeof(cmd->'accept')='boolean' and
   not exists(select 1 from jsonb_object_keys(cmd) k where k not in ('id','revision','actor','type','choice','accept')),'你说只接受发动确认');
  perform ml_p4g2.need(src<>'null'::jsonb and s#>>p='offered','你说来源已失效');
  s:=jsonb_set(s,'{p4,g2,echo}','null');
  if timeout or cmd->>'accept' is distinct from 'true' or not ml_p4g2.g2_can_echo(s,a,src) or not ml_p4g2.g2_actual(s,a,src) then return s;end if;
  s:=ml_p4g2.p3g_owned_die(s,'你说',a);n:=(s->>'_roll')::int;s:=s-'_roll';
  if n<=2 then
   s:=jsonb_set(s,p,'"cancelled"');
   if src->>'identity' like 'card:%' and card#>'{g2,source,root}'=src->'root' and not card->'cancelled' @> jsonb_build_array(a) then
    s:=jsonb_set(s,'{cardStack,stack,-1}',ml_p4g2.g2_deny(card,a));end if;
  elsif n=3 then
   if s#>>array['stage4','drawBlocked',a::text]<>'true' then s:=ml_p4g2.draw(s,a,2);end if;
  elsif n=4 then
   opt:=ml_p4g2.g2_echo_paths(s,a);
   if opt<>'{}'::jsonb then s:=ml_p4g2.select_choice(s,'g2-echo-move',a,at,jsonb_build_object('options',opt));end if;
  elsif n=5 then s:=ml_p4g2.stage3_gain_ap(s,a,2)-'_gain';
  else
   ceiling:=(s->'players'->a->>'maxHp')::numeric+1;hp:=(s->'players'->a->>'hp')::numeric;
   s:=jsonb_set(s,array['players',a::text,'maxHp'],to_jsonb(ceiling));
   s:=jsonb_set(s,array['players',a::text,'hp'],to_jsonb(hp+greatest(0,least(1,ceiling-coalesce((s#>>array['stage3','f','wounds',a::text])::numeric,0)-hp))));
   s:=ml_p4g2.p3h_observe_hp(s);
   if (s->'players'->a->>'hp')::numeric>hp then s:=ml_p4g2.p3h_cooperate_heal(s,a,(s->'players'->a->>'hp')::numeric-hp);end if;
  end if;
  return ml_p4g2.emit(s,'skill','S'||(a+1)||' 你说：'||case when n<=2 then '本次对我无效' when n=3 then '尝试摸2张牌'
    when n=4 then '可选两步移动' when n=5 then '尝试获得2AP' else '生命上限+1' end);
 end if;
 perform ml_p4g2.need(timeout or (not cmd ? 'option' or jsonb_typeof(cmd->'option')='string') and
   not exists(select 1 from jsonb_object_keys(cmd) k where k not in ('id','revision','actor','type','choice','option')),'你说移动只接受路径选项');
 if timeout or not cmd ? 'option' then return s;end if;
 path:=c->'options'->(cmd->>'option');
 perform ml_p4g2.need(path is not null and path=ml_p4g2.g2_echo_paths(s,a)->(cmd->>'option'),'你说移动路径已失效');
 root:='g2-echo-'||(c->>'id');
 if card ? 'g2' then s:=jsonb_set(s,'{cardStack,stack,-1,g2,recheck}',coalesce(card#>'{g2,recheck}','[]'::jsonb)||to_jsonb(a));end if;
 return ml_p4g2.stage3_prepend(s,jsonb_build_array(
  ml_p4g2.stage3_task('g2-echo-step',jsonb_build_object('actor',a,'data',jsonb_build_object('from',s->'players'->a->'cell','to',path->0,'root',root))),
  ml_p4g2.stage3_task('g2-echo-step',jsonb_build_object('actor',a,'data',jsonb_build_object('from',path->0,'to',path->1,'root',root)))));
end$$;


create or replace function ml_p4g2.g2_skill_targets(s jsonb,a integer,family text) returns jsonb language sql stable set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(v order by n),'[]'::jsonb)
 from jsonb_array_elements(s->'order') with ordinality t(v,n), lateral (select (v#>>'{}')::int b) q
 where b<>a and ml_p4g2.stage4_on_board(s,b)
 and ml_p4g2.character_effect_allowed(jsonb_build_object('origin','role-active','actor',a,'roleModifiers','[]'::jsonb),b,s->'players'->b->>'character')
 and (family='contest' or (ml_p4g2.enemy(s,a,b)=(family='seal')
  and (family<>'seal' or not ml_p4g2.g2_protected(s,b,a))
  and not exists(select 1 from jsonb_array_elements(s#>array['p4','g2','memory',b::text]) m where m->>'identity'='skill:g2-'||family)))
$$;

create or replace function ml_p4g2.g2_actions(s jsonb,a integer) returns jsonb language plpgsql stable set search_path=pg_catalog as $$
declare p jsonb:=s->'players'->a;c text:=p->>'character';turn integer:=(s#>>'{stage3,turn}')::int;
 valid boolean:=s->>'phase'='action' and s->'active'=to_jsonb(a) and s->'choice'='null'::jsonb and ml_p4g2.stage4_on_board(s,a) and ml_p4g2.p3h_active_allowed(s,a);
 seal jsonb:=ml_p4g2.g2_skill_targets(s,a,'seal');guard jsonb:=ml_p4g2.g2_skill_targets(s,a,'guard');
 contest jsonb:=case when c='god-014' then ml_p4g2.g2_skill_targets(s,a,'contest') else '[]'::jsonb end;
 cost integer:=case when c='god-014' then ml_p4g2.stage3_fixed_cost(s,a,2) else 2 end;
begin
 return jsonb_build_object(
  'g2Seal',jsonb_build_object('cost',1,'targets',seal,'available',valid and c='god-013' and (p->>'hp')::numeric>1
   and seal<>'[]'::jsonb and s#>>array['p4','g2','used',a::text,'seal']<>turn::text),
  'g2Guard',jsonb_build_object('cost',1,'targets',guard,'available',valid and c='god-013' and (p->>'hp')::numeric>1
   and guard<>'[]'::jsonb and s#>>array['p4','g2','used',a::text,'guard']<>turn::text),
  'g2Contest',jsonb_build_object('cost',cost,'targets',contest,'available',valid and c='god-014' and (p->>'ap')::numeric>=cost
   and contest<>'[]'::jsonb and s#>>array['p4','g2','used',a::text,'contest']<>turn::text));
end$$;

create or replace function ml_p4g2.g2_seats(v jsonb,candidates jsonb,minn integer,maxn integer) returns boolean language sql immutable set search_path=pg_catalog as $$
 select coalesce(jsonb_typeof(v)='array' and jsonb_array_length(v) between minn and maxn and candidates @> v
  and (select count(distinct x)=count(*) and coalesce(bool_and(jsonb_typeof(x)='number' and x#>>'{}' ~ '^[0-3]$'),true)
  from ml_p4g2.arr(v) x),false)
$$;

create or replace function ml_p4g2.g2_skill(s jsonb,cmd jsonb) returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare a integer:=(cmd->>'actor')::int;kind text:=cmd->>'kind';seal boolean:=kind='g2-seal';contest boolean:=kind='g2-xi-contest';
 act jsonb:=ml_p4g2.g2_actions(s,a)->(case when contest then 'g2Contest' when seal then 'g2Seal' else 'g2Guard' end);
 cost integer:=(act->>'cost')::int;src jsonb;targets jsonb;task jsonb;endtask jsonb;
begin
 perform ml_p4g2.need(act->>'available'='true' and not exists(select 1 from jsonb_object_keys(cmd) k where k not in
  ('type','kind','id','revision','actor') and not(contest and k='targets')),'技能已用、资源不足、技能封禁或字段无效');
 if contest then
  targets:=cmd->'targets';perform ml_p4g2.need(ml_p4g2.g2_seats(targets,act->'targets',1,3),'物化生年一目标、费用或次数不合法');
  s:=ml_p4g2.p3d_pay(s,a,cost);s:=jsonb_set(s,array['p4','g2','used',a::text,'contest'],s#>'{stage3,turn}');
  s:=ml_p4g2.g2_skill_source(s,a,kind);src:=s->'_g2Source';s:=s-'_g2Source';
  task:=ml_p4g2.stage3_task(kind,jsonb_build_object('actor',a,'data',jsonb_build_object('src',src,'targets',targets)));
  endtask:=ml_p4g2.stage3_task('p4c-end','{}');
  s:=ml_p4g2.emit(s,'skill','S'||(a+1)||' 物化生年一：支付'||cost||'AP');
 else
  targets:=act->'targets';s:=ml_p4g2.g2_skill_source(s,a,kind);src:=s->'_g2Source';s:=s-'_g2Source';
  s:=ml_p4g2.p3h_observe_hp(jsonb_set(s,array['players',a::text,'hp'],to_jsonb((s->'players'->a->>'hp')::numeric-1)));
  s:=jsonb_set(s,array['p4','g2','used',a::text,case when seal then 'seal' else 'guard' end],s#>'{stage3,turn}');
  s:=ml_p4g2.emit(s,'skill','S'||(a+1)||case when seal then ' 封印时间' else ' 高唐守护神' end||'：支付1生命');
  task:=ml_p4g2.stage3_task('g2-freezer-apply',jsonb_build_object('actor',a,'data',jsonb_build_object('src',src,'targets',targets,'seal',seal)));
  endtask:=ml_p4g2.stage3_task('p4c-end',jsonb_build_object('actor',a));
 end if;
 return ml_p4g2.p4a_append(jsonb_set(s,'{phase}','"resolving"'),ml_p4g2.g2_recipients(s,src,targets,jsonb_build_array(task,endtask)));
end$$;

create or replace function ml_p4g2.g2_freezer_apply(s jsonb,t jsonb) returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare a integer:=(t->>'actor')::int;b integer;src jsonb:=t#>'{data,src}';seal boolean:=t#>>'{data,seal}'='true';
 path text[];idx integer;list jsonb;
begin
 for b in select value::int from jsonb_array_elements_text(t#>'{data,targets}') loop
  if not ml_p4g2.stage4_on_board(s,b) or not ml_p4g2.g2_allowed(s,b,src) then continue;end if;
  if seal then
   path:=array['p4','g2','skip',b::text];
   if not ml_p4g2.g2_protected(s,b,a) and s#>path='null'::jsonb then
    s:=jsonb_set(s,path,jsonb_build_object('source',a,'root',src->'root','at',ml_p4g2.g2_opportunity(s,b)+1));
   end if;
  elsif ml_p4g2.stage4_on_board(s,a) then
   path:=array['p4','g2','guards',b::text];list:=s#>path;
   select n-1 into idx from jsonb_array_elements(list) with ordinality q(v,n) where v->'source'=to_jsonb(a);
   if idx is null then list:=list||jsonb_build_array(jsonb_build_object('source',a,'root',src->'root','until',ml_p4g2.g2_opportunity(s,a)+1));
   else list:=jsonb_set(list,array[idx::text,'root'],src->'root');end if;
   s:=jsonb_set(s,path,list);
  end if;
 end loop;
 return ml_p4g2.g2_clear(s,src);
end$$;

create or replace function ml_p4g2.g2_contest(s jsonb,t jsonb) returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare a integer:=(t->>'actor')::int;src jsonb:=t#>'{data,src}';chosen jsonb:=t#>'{data,targets}';
 groupn jsonb;groups jsonb;next_groups jsonb;points jsonb;grouped jsonb;b integer;l integer;i integer;dice_n integer;n integer;
 low integer;high integer;hand jsonb;ap integer;reason text;
begin
 select coalesce(jsonb_agg(v order by seq),'[]') into groupn from jsonb_array_elements(s->'order') with ordinality q(v,seq)
 cross join lateral (select (v#>>'{}')::int seat) p where ml_p4g2.stage4_on_board(s,seat) and
 (seat=a or chosen @> jsonb_build_array(v) and ml_p4g2.g2_allowed(s,seat,src) and ml_p4g2.g2_actual(s,seat,src));
 s:=ml_p4g2.g2_clear(s,src);
 if jsonb_array_length(groupn)<2 or not groupn @> jsonb_build_array(a) then return s;end if;
 groups:=jsonb_build_array(groupn);
 for l in 0..3 loop
  next_groups:='[]'::jsonb;reason:=case when l=0 then '物化生年一' else '物化生年一重掷' end;
  for groupn in select value from jsonb_array_elements(groups) loop
   if jsonb_array_length(groupn)<=1 then next_groups:=next_groups||jsonb_build_array(groupn);continue;end if;
   points:='[]'::jsonb;
   for b in select value::int from jsonb_array_elements_text(groupn) loop
    dice_n:=case when a=b then 3 else 1 end;n:=0;
    for i in 1..dice_n loop
     s:=ml_p4g2.p3g_owned_die(s,reason,b);n:=greatest(n,(s->>'_roll')::int);s:=s-'_roll';
    end loop;
    points:=points||jsonb_build_array(jsonb_build_object('value',n,'seat',b));
   end loop;
   select jsonb_agg(seats order by value desc) into grouped from (select v->'value' value,jsonb_agg(v->'seat' order by seq) seats
    from jsonb_array_elements(points) with ordinality q(v,seq) group by v->'value') t;
   next_groups:=next_groups||grouped;
  end loop;
  groups:=next_groups;
  exit when not exists(select 1 from jsonb_array_elements(groups) v where jsonb_array_length(v)>1);
 end loop;
 if jsonb_array_length(groups->0)<>1 or jsonb_array_length(groups->-1)<>1 then
  return ml_p4g2.emit(s,'skill','物化生年一：最高或最低仍并列，不转移资源');
 end if;
 high:=(groups#>>'{0,0}')::int;low:=(groups#>>'{-1,0}')::int;
 if not ml_p4g2.stage4_on_board(s,high) or not ml_p4g2.stage4_on_board(s,low) or not ml_p4g2.g2_allowed(s,low,src) or ml_p4g2.g2_protected(s,low,a) then return s;end if;
 hand:=s->'players'->low->'hand';ap:=(s->'players'->low->>'ap')::int;
 s:=jsonb_set(s,array['players',low::text],(s->'players'->low)||jsonb_build_object('hand','[]'::jsonb,'ap',0));
 s:=jsonb_set(s,array['players',high::text,'hand'],(s->'players'->high->'hand')||hand);
 s:=ml_p4g2.stage3_gain_ap(s,high,ap)-'_gain';
 return ml_p4g2.emit(s,'transfer','物化生年一：S'||(low+1)||' 向 S'||(high+1)||' 转移'||jsonb_array_length(hand)||'张手牌及'||ap||'AP');
end$$;

create or replace function ml_p4g2.g2_melancholy_allowed(s jsonb,a integer,b integer) returns boolean language sql stable set search_path=pg_catalog as $$
 select ml_p4g2.stage4_on_board(s,a) and ml_p4g2.stage4_on_board(s,b) and s->'players'->a->>'character'='god-014'
  and (s->'players'->a->>'hp')::numeric<(s->'players'->a->>'maxHp')::numeric and ml_p4g2.enemy(s,a,b)
  and ml_p4g2.character_effect_allowed(jsonb_build_object('origin','role-locked','actor',a,'roleModifiers','[]'::jsonb),b,s->'players'->b->>'character')
  and ml_p4g2.region_at(s->>'version',s->'players'->a->>'cell')=ml_p4g2.region_at(s->>'version',s->'players'->b->>'cell')
  and ml_p4g2.p4d_damage_allowed(s,jsonb_build_object('target',b,'amount',1,'source',a,'category','response'))
$$;
create or replace function ml_p4g2.g2_end_tasks(s jsonb,a integer) returns jsonb language sql stable set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(ml_p4g2.stage3_task('g2-xi-melancholy',jsonb_build_object('actor',v,'target',a)) order by n),'[]'::jsonb)
 from jsonb_array_elements(s->'order') with ordinality q(v,n) where ml_p4g2.g2_melancholy_allowed(s,(v#>>'{}')::int,a)
$$;
create or replace function ml_p4g2.g2_xi_task(s jsonb,t jsonb,at double precision) returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare a integer:=(t->>'actor')::int;b integer:=(t->>'target')::int;src jsonb;targets jsonb;cell text;
begin
 if t->>'action'='g2-xi-contest' then return ml_p4g2.g2_contest(s,t);end if;
 if t->>'action'='g2-xi-melancholy' then
  if not ml_p4g2.g2_melancholy_allowed(s,a,b) then return s;end if;
  s:=ml_p4g2.g2_skill_source(s,a,'g2-xi-melancholy',false);src:=s->'_g2Source';s:=s-'_g2Source';
  if ml_p4g2.g2_allowed(s,b,src) then
   s:=ml_p4g2.damage(s,jsonb_build_array(jsonb_build_object('target',b,'amount',1,'source',a,'category','response','trueDamage',true,'directHp',true,'g2Source',src)));
   s:=ml_p4g2.stage3_prepend(s,s->'_triggers')-'_triggers';
  end if;
  return s;
 end if;
 if t->>'action'='g2-xi-return' then
  select coalesce(jsonb_agg(v order by n),'[]') into targets from jsonb_array_elements(t->'data') with ordinality q(v,n)
   cross join lateral (select (v#>>'{}')::int seat) x
   where ml_p4g2.stage4_on_board(s,seat) and ml_p4g2.character_effect_allowed(
    jsonb_build_object('origin','role-locked','actor',a,'roleModifiers','[]'::jsonb),seat,s->'players'->seat->>'character');
  if s->'players'->a->>'character'='god-014' and (s->'players'->a->>'hp')::numeric=0 and targets<>'[]'::jsonb then
   return ml_p4g2.select_choice(s,'g2-xi-return',a,at,jsonb_build_object('targets',targets));
  end if; return s;
 end if;
 cell:=s#>>array['p4','g2','births',b::text];
 if cell is not null and ml_p4g2.stage4_on_board(s,b) and s->'players'->b->>'cell'<>cell and not ml_p4g2.g2_protected(s,b,a)
  and ml_p4g2.character_effect_allowed(jsonb_build_object('origin','role-locked','actor',a,'roleModifiers','[]'::jsonb),b,s->'players'->b->>'character')
  and ml_p4g2.p4d_teleport_allowed(s,b,cell) and not exists(select 1 from ml_p4g2.arr(s->'players') q where
   (q->>'seat')::int<>b and q->>'cell'=cell and ml_p4g2.stage4_on_board(s,(q->>'seat')::int))
  and ml_p4g2.stage3_empty_entry(ml_p4g2.stage3_board(s),b,cell,jsonb_build_array(b)) and ml_p4g2.stage3_can_enter(s,b,cell)
  and ml_p4g2.playtest_relocation_cell(s,b,s->'players'->b->>'cell',cell)=cell then
   s:=ml_p4g2.stage3_relocate(s||jsonb_build_object('_eCause',jsonb_build_object('source',a,'root',t#>'{data,root}')),b,cell,false,false,'teleport');
   s:=ml_p4g2.stage3_prepend(s,s->'_relocationTasks')-'_relocationTasks';
 end if;
 return s;
end$$;

create or replace function ml_p4g2.g2_choose(s jsonb,c jsonb,cmd jsonb,at double precision,timeout boolean)
returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare a integer:=(c->>'actor')::int;targets jsonb;tasks jsonb;
begin
 perform ml_p4g2.need(cmd->'choice'=c->'id' and cmd->'actor'=c->'actor','选择窗口或操作者无效');
 if c->>'kind'='g2-xi-return' then
  targets:=case when timeout then '[]'::jsonb else coalesce(cmd->'targets','[]') end;
  perform ml_p4g2.need(s->'players'->a->>'character'='god-014' and (s->'players'->a->>'hp')::numeric=0
   and ml_p4g2.g2_seats(targets,c->'targets',0,3) and (timeout or cmd ? 'targets' and not exists(select 1 from jsonb_object_keys(cmd) k
    where k not in ('type','actor','revision','id','choice','targets'))),'陨落传送目标无效');
  select coalesce(jsonb_agg(ml_p4g2.stage3_task('g2-xi-relocate',jsonb_build_object('actor',a,'target',v,
   'data',jsonb_build_object('root','g2-xi-return-'||(c->>'id')))) order by n),'[]') into tasks
   from jsonb_array_elements(targets) with ordinality q(v,n);
  s:=ml_p4g2.stage3_prepend(s,tasks);
 else
  s:=ml_p4g2.g2_recipient_choose(s,c,cmd,at,timeout);
  if s#>'{choice,id}'<>c->'id' then return s;end if;
 end if;
 if timeout then s:=ml_p4g2.emit(s,'timeout',ml_p4g2.name(s,a)||' 选择超时：'||ml_p4g2.p3h_choice_label(c->>'kind'));end if;
 s:=ml_p4g2.pump(s||jsonb_build_object('choice',null,'phase','resolving'),at);
 if s->'choice'='null'::jsonb and s->'queue'='[]'::jsonb and s->>'phase'='resolving' and s->'movement'='null'::jsonb and ml_p4g2.stage3_alive(s,(s->>'active')::int) then
  s:=ml_p4g2.resume(jsonb_set(s,'{phase}','"action"'),at);
 end if;
 return s;
end$$;

-- Queueable typed adapters for older deliberate role submissions. Their payment
-- remains in the old command handler and no cost is ever refunded by immunity.
create or replace function ml_p4g2.g2_active_jobs(s jsonb,a integer,id text,targets jsonb,jobs jsonb,pre boolean default false)
returns jsonb language plpgsql stable set search_path=pg_catalog as $$
declare src jsonb;resume_jobs jsonb;
begin
 s:=ml_p4g2.g2_skill_source(s,a,id);src:=s->'_g2Source';s:=s-'_g2Source';
 select coalesce(jsonb_agg(v||jsonb_build_object('data',coalesce(v->'data','{}')||jsonb_build_object('src',src)) order by n),'[]')
 into resume_jobs from jsonb_array_elements(jobs) with ordinality q(v,n);
 resume_jobs:=ml_p4g2.g2_recipients(s,src,targets,resume_jobs||jsonb_build_array(ml_p4g2.stage3_task('g2-clear-recipients',jsonb_build_object('data',src))));
 if pre then return ml_p4g2.stage3_prepend(s,resume_jobs);end if;
 return ml_p4g2.p4a_append(s,resume_jobs);
end$$;

create or replace function ml_p4g2.g2_legacy_task(s jsonb,t jsonb,at double precision) returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare a integer:=(t->>'actor')::int;b integer:=(t->>'target')::int;src jsonb:=t#>'{data,src}';action text:=t->>'action';
 path text[]:=array['stage3','h','cooperation','pending'];d jsonb:=s#>path;countn integer;hand jsonb;card jsonb;
begin
 if action='g2-clear-recipients' then return ml_p4g2.g2_clear(s,t->'data');end if;
 if action='g2-lemon-support' then
  for b in select value::int from jsonb_array_elements_text(t#>'{data,targets}') loop
   if ml_p4g2.stage4_on_board(s,b) and ml_p4g2.g2_actual(s,b,src) and ml_p4g2.g2_allowed(s,b,src) then s:=ml_p4g2.draw(s,b,1);end if;
  end loop;
  return ml_p4g2.emit(ml_p4g2.g2_clear(s,src),'skill','S'||(a+1)||' 支援，支付1AP');
 end if;
 if action='g2-east-receive' then
  if ml_p4g2.stage4_on_board(s,a) and ml_p4g2.stage4_on_board(s,b) and ml_p4g2.g2_allowed(s,b,src) and
   ml_p4g2.stage3_east_targets(s,a,t#>>'{data,action}') @> jsonb_build_array(b) then
   if t#>>'{data,action}'='draw' then return ml_p4g2.draw(s,b,1);end if;
   if not ml_p4g2.g2_protected(s,b,a) then
    hand:=s->'players'->b->'hand';s:=ml_p4g2.int(s,jsonb_array_length(hand));countn:=(s->>'_int')::int;s:=s-'_int';card:=hand->countn;
    s:=jsonb_set(s,array['players',b::text,'hand'],hand-countn);
    s:=jsonb_set(s,array['players',a::text,'hand'],(s->'players'->a->'hand')||card);
    return ml_p4g2.emit(s,'transfer','S'||(a+1)||' 从S'||(b+1)||' 随机拿1张');
   end if;
  end if;return s;
 end if;
 if action='g2-cooperate-offer' then
  if d='null'::jsonb or not ml_p4g2.stage4_on_board(s,a) or not ml_p4g2.stage4_on_board(s,b)
   or jsonb_array_length(s->'players'->b->'hand')<jsonb_array_length(d->'cards')
   or not s->'players'->a->'hand' @> (d->'cards') or ml_p4g2.g2_protected(s,b,a) or not ml_p4g2.g2_allowed(s,b,src)
   then return jsonb_set(s,path,'null');end if;
  countn:=jsonb_array_length(d->'cards');
  s:=ml_p4g2.emit(s,'skill','S'||(a+1)||' 南南合作：与S'||(b+1)||'交换'||countn||'张手牌，等待对方选牌');
  return ml_p4g2.select_choice(s,'h-cooperate',b,at,jsonb_build_object('source',a,'count',countn,
   'cards',s->'players'->b->'hand','data',jsonb_build_object('id',d->'id')));
 end if;
 if action='g2-freeze-legacy' then
  if ml_p4g2.stage4_on_board(s,b) and s#>array['stage3','h','frozenBy',b::text]='null'::jsonb
   and ml_p4g2.g2_actual(s,b,src) and ml_p4g2.g2_allowed(s,b,src) and not ml_p4g2.g2_protected(s,b,a) then
   s:=jsonb_set(s,array['stage3','h','frozenBy',b::text],to_jsonb(a));
   return ml_p4g2.emit(s,'skill','S'||(a+1)||' 冰封之力支付2AP，S'||(b+1)||'下次个人回合跳过自由行动');
  end if;return s;
 end if;
 if action='g2-mayi-heal' then
  if ml_p4g2.p3_mayi_targets(s,a) @> jsonb_build_array(b) and ml_p4g2.g2_allowed(s,b,src) then return ml_p4g2.heal(s,b,1,false);end if;return s;
 end if;
 if action='g2-clan-grant' then
  if ml_p4g2.p3d_clan_targets(s,a,true) @> jsonb_build_array(b) and ml_p4g2.g2_allowed(s,b,src) then return ml_p4g2.stage3_gain_ap(s,b,2)-'_gain';end if;return s;
 end if;
 if action='g2-legacy-skill-hit' then
  if ml_p4g2.stage4_on_board(s,b) and ml_p4g2.g2_allowed(s,b,src) and ml_p4g2.p4d_damage_allowed(s,jsonb_build_object('target',b,'amount',1,'source',a,'category','response')) then
   if coalesce((t#>>'{data,suppressPursuit}')::boolean,false) then
    s:=ml_p4g2.stage3_damage(s,jsonb_build_array(jsonb_build_object('target',b,'amount',1,'source',a,'category','response','g2Source',src)),false,true);
   else
    s:=ml_p4g2.damage(s,jsonb_build_array(jsonb_build_object('target',b,'amount',1,'source',a,'category','response','g2Source',src)));
   end if;
   return ml_p4g2.stage3_prepend(s,s->'_triggers')-'_triggers';
  end if;
 end if;
 return s;
end$$;


create or replace function ml_p4g2.g2_silence_fall(s jsonb,t jsonb) returns jsonb language plpgsql stable set search_path=pg_catalog as $$
declare a integer:=(t->>'actor')::int;b integer;permanent boolean:=t#>>'{data,permanent}'='true';
 until_n integer;idx integer;list jsonb;stamp jsonb;
begin
 for b in select value::int from jsonb_array_elements_text(t#>'{data,targets}') loop
  if not ml_p4g2.stage4_on_board(s,b) or ml_p4g2.g2_protected(s,b,a) or not ml_p4g2.character_effect_allowed(
    jsonb_build_object('origin','role-locked','actor',a,'roleModifiers','[]'::jsonb),b,s->'players'->b->>'character') then continue;end if;
  until_n:=case when permanent then null else ml_p4g2.g2_opportunity(s,b)+1 end;
  list:=s#>array['p4','g2','silence',b::text];stamp:=jsonb_build_object('source',a,'root',t#>'{data,root}','until',until_n);
  select n-1 into idx from jsonb_array_elements(list) with ordinality q(v,n)
   where v->'source'=to_jsonb(a) and (v->'until'='null'::jsonb)=permanent;
  if idx is null then list:=list||jsonb_build_array(stamp);else list:=jsonb_set(list,array[idx::text],stamp);end if;
  s:=jsonb_set(s,array['p4','g2','silence',b::text],list);
 end loop;
 return s;
end$$;

create or replace function ml_p4g2.g2_deny(c jsonb,a integer) returns jsonb language sql immutable set search_path=pg_catalog as $$
 select case when c->'cancelled' @> jsonb_build_array(a) then c else
  jsonb_set(jsonb_set(c,'{cancelled}',(c->'cancelled')||to_jsonb(a)),'{g2,denied}',coalesce(c#>'{g2,denied}','[]')||to_jsonb(a)) end
$$;
create or replace function ml_p4g2.g2_recheck_card(s jsonb) returns jsonb language plpgsql stable set search_path=pg_catalog as $$
declare c jsonb:=s#>'{cardStack,stack,-1}';a integer:=(c->>'actor')::int;b integer;cell text;region text;origin text;
 d jsonb:=ml_p4g2.rule_card(s,c->>'definition');inside boolean;
begin
 if jsonb_array_length(coalesce(c#>'{g2,recheck}','[]'))=0 or not ml_p4g2.stage4_on_board(s,a) then return s;end if;
 origin:=ml_p4g2.region_at(s->>'version',s->'players'->a->>'cell');
 for b in select value::int from jsonb_array_elements_text(c->'targets') loop
  if c->'cancelled' @> jsonb_build_array(b) then continue;end if;
  cell:=s->'players'->b->>'cell';region:=ml_p4g2.region_at(s->>'version',cell);
  inside:=ml_p4g2.stage4_on_board(s,b) and case when c->>'definition'='basic-002' then region=origin
   when d->>'type'='attack' or c->>'definition'='basic-007' then ml_p4g2.stage4_card_range(s,a,d,cell)
   when c->>'definition'='basic-019' then region=origin or ml_p4g2.neighbor_for_version(s->>'version',origin,region)
   else true end;
  if not coalesce(inside,false) then c:=jsonb_set(c,'{cancelled}',(c->'cancelled')||to_jsonb(b));end if;
 end loop;
 return jsonb_set(s,'{cardStack,stack,-1}',c);
end$$;

create or replace function ml_p4g2.g2_medicine(s jsonb,t jsonb) returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare data jsonb:=t->'data';src jsonb:=data->'src';a integer:=(t->>'actor')::int;b integer;
 extra integer:=(data->>'extra')::int;dying integer:=(data->>'dying')::int;before_hp numeric;healed jsonb:='[]';
begin
 s:=jsonb_set(s,'{p4,c,rescueTarget}',data->'dying');
 for b in select value::int from jsonb_array_elements_text(data->'targets') loop
  if (ml_p4g2.stage4_on_board(s,b) or b=dying) and ml_p4g2.p4c_allowed(s,a,b) and ml_p4g2.g2_allowed(s,b,src) then
   before_hp:=(s->'players'->b->>'hp')::numeric;
   s:=ml_p4g2.heal(s,b,0.5+case when b=extra then 1 else 0 end);
   healed:=healed||jsonb_build_array(jsonb_build_object('target',b,'amount',(s->'players'->b->>'hp')::numeric-before_hp));
  end if;
 end loop;
 s:=ml_p4g2.g2_clear(jsonb_set(s,'{p4,c,rescueTarget}','null'),src);
 s:=ml_p4g2.emit(s,'skill','S'||(a+1)||' 树兰医学：支付'||(data->>'cost')||'AP'||case when dying is null then '' else '，濒死救援' end,
  jsonb_build_object('actor',a,'healed',healed,'rescue',dying is not null));
 if dying is not null then return ml_p4g2.g2_finish_rescue(s);end if;
 return s;
end$$;

create or replace function ml_p4g2.g2_finish_rescue(s jsonb) returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare rescue jsonb:=s#>'{p4,c,rescue}';a integer:=(rescue->>'target')::int;
begin
 perform ml_p4g2.need(rescue<>'null'::jsonb and a between 0 and 3,'医学救援事件已失效');
 s:=jsonb_set(s,'{p4,c,rescue}','null');
 if (s->'players'->a->>'hp')::numeric>0 then
  if s->'players'->a ? 'godState' then s:=jsonb_set(s,array['players',a::text,'godState','dying'],'false');end if;
  s:=jsonb_set(s,array['p4','c','pendingKills',a::text],'null');
 end if;
 return ml_p4g2.stage3_prepend(s,jsonb_build_array(ml_p4g2.stage3_task('f-damage',jsonb_build_object('data',rescue->'frame'))));
end$$;

create or replace function ml_p4g2.g2_course_execute(s jsonb,t jsonb) returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare a integer:=(t->>'actor')::int;b integer:=(t->>'target')::int;src jsonb:=t->'data';
begin
 if ml_p4g2.p4a_targets(s,a) @> jsonb_build_array(b) and ml_p4g2.g2_allowed(s,b,src) then
  s:=jsonb_set(s,'{batch}',to_jsonb((s->>'batch')::int+1));
  s:=jsonb_set(s,array['players',b::text,'hp'],'0');
  s:=jsonb_set(s,array['stage3','f','wounds',b::text],'0');
  s:=jsonb_set(s,array['stage3','f','unlimitedCeil',b::text],'null');
  s:=jsonb_set(s,array['stage3','deathTurns',b::text],'-1');
  if ml_p4g2.enemy(s,a,b) then s:=jsonb_set(s,array['players',a::text,'kills'],to_jsonb((s->'players'->a->>'kills')::int+1));end if;
  s:=ml_p4g2.p3f_complete_damage(s,'[]',false,false);
  s:=ml_p4g2.stage3_prepend(s,s->'_triggers')-'_triggers';
  s:=jsonb_set(s,array['stage3','deathTurns',b::text],'-1');
  s:=ml_p4g2.emit(s,'skill','S'||(a+1)||' 大逼兜：S'||(b+1)||' 直接淘汰，不能普通复活');
 end if;
 return ml_p4g2.g2_clear(s,src);
end$$;


create or replace function ml_p4g2.g2_f_task(s jsonb,t jsonb) returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare a integer:=(t->>'actor')::int;b integer:=(t->>'target')::int;action text:=t->>'action';d jsonb:=t->'data';
 src jsonb:=case when action='f-g2-execute' then d else d->'src' end;hits jsonb:='[]';hand jsonb;i integer;n integer;card jsonb;legal boolean;
begin
 if action='f-g2-execute' then
  if ml_p4g2.p3f_targets(s,a,true) @> jsonb_build_array(b) and ml_p4g2.g2_allowed(s,b,src) then
   s:=ml_p4g2.p3g_owned_die(s,'斩杀',a);n:=(s->>'_roll')::int;s:=s-'_roll';
   if n%2=0 then s:=ml_p4g2.emit(s,'skill','S'||(a+1)||' 斩杀偶数，无效果');
   else
    s:=jsonb_set(s,'{batch}',to_jsonb((s->>'batch')::int+1));
    s:=jsonb_set(s,array['players',b::text,'hp'],'0');
    s:=jsonb_set(s,array['stage3','f','wounds',b::text],'0');
    s:=jsonb_set(s,array['stage3','f','unlimitedCeil',b::text],'null');
    s:=jsonb_set(s,array['stage3','deathTurns',b::text],'-1');
    if ml_p4g2.enemy(s,a,b) then s:=jsonb_set(s,array['players',a::text,'kills'],to_jsonb((s->'players'->a->>'kills')::int+1));end if;
    s:=ml_p4g2.p3f_complete_damage(s,'[]',false,false);s:=ml_p4g2.stage3_prepend(s,s->'_triggers')-'_triggers';
    s:=jsonb_set(s,array['stage3','deathTurns',b::text],'-1');
    s:=ml_p4g2.emit(s,'skill','S'||(a+1)||' 斩杀：S'||(b+1)||' 直接淘汰，不能普通复活');
   end if;
  end if;
 elsif action='f-g2-magma' then
  select coalesce(jsonb_agg(jsonb_build_object('target',v,'amount',1,'source',a,'category','response','group',true,'g2Source',src) order by ord),'[]')
  into hits from jsonb_array_elements(d->'targets') with ordinality q(v,ord)
  where ml_p4g2.p3f_allowed(s,a,(v#>>'{}')::int,true) and ml_p4g2.g2_allowed(s,(v#>>'{}')::int,src)
   and ml_p4g2.region_at(s->>'version',s->'players'->a->>'cell')=ml_p4g2.region_at(s->>'version',s->'players'->((v#>>'{}')::int)->>'cell');
 elsif action='f-g2-bccb' then
  legal:=ml_p4g2.stage4_on_board(s,b) and ml_p4g2.g2_allowed(s,b,src);
  n:=(d->>'roll')::int;
  if n<=4 and legal and not ml_p4g2.g2_protected(s,b,a) then
   for i in 1..2 loop
    hand:=s->'players'->b->'hand';exit when jsonb_array_length(hand)=0;
    s:=ml_p4g2.int(s,jsonb_array_length(hand));card:=hand->((s->>'_int')::int);s:=s-'_int';
    s:=jsonb_set(s,array['players',b::text,'hand'],hand-(card#>>'{}'));
    s:=jsonb_set(s,array['players',a::text,'hand'],(s->'players'->a->'hand')||card);
   end loop;
  end if;
  if n>4 and legal then hits:=hits||jsonb_build_array(jsonb_build_object('target',b,'amount',1,'source',a,'category','response','g2Source',src));end if;
  hits:=hits||jsonb_build_array(jsonb_build_object('target',a,'amount',1,'source',a,'category','response','g2Source',src));
 elsif ml_p4g2.stage4_on_board(s,b) and ml_p4g2.g2_actual(s,b,src) and ml_p4g2.g2_allowed(s,b,src) then
  n:=case when action='f-g2-sting' then 2 else 1 end;
  if d->>'discard'='true' then
   return ml_p4g2.stage3_prepend(s,jsonb_build_array(ml_p4g2.stage3_task('f-discard',jsonb_build_object('actor',a,'target',b,'data',jsonb_build_object('count',n)))));
  end if;
  hits:=hits||jsonb_build_array(jsonb_build_object('target',b,'amount',n,'source',a,'category','response','g2Source',src));
 end if;
 if hits<>'[]'::jsonb then s:=ml_p4g2.damage(s,hits);s:=ml_p4g2.stage3_prepend(s,s->'_triggers')-'_triggers';end if;
 if action in ('f-g2-bccb','f-g2-magma','f-g2-execute') then s:=ml_p4g2.g2_clear(s,src);end if;
 return s;
end$$;
