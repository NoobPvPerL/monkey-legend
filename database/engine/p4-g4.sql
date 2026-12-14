-- Isolated G4 development candidate. Never enable until both complete authority lanes pass acceptance.
create or replace function ml_p4g4.g4_authority_complete() returns boolean
language sql immutable set search_path=pg_catalog as $$select true$$;

create or replace function ml_p4g4.g4_require_catalog() returns void
language plpgsql stable set search_path=pg_catalog as $$
begin
 perform ml_p4g4.need(public.ml_health() @> '{"ok":true,"p4G4Ready":true,"godDefinitions":16}'::jsonb,'G4神牌尚未通过验收');
end$$;

create or replace function ml_p4g4.g4_initialize(s jsonb) returns jsonb
language sql stable set search_path=pg_catalog as $$
 select jsonb_set(s,'{p4,g4}',jsonb_build_object('serial',0,'zeros','[]'::jsonb,
 'roles',(select jsonb_agg(case when p->>'character' in ('god-004','god-008','god-011','god-016') then
  '{"uncapped":false,"howl":0,"howlTurn":-1,"healTurn":-1,"loss":null,"zero":0,"death":0}'::jsonb else 'null'::jsonb end order by n)
  from jsonb_array_elements(s->'players') with ordinality q(p,n)),
 'vulnerability','[null,null,null,null]'::jsonb,'silence','[null,null,null,null]'::jsonb,
 'extra','[]'::jsonb,'extraReturn',null,'actionTurn',null,'board',ml_p4g4.g4_board_initial(s),'man',ml_p4g4.g4_man_initial()))
$$;

create or replace function ml_p4g4.g4_role(s jsonb,a integer) returns jsonb
language sql immutable set search_path=pg_catalog as $$
 select coalesce(s#>array['p4','g4','roles',a::text],'null'::jsonb)
$$;

create or replace function ml_p4g4.g4_uncapped(s jsonb,a integer) returns boolean
language sql immutable set search_path=pg_catalog as $$
 select coalesce(s->'players'->a->>'character'='god-004' and ml_p4g4.g4_role(s,a)->>'uncapped'='true',false)
$$;

create or replace function ml_p4g4.g4_zero_pending(s jsonb,a integer) returns boolean
language sql immutable set search_path=pg_catalog as $$
 select coalesce(s#>'{p4,g4,zeros}' @> jsonb_build_array(jsonb_build_object('actor',a,'recovered',false)),false)
$$;

create or replace function ml_p4g4.g4_zero_find(s jsonb,id integer) returns jsonb
language sql immutable set search_path=pg_catalog as $$
 select v from (select v from jsonb_array_elements(s#>'{p4,g4,zeros}') with ordinality q(v,i)
  where v->>'stage'<>'finalize' order by i desc limit 1) q where (v->>'id')::int=id
$$;

create or replace function ml_p4g4.g4_zero_index(s jsonb,id integer) returns integer
language sql immutable set search_path=pg_catalog as $$
 select (i-1)::int from jsonb_array_elements(s#>'{p4,g4,zeros}') with ordinality q(v,i) where (v->>'id')::int=id
$$;

create or replace function ml_p4g4.g4_release_frame(s jsonb,frame integer) returns jsonb
language sql immutable set search_path=pg_catalog as $$
 select jsonb_set(s,'{p4,g4,zeros}',(select coalesce(jsonb_agg(v order by i),'[]')
 from jsonb_array_elements(s#>'{p4,g4,zeros}') with ordinality q(v,i)
 where v->>'stage'<>'finalize' or (v->>'frame')::int<>frame))
$$;

create or replace function ml_p4g4.g4_silenced(s jsonb,a integer) returns boolean
language sql stable set search_path=pg_catalog as $$
 select coalesce(s#>array['p4','g4','silence',a::text]<>'null'::jsonb and not ml_p4g4.g3_sea(s,a),false)
$$;

create or replace function ml_p4g4.g4_end_opportunity(s jsonb,a integer) returns jsonb
language plpgsql immutable set search_path=pg_catalog as $$
declare v text[]:=array['p4','g4','vulnerability',a::text];k text[]:=array['p4','g4','silence',a::text];
 opp integer:=ml_p4g4.g2_opportunity(s,a);current jsonb:=s#>k;
begin
 if (s#>>v)::int<=opp then s:=jsonb_set(s,v,'null');end if;
 if (current->>'at')::int<=opp then
  s:=jsonb_set(s,k,case when (current->>'remaining')::int<=1 then 'null'::jsonb else
   jsonb_build_object('remaining',(current->>'remaining')::int-1,'at',opp+1) end);
 end if;return s;
end$$;

create or replace function ml_p4g4.g4_wash(s jsonb,a integer) returns jsonb
language sql immutable set search_path=pg_catalog as $$
 select jsonb_set(jsonb_set(s,array['p4','g4','vulnerability',a::text],'null'),array['p4','g4','silence',a::text],'null')
$$;

create or replace function ml_p4g4.g4_allowed(s jsonb,a integer,b integer,origin text default 'role-active') returns boolean
language sql stable set search_path=pg_catalog as $$
 select coalesce(a<>b and ml_p4g4.stage4_on_board(s,b)
  and ml_p4g4.character_effect_allowed(jsonb_build_object('origin',origin,'actor',a,'roleModifiers','[]'::jsonb),b,s->'players'->b->>'character')
  and not ml_p4g4.g2_protected(s,b,a),false)
$$;

create or replace function ml_p4g4.g4_pre_damage(s jsonb,h jsonb) returns jsonb
language plpgsql stable set search_path=pg_catalog as $$
declare a integer:=(h->>'target')::int;amount numeric:=(h->>'amount')::numeric;
begin
 if amount<=0 then return h;end if;
 amount:=ml_p4g4.g4_board_vulnerability(s,h);
 if h->>'source' is not null and h->>'category'<>'environment' and s#>>array['p4','g4','vulnerability',a::text] is not null
 then amount:=amount+1;end if;
 return h||jsonb_build_object('amount',amount);
end$$;

create or replace function ml_p4g4.g4_howl_increment(s jsonb,a integer,n integer,tag text) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
declare p text[]:=array['p4','g4','roles',a::text,'howl'];
begin
 s:=jsonb_set(s,p,to_jsonb((s#>>p)::int+n));
 return ml_p4g4.emit(s,'skill','S'||(a+1)||' '||tag||'：howl+'||n);
end$$;

create or replace function ml_p4g4.g4_howl_reward(s jsonb,a integer) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
declare p text[]:=array['p4','g4','roles',a::text,'howl'];
begin
 if s->'players'->a->>'character' is distinct from 'god-008' or not ml_p4g4.stage4_on_board(s,a) then return s;end if;
 s:=jsonb_set(s,p,to_jsonb((s#>>p)::int+1));
 if s#>>array['stage4','drawBlocked',a::text] is distinct from 'true' then s:=ml_p4g4.draw(s,a,1);end if;
 s:=ml_p4g4.stage3_gain_ap(s,a,1)-'_gain';
 return ml_p4g4.emit(s,'skill','S'||(a+1)||' 开机：howl+1');
end$$;

create or replace function ml_p4g4.g4_food(s jsonb,a integer,definition text) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
begin
 if s->'players'->a->>'character'='god-008' and ml_p4g4.stage4_on_board(s,a)
  and ml_p4g4.rule_card(s,definition)->>'type'='food' then
  return ml_p4g4.g4_howl_increment(s,a,1,'使用食物');
 end if;return s;
end$$;

create or replace function ml_p4g4.g4_loss(s jsonb,h jsonb,loss numeric,frame integer,hit integer,first_zero boolean) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
declare a integer:=(h->>'target')::int;b integer:=(h->>'source')::int;id integer;
 p jsonb:=s->'players'->a;r jsonb:=ml_p4g4.g4_role(s,a);p_role text[]:=array['p4','g4','roles',a::text];z jsonb;
begin
 if loss<=0 then return s;end if;
 if r<>'null'::jsonb then
  perform ml_p4g4.need(r->'loss' is distinct from jsonb_build_object('frame',frame,'hit',hit),'真实失血已经登记');
  s:=jsonb_set(s,p_role,r||jsonb_build_object('loss',jsonb_build_object('frame',frame,'hit',hit)));
 end if;
 if (p->>'hp')::numeric>0 then s:=ml_p4g4.g4_howl_reward(s,a);end if;
 if b is not null and b<>a then s:=ml_p4g4.g4_howl_reward(s,b);end if;
 if (p->>'hp')::numeric>0 then return s;end if;
 id:=(s#>>'{p4,g4,serial}')::int+1;
 perform ml_p4g4.need(not ml_p4g4.g4_zero_pending(s,a),'归零事件已经登记');
 s:=jsonb_set(s,'{p4,g4,serial}',to_jsonb(id));
 if r<>'null'::jsonb then s:=jsonb_set(s,p_role||'zero'::text,to_jsonb(id));end if;
 if first_zero and p->>'character'='god-008' then s:=ml_p4g4.g4_howl_increment(s,a,3,'振奋人心');end if;
 z:=jsonb_build_object('id',id,'actor',a,'frame',frame,'hit',hit,'source',b,'first',first_zero,'stage','medicine','recovered',false);
 if s#>>array['stage3','deathTurns',a::text]='-1' or (p->>'maxHp')::numeric=0 and not ml_p4g4.g4_uncapped(s,a) then
  return jsonb_set(s,'{p4,g4,zeros}',(s#>'{p4,g4,zeros}')||(z||'{"stage":"finalize"}'::jsonb));
 end if;
 s:=jsonb_set(s,'{p4,g4,zeros}',(s#>'{p4,g4,zeros}')||z);
 return s||jsonb_build_object('_g4Zero',id);
end$$;

create or replace function ml_p4g4.g4_can_recover(s jsonb,a integer) returns boolean
language sql immutable set search_path=pg_catalog as $$
 select coalesce((s->'players'->a->>'hp')::numeric=0 and s->'players'->a->'eliminated'='null'::jsonb
  and (s->'players'->a)#>>'{godState,eliminated}' is distinct from 'true' and s#>>array['stage3','deathTurns',a::text] is distinct from '-1'
  and ((s->'players'->a->>'maxHp')::numeric>0 or ml_p4g4.g4_uncapped(s,a)),false)
$$;

create or replace function ml_p4g4.g4_recovery(s jsonb,a integer,amount numeric) returns numeric
language sql stable set search_path=pg_catalog as $$
 select case when ml_p4g4.g4_can_recover(s,a) then least(amount,ml_p4g4.stage3_healing(jsonb_set(s,'{p4,c,rescueTarget}',to_jsonb(a)),a,amount,false)) else 0 end
$$;

create or replace function ml_p4g4.g4_rescued(s jsonb,a integer) returns jsonb
language sql immutable set search_path=pg_catalog as $$
 select jsonb_set(case when s->'players'->a ? 'godState' then jsonb_set(s,array['players',a::text,'godState','dying'],'false') else s end,
  array['p4','c','pendingKills',a::text],'null')
$$;

create or replace function ml_p4g4.g4_critical_heal(s jsonb,a integer,amount numeric) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
declare n numeric;i integer;
begin
 if not coalesce(s#>'{p4,g4,zeros}' @> jsonb_build_array(jsonb_build_object('actor',a,'stage','response')),false) then return s;end if;
 n:=ml_p4g4.g4_recovery(s,a,amount);if n<=0 then return s;end if;
 s:=ml_p4g4.g4_rescued(jsonb_set(s,array['players',a::text,'hp'],to_jsonb(n)),a);
 select (idx-1)::int into i from jsonb_array_elements(s#>'{p4,g4,zeros}') with ordinality q(z,idx)
  where z->'actor'=to_jsonb(a) and z->>'stage'='response' and z->>'recovered'='false' order by idx desc limit 1;
 if i is not null then s:=jsonb_set(s,array['p4','g4','zeros',i::text,'recovered'],'true');end if;
 s:=ml_p4g4.p3h_observe_hp(ml_p4g4.p3h_cooperate_heal(s,a,n));
 return ml_p4g4.emit(s,'heal','S'||(a+1)||' 临危回复'||trim_scale(n)||'生命');
end$$;

create or replace function ml_p4g4.g4_zero_begin(s jsonb,zid integer,d jsonb,at double precision) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
declare z jsonb:=ml_p4g4.g4_zero_find(s,zid);a integer:=(z->>'actor')::int;p jsonb:=s->'players'->a;path text[]:=array['p4','g4','zeros',ml_p4g4.g4_zero_index(s,zid)::text];
begin
 perform ml_p4g4.need(z is not null and z->>'stage'='medicine' and s#>'{p4,c,rescue}'='null'::jsonb,'料理顺序错误');
 s:=jsonb_set(s,path||'stage'::text,'"response"');
 if (p->>'hp')::numeric>0 then s:=jsonb_set(s,path||'recovered'::text,'true');end if;
 z:=s#>path;
 s:=ml_p4g4.stage3_prepend(s,jsonb_build_array(
  ml_p4g4.stage3_task('g4-zero-finish',jsonb_build_object('actor',a,'data',jsonb_build_object('id',zid))),
  ml_p4g4.stage3_task('f-damage',jsonb_build_object('data',d-'g4Resume'))));
 if p->>'character'='god-004' then
  if ml_p4g4.stage4_on_board(s,a) then return ml_p4g4.select_choice(jsonb_set(s,path||'stage'::text,'"followup"'),
   'g4-reload',a,at,jsonb_build_object('data',jsonb_build_object('id',zid)));end if;
  if ml_p4g4.g4_can_recover(s,a) and (p#>>'{godState,awakenings}')::int<2 then
   return ml_p4g4.select_choice(s,'g4-awaken',a,at,jsonb_build_object('data',jsonb_build_object('id',zid)));end if;
 elsif p->>'character'='god-008' and z->>'first'='true' and ml_p4g4.g4_can_recover(s,a)
  and (ml_p4g4.g4_role(s,a)->>'howl')::int>=3 and ml_p4g4.g4_recovery(s,a,1)>0 then
   return ml_p4g4.select_choice(s,'g4-howl-rescue',a,at,jsonb_build_object('data',jsonb_build_object('id',zid)));
 elsif p->>'character'='god-016' and z->>'first'='true' and ((p->>'hp')::numeric>0 or ml_p4g4.g4_can_recover(s,a)) then
  return ml_p4g4.g4_man_zero(s,z,at);
 end if;
 return s;
end$$;

create or replace function ml_p4g4.g4_neighbors(s jsonb,a integer,b integer) returns jsonb
language sql stable set search_path=pg_catalog as $$
 with old as(select s->'players'->a->>'cell' o,s->'players'->b->>'cell' f,s->>'version' v)
 select coalesce(jsonb_agg(c->'id' order by n),'[]') from old,jsonb_array_elements(ml_p4g4.game_data(s,'cells')) with ordinality q(c,n)
 where ml_p4g4.distance_for_version(v,f,c->>'id')=1
 and ml_p4g4.distance_for_version(v,o,c->>'id')>ml_p4g4.distance_for_version(v,o,f)
 and not ml_p4g4.occupied(s,c->>'id',b) and ml_p4g4.stage4_board_empty(s,b,c->>'id',jsonb_build_array(b))
 and ml_p4g4.p4d_teleport_allowed(s,b,c->>'id','move')
$$;

create or replace function ml_p4g4.g4_howl_actions(s jsonb,a integer) returns jsonb
language plpgsql stable set search_path=pg_catalog as $$
declare role jsonb:=ml_p4g4.g4_role(s,a);turn_no integer:=ml_p4g4.g4_action_turn(s);free boolean;seals jsonb:='[]';targets jsonb:='[]';
begin
 free:=coalesce(s->'players'->a->>'character'='god-008' and ml_p4g4.stage4_on_board(s,a) and s->'active'=to_jsonb(a)
  and s->>'phase'='action' and s->'choice'='null'::jsonb and ml_p4g4.p3h_active_allowed(s,a),false);
 if free then
  select coalesce(jsonb_agg(b order by n),'[]'),coalesce(jsonb_agg(b order by n) filter(where ml_p4g4.g4_neighbors(s,a,b)<>'[]'::jsonb),'[]')
  into seals,targets from jsonb_array_elements_text(s->'order') with ordinality q(t,n) cross join lateral(select t::int b) z
  where ml_p4g4.g4_allowed(s,a,b);
 end if;
 return jsonb_build_object('available',free and (role->>'howlTurn')::int<>turn_no and (s->'players'->a->>'ap')::numeric>=2 and seals<>'[]'::jsonb,
  'targets',targets,'sealTargets',seals,'cost',2,'healAvailable',free and (role->>'healTurn')::int<>turn_no
   and (role->>'howl')::int>=3 and ml_p4g4.stage3_healing(s,a,1,false)>0);
end$$;

create or replace function ml_p4g4.g4_howl_skill(s jsonb,cmd jsonb) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
declare a integer:=(cmd->>'actor')::int;rpath text[]:=array['p4','g4','roles',a::text];role jsonb:=ml_p4g4.g4_role(s,a);
 acts jsonb:=ml_p4g4.g4_howl_actions(s,a);targets jsonb:=cmd->'targets';seal jsonb:=coalesce(cmd->'target','null'::jsonb);
 src jsonb;submits jsonb;pushes jsonb;
begin
 perform ml_p4g4.need(role<>'null'::jsonb,'该角色不能发动 howl');
 if cmd->>'kind'='g4-howl-heal' then
  perform ml_p4g4.need((acts->>'healAvailable')::boolean,'当前无法消耗howl恢复');
  s:=jsonb_set(s,rpath,role||jsonb_build_object('healTurn',ml_p4g4.g4_action_turn(s),'howl',(role->>'howl')::int-3));
  return ml_p4g4.heal(s,a,1);
 end if;
 perform ml_p4g4.need((acts->>'available')::boolean and ml_p4g4.g2_seats(targets,acts->'targets',0,3)
  and (seal='null'::jsonb or acts->'sealTargets' @> jsonb_build_array(seal)) and (jsonb_array_length(targets)>0 or seal<>'null'::jsonb),'howl目标或次数无效');
 s:=jsonb_set(s,array['players',a::text,'ap'],to_jsonb((s->'players'->a->>'ap')::numeric-2));
 s:=jsonb_set(s,rpath||'howlTurn'::text,to_jsonb(ml_p4g4.g4_action_turn(s)));
 s:=ml_p4g4.g2_skill_source(jsonb_set(s,'{phase}','"resolving"'),a,'g4-howl');src:=s->'_g2Source';s:=s-'_g2Source';
 select coalesce(jsonb_agg(b order by n) filter(where targets @> jsonb_build_array(b) or b=seal),'[]'),
  coalesce(jsonb_agg(ml_p4g4.stage3_task('g4-howl-push',jsonb_build_object('actor',a,'target',b,'data',jsonb_build_object('src',src))) order by n)
   filter(where targets @> jsonb_build_array(b)),'[]') into submits,pushes from jsonb_array_elements(s->'order') with ordinality q(b,n);
 s:=ml_p4g4.stage3_prepend(s,ml_p4g4.g2_recipients(s,src,submits,
  jsonb_build_array(ml_p4g4.stage3_task('g4-howl-seal',jsonb_build_object('actor',a,'data',jsonb_build_object('src',src,'seal',seal))))||pushes
  ||jsonb_build_array(ml_p4g4.stage3_task('g2-clear-recipients',jsonb_build_object('data',src)),jsonb_build_object('kind','action'))));
 return ml_p4g4.emit(s,'skill','S'||(a+1)||' howl：支付2AP');
end$$;

create or replace function ml_p4g4.g4_job(s jsonb,t jsonb,at double precision) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
declare act text:=t->>'action';a integer:=(t->>'actor')::int;
 d jsonb:=t->'data';b integer;z jsonb;old jsonb;path text[];cells jsonb;zi integer;
begin
 if act='g4-zero-finish' then
  z:=ml_p4g4.g4_zero_find(s,(d->>'id')::int);
  perform ml_p4g4.need(z is not null and (z->>'actor')::int=a and z->>'stage'<>'medicine','无法清理归零事件');
  zi:=ml_p4g4.g4_zero_index(s,(z->>'id')::int);
  if (s->'players'->a->>'hp')::numeric=0 and s->'players'->a->'eliminated'='null'::jsonb then
   return jsonb_set(s,array['p4','g4','zeros',zi::text],z||'{"stage":"finalize","recovered":false}'::jsonb);
  end if;
  s:=jsonb_set(s,'{p4,g4,zeros}',(s#>'{p4,g4,zeros}')-zi);
  if (s->'players'->a->>'hp')::numeric>0 then s:=ml_p4g4.g4_howl_reward(ml_p4g4.g4_rescued(s,a),a);end if;
  return s;
 elsif act='g4-howl-seal' then
  b:=(d->>'seal')::int;
  if b is not null and ml_p4g4.g4_allowed(s,a,b) and ml_p4g4.g2_allowed(s,b,d->'src') then
   path:=array['p4','g4','silence',b::text];old:=s#>path;
   s:=jsonb_set(s,path,jsonb_build_object('remaining',coalesce((old->>'remaining')::int,0)+1,'at',
    coalesce((old->>'at')::int,ml_p4g4.g2_opportunity(s,b)+1)));
   s:=ml_p4g4.emit(s,'skill','S'||(b+1)||' 主动技能受到 howl 封禁');
  end if;return s;
 elsif act='g4-howl-push' then
  b:=(t->>'target')::int;
  if ml_p4g4.stage4_on_board(s,a) and ml_p4g4.g4_allowed(s,a,b) and ml_p4g4.g2_allowed(s,b,d->'src') then
   cells:=ml_p4g4.g4_neighbors(s,a,b);
   if cells<>'[]'::jsonb then s:=ml_p4g4.select_choice(s,'g4-howl-push',b,at,jsonb_build_object('source',a,'cells',cells,'data',d));end if;
  end if;return s;
 elsif act like 'g4-token-%' then return ml_p4g4.g4_board_task(s,t,at);
 elsif act like 'g4-man-%' then return ml_p4g4.g4_man_task(s,t,at);
 end if;
 return s;
end$$;

create or replace function ml_p4g4.g4_choice(s jsonb,c jsonb,cmd jsonb,at double precision,timeout boolean) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
declare k text:=c->>'kind';a integer:=(c->>'actor')::int;z jsonb;q jsonb:=s->'players'->a;b integer;
 path text[]:=array['p4','g4','roles',a::text];zpath text[]:=array['p4','g4','zeros',ml_p4g4.g4_zero_index(s,(c#>>'{data,id}')::int)::text];src jsonb;other_ap numeric;pending jsonb;
begin
 if k like 'g4-token-%' then return ml_p4g4.g4_board_choose(s,c,cmd,at,timeout);end if;
 if k like 'g4-elbow-%' then return ml_p4g4.g4_man_choose(s,c,cmd,at,timeout);end if;
 if k='g4-howl-push' then
  if not timeout and cmd->>'cell' is not null then
   b:=(c->>'source')::int;src:=c#>'{data,src}';
   perform ml_p4g4.need(c->'cells' ? (cmd->>'cell') and ml_p4g4.g4_allowed(s,b,a) and ml_p4g4.g2_allowed(s,a,src)
    and ml_p4g4.g4_neighbors(s,b,a) ? (cmd->>'cell'),'howl位移格无效');
   s:=ml_p4g4.stage3_relocate(s||jsonb_build_object('_eCause',jsonb_build_object('source',b,'root','g4-howl:'||(src->>'root')||':'||a,
    'g2Origin','role-active','g3NoRedirect',true)),a,cmd->>'cell',false,false,'move');
   return ml_p4g4.stage3_prepend(s-'_relocationTasks',coalesce(s->'_relocationTasks','[]'::jsonb));
  end if;return s;
 end if;
 z:=ml_p4g4.g4_zero_find(s,(c#>>'{data,id}')::int);
 perform ml_p4g4.need(z is not null and (z->>'actor')::int=a and z->>'stage'=case when k='g4-reload' then 'followup' else 'response' end,'临危阶段已变化');
 if timeout or cmd->>'accept' is distinct from 'true' then return s;end if;
 if k='g4-awaken' then
  perform ml_p4g4.need(q->>'character'='god-004' and ml_p4g4.g4_can_recover(s,a) and (q#>>'{godState,awakenings}')::int<2,'觉醒次数或当前生命无效');
  s:=jsonb_set(ml_p4g4.g4_awaken(s,a),zpath||'recovered'::text,'true');
  b:=(z->>'source')::int;
  if b is not null and ml_p4g4.g4_allowed(s,a,b,'role-locked') then
   s:=jsonb_set(s,array['p4','g4','vulnerability',b::text],to_jsonb(ml_p4g4.g2_opportunity(s,b)+1));
  end if;
  s:=ml_p4g4.emit(s,'skill','S'||(a+1)||' 觉醒：恢复1生命，解除有限上限');
  return ml_p4g4.select_choice(jsonb_set(s,zpath||'stage'::text,'"followup"'),'g4-reload',a,at,jsonb_build_object('data',jsonb_build_object('id',z->'id')));
 elsif k='g4-reload' then
  perform ml_p4g4.need(q->>'character'='god-004' and ml_p4g4.stage4_on_board(s,a),'仍未脱离濒死');
  s:=ml_p4g4.exercise_discard(jsonb_set(s,array['players',a::text,'hand'],'[]'),q->'hand');
  if s#>>array['stage4','drawBlocked',a::text] is distinct from 'true' then s:=ml_p4g4.draw(s,a,5);end if;
  other_ap:=greatest(0,5+ml_p4g4.p4a_bonus(s,a)-(s->'players'->a->>'ap')::numeric);
  s:=ml_p4g4.stage3_gain_ap(s,a,other_ap)-'_gain';
  if a<>(s->>'active')::int and not ((s#>'{p4,g4,extra}') @> jsonb_build_array(a)) then
   s:=jsonb_set(s,'{p4,g4,extra}',(s#>'{p4,g4,extra}')||to_jsonb(a));
  end if;
  return ml_p4g4.emit(s,'skill','S'||(a+1)||' 绝对蒙的：重装资源');
 else
  perform ml_p4g4.need(q->>'character'='god-008' and z->>'first'='true' and (s#>>(path||'howl'::text))::int>=3
   and ml_p4g4.g4_recovery(s,a,1)>0,'临危恢复当前不可用');
  return ml_p4g4.g4_critical_heal(jsonb_set(s,path||'howl'::text,to_jsonb((s#>>(path||'howl'::text))::int-3)),a,1);
 end if;
end$$;

create or replace function ml_p4g4.g4_awaken(s jsonb,a integer) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
begin
 s:=ml_p4g4.g0_awaken(s,a,1);
 s:=jsonb_set(s,array['p4','g4','roles',a::text,'uncapped'],'true');
 return ml_p4g4.p3h_observe_hp(s);
end$$;

create or replace function ml_p4g4.g4_death(s jsonb,a integer) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
declare p jsonb:=s->'players'->a;death_id integer:=(p#>>'{godState,events,-1,id}')::int;r jsonb:=ml_p4g4.g4_role(s,a);
begin
 if r='null'::jsonb then return s||jsonb_build_object('_g4BoardTasks','[]'::jsonb);end if;
 perform ml_p4g4.need(p#>>'{godState,events,-1,kind}'='death','G4陨落须先确认死亡');
 s:=ml_p4g4.g0_settle(jsonb_set(s,array['p4','g4','roles',a::text,'death'],p#>'{godState,confirmedDeaths}'),a,death_id);
 return ml_p4g4.g4_board_death(s,a,death_id);
end$$;

create or replace function ml_p4g4.g4_projection(s jsonb) returns jsonb
language sql stable set search_path=pg_catalog as $$
 select jsonb_build_object('dying',(select coalesce(jsonb_agg(z->'actor' order by n),'[]')
 from jsonb_array_elements(s#>'{p4,g4,zeros}') with ordinality q(z,n) where (s->'players'->((z->>'actor')::int)->>'hp')::numeric=0 and z->>'recovered'='false'),
 'vulnerability',(select jsonb_agg(n<>'null'::jsonb order by i) from jsonb_array_elements(s#>'{p4,g4,vulnerability}') with ordinality q(n,i)),
 'silence',(select jsonb_agg(case when ml_p4g4.g4_silenced(s,a) then (s#>>array['p4','g4','silence',a::text,'remaining'])::int else 0 end order by a) from generate_series(0,3) a),
 'howl',(select jsonb_agg(case when s->'players'->a->>'character'='god-008' then ml_p4g4.g4_role(s,a)->'howl' end order by a) from generate_series(0,3) a), 'board',ml_p4g4.g4_board_projection(s))
$$;

create or replace function ml_p4g4.g4_project_players(s jsonb,ps jsonb) returns jsonb
language sql immutable set search_path=pg_catalog as $$
 select jsonb_agg(p||case when ml_p4g4.g4_any_uncapped(s,(p->>'seat')::int) then '{"uncappedHp":true}'::jsonb else '{}'::jsonb end order by n)
 from jsonb_array_elements(ps) with ordinality v(p,n)
$$;

create or replace function ml_p4g4.g4_int(v jsonb,lo bigint default 0,hi bigint default 9007199254740991) returns boolean
language plpgsql immutable set search_path=pg_catalog as $$
declare x numeric;
begin
 if jsonb_typeof(v) is distinct from 'number' then return false;end if;
 x:=(v#>>'{}')::numeric;return x>=lo and x<=hi and x=trunc(x);
end$$;

create or replace function ml_p4g4.g4_valid(s jsonb) returns boolean
language plpgsql stable set search_path=pg_catalog as $$
declare g jsonb:=s#>'{p4,g4}';a integer;t integer:=(s#>>'{stage3,turn}')::int;opp integer;p jsonb;r jsonb;n jsonb;z jsonb;
 lastid bigint:=0;ids jsonb:='[]';maxserial bigint;hits bigint:=(s#>>'{stage3,f,hitSerial}')::bigint;
begin
 if coalesce(jsonb_typeof(g)<>'object' or (select count(*) from jsonb_object_keys(g))<>10
  or not (g ?& array['serial','roles','zeros','vulnerability','silence','extra','extraReturn','actionTurn','board','man'])
  or not ml_p4g4.g4_int(g->'serial'),true) then return false;end if;
 maxserial:=(g->>'serial')::bigint;
 for a in 0..3 loop
  if a=0 then
   foreach r in array array[g->'roles',g->'vulnerability',g->'silence'] loop
    if jsonb_typeof(r) is distinct from 'array' or jsonb_array_length(r)<>4 then return false;end if;
   end loop;
  end if;
  p:=s->'players'->a;r:=g->'roles'->a;opp:=ml_p4g4.g2_opportunity(s,a);
  if p->>'character' not in ('god-004','god-008','god-011','god-016') then
   if r is distinct from 'null'::jsonb then return false;end if;
  else
   if jsonb_typeof(r) is distinct from 'object' or (select count(*) from jsonb_object_keys(r))<>7
   or not(r ?& array['uncapped','howl','howlTurn','healTurn','loss','zero','death'])
   or jsonb_typeof(r->'uncapped') is distinct from 'boolean'
   or r->>'uncapped'='true' and (p->>'character'<>'god-004' or (p#>>'{godState,awakenings}')::int=0)
   or not ml_p4g4.g4_int(r->'howl') or not ml_p4g4.g4_int(r->'howlTurn',-1,t) or not ml_p4g4.g4_int(r->'healTurn',-1,t)
   or p->>'character'<>'god-008' and (r->>'howl'<>'0' or r->>'howlTurn'<>'-1' or r->>'healTurn'<>'-1')
   or not ml_p4g4.g4_int(r->'zero',0,maxserial) or r->'death' is distinct from p#>'{godState,confirmedDeaths}'
   then return false;end if;
   n:=r->'loss';
   if n<>'null'::jsonb and (jsonb_typeof(n)<>'object' or (select count(*) from jsonb_object_keys(n))<>2
    or not ml_p4g4.g4_int(n->'frame',1,hits) or not ml_p4g4.g4_int(n->'hit')) then return false;end if;
  end if;
  n:=g->'vulnerability'->a;
  if n<>'null'::jsonb and not ml_p4g4.g4_int(n,greatest(1,opp),opp+1) then return false;end if;
  n:=g->'silence'->a;
  if n<>'null'::jsonb and (jsonb_typeof(n)<>'object' or (select count(*) from jsonb_object_keys(n))<>2
   or not ml_p4g4.g4_int(n->'at',greatest(1,opp),opp+1) or not ml_p4g4.g4_int(n->'remaining',1)) then return false;end if;
 end loop;
 if jsonb_typeof(g->'zeros') is distinct from 'array' then return false;end if;
 for z in select value from jsonb_array_elements(g->'zeros') loop
  if jsonb_typeof(z)<>'object' or (select count(*) from jsonb_object_keys(z))<>8
   or not(z ?& array['id','actor','frame','hit','source','first','stage','recovered'])
   or not ml_p4g4.g4_int(z->'actor',0,3) or not ml_p4g4.g4_int(z->'id',lastid+1,maxserial)
   or not ml_p4g4.g4_int(z->'frame',1,hits) or not ml_p4g4.g4_int(z->'hit')
   or z->'source'<>'null'::jsonb and not ml_p4g4.g4_int(z->'source',0,3)
   or jsonb_typeof(z->'first') is distinct from 'boolean' or z->>'stage' not in ('medicine','response','followup','finalize')
   or jsonb_typeof(z->'recovered') is distinct from 'boolean' or ids @> jsonb_build_array(z->'actor') then return false;end if;
  if z->>'stage'='medicine' then
   if s#>'{p4,c,rescue,frame,g4Resume}' is distinct from z->'id' or s#>'{p4,c,rescue,target}' is distinct from z->'actor'
    then return false;end if;
  elsif z->>'stage'='finalize' then
   if z->>'recovered'<>'false' or (s->'players'->((z->>'actor')::int)->>'hp')::numeric<>0 or not (
     (s->'queue') @> jsonb_build_array(jsonb_build_object('kind','stage3','action','f-damage','data',jsonb_build_object('token',z->'frame')))
     or s#>'{p4,c,rescue,frame,token}' is not distinct from z->'frame'
     or (s#>>'{choice,kind}'='f-tenacity' and s#>'{choice,data,token}' is not distinct from z->'frame'))
    then return false;end if;
  elsif (select count(*) from jsonb_array_elements(s->'queue') q(job)
   where job @> jsonb_build_object('kind','stage3','action','g4-zero-finish','actor',z->'actor','data',jsonb_build_object('id',z->'id')))<>1 then return false;end if;
  a:=(z->>'actor')::int;p:=s->'players'->a;r:=g->'roles'->a;
  if z->>'recovered'='false' and (p->'eliminated' is distinct from 'null'::jsonb or (z->>'stage'<>'finalize' and (p->>'hp')::numeric<=0 and (p->>'maxHp')::numeric<=0 and not ml_p4g4.g4_uncapped(s,a)))
   or r<>'null'::jsonb and ((r->>'zero')::bigint<(z->>'id')::bigint or z->>'recovered'='false' and r->'zero' is distinct from z->'id') then return false;end if;
  if z->>'recovered'='false' then ids:=ids||(z->'actor');end if;lastid:=(z->>'id')::bigint;
 end loop;
 n:=g->'extra';
 if jsonb_typeof(n) is distinct from 'array' or jsonb_array_length(n)>1 then return false;end if;
 if n<>'[]'::jsonb and (not ml_p4g4.g4_int(n->0,0,3) or s->'players'->((n->>0)::int)->>'character' is distinct from 'god-004') then return false;end if;
 n:=g->'extraReturn';
 if g->'actionTurn'<>'null'::jsonb and (not ml_p4g4.g4_int(g->'actionTurn',1,t) or n<>'null'::jsonb) then return false;end if;
 if n<>'null'::jsonb and (jsonb_typeof(n)<>'object' or (select count(*) from jsonb_object_keys(n))<>4
  or not ml_p4g4.g4_int(n->'cursor',0,4) or jsonb_typeof(n->'scope') is distinct from 'object'
  or (select count(*) from jsonb_object_keys(n->'scope'))<>8 or not ml_p4g4.g4_int(n#>'{scope,turn}',1,t)
  or n#>'{scope,stage4Costs,turn}' is distinct from n#>'{scope,turn}'
  or not ml_p4g4.g4_int(n->'active',0,3) or jsonb_typeof(n->'clock') is distinct from 'object'
  or (select count(*) from jsonb_object_keys(n->'clock'))<>2 or n#>'{clock,since}' is distinct from 'null'::jsonb
  or jsonb_typeof(n#>'{clock,remaining}') is distinct from 'number' or (n#>>'{clock,remaining}')::numeric not between 0 and 60000) then return false;end if;
 return ml_p4g4.g4_board_valid(s) and ml_p4g4.g4_man_valid(s);
exception when others then return false;
end$$;

create or replace function ml_p4g4.g4_queue_boundary(s jsonb) returns jsonb
language plpgsql stable set search_path=pg_catalog as $$
declare a integer:=(s#>>'{p4,g4,extra,0}')::int;path text[]:='{stage3,h,pendingTurns}';
begin
 if s#>'{p4,g4,extraReturn}'<>'null'::jsonb or a is null then return s;end if;
 s:=jsonb_set(s,'{p4,g4,extra}','[]');
 if ml_p4g4.stage4_on_board(s,a) and not ((s#>path) @> jsonb_build_array(a)) then s:=jsonb_set(s,path,to_jsonb(a)||(s#>path));end if;
 return s;
end$$;

create or replace function ml_p4g4.g4_extra_insert(s jsonb,at double precision) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
declare a integer:=(s#>>'{p4,g4,extra,0}')::int;b integer:=(s->>'active')::int;turn_no integer:=ml_p4g4.g4_action_turn(s);scope jsonb;
begin
 if a is null or s#>'{p4,g4,extraReturn}'<>'null'::jsonb or s#>'{stage4,interruptTurn}'<>'null'::jsonb
  or s->>'phase'<>'action' or s->'choice'<>'null'::jsonb or s->'queue'<>'[]'::jsonb or s->'movement'<>'null'::jsonb
  or s#>'{cardStack,stack}'<>'[]'::jsonb or s#>'{p4,g4,zeros}'<>'[]'::jsonb or not ml_p4g4.stage4_on_board(s,b) then return s;end if;
 s:=jsonb_set(s,'{p4,g4,extra}','[]');
 if a=b or not ml_p4g4.stage4_on_board(s,a) then return s;end if;
 s:=ml_p4g4.pause(s,at);
 scope:=jsonb_build_object('turn',turn_no,'stage3Costs',s#>'{stage3,costLocks}','stage4Costs',s#>'{stage4,costs}',
  'gearMarks',s#>'{stage4,gearMarks}','program',s#>'{stage3,g,programUsed}','counter',s#>'{stage3,g,counterUsed}',
  'selfReclaims',s#>'{p4,g1,selfReclaims}','octopusTurn',s#>'{p4,g3,octopusTurn}');
 s:=jsonb_set(jsonb_set(s,'{p4,g4,extraReturn}',jsonb_build_object('active',b,'cursor',s->'cursor','clock',s->'clock','scope',scope)),'{p4,g4,actionTurn}','null');
 s:=s||jsonb_build_object('phase','resolving','queue',jsonb_build_array(jsonb_build_object('kind','turn-start','actor',a)));
 return ml_p4g4.emit(s,'skill','S'||(a+1)||' 绝对蒙的：插入个人回合');
end$$;

create or replace function ml_p4g4.g4_extra_return(s jsonb) returns jsonb
language plpgsql stable set search_path=pg_catalog as $$
declare save jsonb:=s#>'{p4,g4,extraReturn}';q jsonb:=save->'scope';a integer;
begin
 if save='null'::jsonb then return s||jsonb_build_object('_g4Returned',false);end if;
 a:=(save->>'active')::int;
 s:=jsonb_set(jsonb_set(s,'{p4,g4,extraReturn}','null'),'{p4,g4,actionTurn}',q->'turn')
  ||jsonb_build_object('active',a,'cursor',save->'cursor','clock',save->'clock','phase','resolving');
 s:=jsonb_set(s,'{stage3,costLocks}',q->'stage3Costs');
 s:=jsonb_set(s,'{stage4,costs}',q->'stage4Costs');s:=jsonb_set(s,'{stage4,gearMarks}',q->'gearMarks');
 s:=jsonb_set(s,'{stage3,g,programUsed}',q->'program');s:=jsonb_set(s,'{stage3,g,counterUsed}',q->'counter');
 s:=jsonb_set(s,'{p4,g1,selfReclaims}',q->'selfReclaims');
 if q->'octopusTurn'=q->'turn' then s:=jsonb_set(s,'{p4,g3,octopusTurn}',q->'octopusTurn');end if;
 return ml_p4g4.stage3_prepend(s,jsonb_build_array(jsonb_build_object('kind',case when ml_p4g4.stage4_on_board(s,a) and s#>'{stage4,interruptTurn}'='null'::jsonb then 'action' else 'next' end,'actor',a)))
  ||jsonb_build_object('_g4Returned',true);
end$$;

create or replace function ml_p4g4.g4_any_uncapped(s jsonb,a integer) returns boolean
language sql immutable set search_path=pg_catalog as $$
 select ml_p4g4.p3f_uncapped(s,a) or ml_p4g4.g4_uncapped(s,a)
$$;

create or replace function ml_p4g4.g4_action_turn(s jsonb) returns integer
language sql immutable set search_path=pg_catalog as $$
 select coalesce((s#>>'{p4,g4,actionTurn}')::int,(s#>>'{stage3,turn}')::int)
$$;

create or replace function ml_p4g4.g4_clear_wounds_after_death(s jsonb) returns jsonb
language plpgsql immutable set search_path=pg_catalog as $$
declare a integer;
begin
 for a in 0..3 loop
  if not ml_p4g4.g4_zero_pending(s,a) then
   s:=jsonb_set(s,array['stage3','f','wounds',a::text],'0');
   s:=jsonb_set(s,array['stage3','f','unlimitedCeil',a::text],'null');
  end if;
 end loop;
 return s;
end$$;

create or replace function ml_p4g4.g4_howl_validate_cmd(cmd jsonb) returns void
language plpgsql immutable set search_path=pg_catalog as $$
declare k text:=cmd->>'kind';
begin
 perform ml_p4g4.need(not exists(select 1 from jsonb_object_keys(cmd) q(key)
 where key not in ('type','kind','actor','id','revision') and not(k='g4-howl' and key in ('targets','target'))),'G4技能字段无效');
 if k='g4-howl' then
  perform ml_p4g4.need(ml_p4g4.g2_seats(cmd->'targets','[0,1,2,3]'::jsonb,0,3)
  and not ((cmd->'targets') @> jsonb_build_array(cmd->'actor'))
  and (not (cmd ? 'target') or ml_p4g4.g4_int(cmd->'target',0,3) and cmd->'target'<>cmd->'actor'),'G4技能字段无效');
 end if;
end$$;

create or replace function ml_p4g4.g4_validate_choice_cmd(c jsonb,cmd jsonb) returns void
language plpgsql immutable set search_path=pg_catalog as $$
declare k text:=c->>'kind';key_name text;v jsonb;
begin
 key_name:=case when k in ('g4-awaken','g4-reload','g4-howl-rescue') then 'accept'
  when k in ('g4-elbow-first','g4-elbow-next') then 'target' else 'cell' end;
 v:=cmd->key_name;
 perform ml_p4g4.need(not exists(select 1 from jsonb_object_keys(cmd) q(key) where key not in ('type','choice','actor','id','revision','accept',key_name))
  and case when key_name='accept' then jsonb_typeof(v)='boolean' else
   (not(cmd ? 'accept') or cmd->'accept'='false'::jsonb and not(cmd ? key_name))
   and (v is null or key_name='target' and ml_p4g4.g4_int(v,0,3)
    or key_name='cell' and jsonb_typeof(v) in ('null','string')) end,'G4选择字段无效');
end$$;
