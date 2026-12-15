-- Private v29 board-piece and finite chain handlers. Never add tokens to card ownership.
create or replace function ml_p4g4.g4_piece_integer(n jsonb,minimum bigint default 0,maximum bigint default 9007199254740991)
returns boolean language sql immutable set search_path=pg_catalog as $$
 select coalesce(jsonb_typeof(n)='number' and (n#>>'{}')::numeric between minimum and maximum
  and (n#>>'{}')::numeric=trunc((n#>>'{}')::numeric),false)
$$;

create or replace function ml_p4g4.g4_board_initial(s jsonb) returns jsonb language sql immutable set search_path=pg_catalog as $$
 select jsonb_build_object('turned',-1,'placements','[-1,-1,-1,-1]'::jsonb,'replacements','[]'::jsonb,'deaths','[0,0,0,0]'::jsonb,
  'tokens',coalesce(jsonb_agg(jsonb_build_object('actor',n-1,'id',i,'generation',0,'cell',null,'stage','ready','turn',-1) order by n,i),'[]'))
 from jsonb_array_elements(s->'players') with ordinality p(v,n) cross join generate_series(1,3) i where v->>'character'='god-011'
$$;
create or replace function ml_p4g4.g4_board_projection(s jsonb) returns jsonb language sql immutable set search_path=pg_catalog as $$
 select jsonb_build_object('tokens',coalesce(jsonb_agg(jsonb_build_object('actor',v->'actor','id',v->'id','generation',v->'generation','cell',v->'cell') order by n),'[]'))
 from jsonb_array_elements(s#>'{p4,g4,board,tokens}') with ordinality q(v,n) where v->>'stage'='board'
$$;
create or replace function ml_p4g4.g4_board_actions(s jsonb,a integer) returns jsonb language sql immutable set search_path=pg_catalog as $$select '{}'::jsonb$$;
create or replace function ml_p4g4.g4_board_pending(s jsonb) returns boolean language sql immutable set search_path=pg_catalog as $$
 select coalesce(s#>'{p4,g4,board,tokens}' @> '[{"stage":"resolve"}]'::jsonb or s->'queue' @> '[{"action":"g4-token-reward"}]'::jsonb,false)
$$;
create or replace function ml_p4g4.g4_board_valid(s jsonb) returns boolean language plpgsql stable set search_path=pg_catalog as $$
declare g jsonb:=s#>'{p4,g4,board}';turn_n bigint:=(s#>>'{stage3,turn}')::bigint;v jsonb;expected jsonb:=ml_p4g4.g4_board_initial(s)->'tokens';i int:=0;a int;
begin
 if not coalesce((select count(*)=5 from jsonb_object_keys(g)) and ml_p4g4.g4_piece_integer(g->'turned',-1,turn_n)
  and jsonb_array_length(g->'placements')=4 and jsonb_array_length(g->'deaths')=4
  and jsonb_array_length(g->'tokens')=jsonb_array_length(expected)
  and jsonb_array_length(g->'replacements')=(select count(distinct x) from jsonb_array_elements(g->'replacements') x where jsonb_typeof(x)='string'),false)
 then return false;end if;
 for a in 0..3 loop
  if not coalesce(ml_p4g4.g4_piece_integer(g->'placements'->a,-1,turn_n) and ml_p4g4.g4_piece_integer(g->'deaths'->a)
   and (g->'deaths'->a='0'::jsonb or (s->'players'->a->>'character'='god-011' and
    s->'players'->a#>'{godState,snapshots}' @> jsonb_build_array(jsonb_build_object('id',g->'deaths'->a)))),false) then return false;end if;
 end loop;
 for v in select value from jsonb_array_elements(g->'tokens') loop
  if not coalesce((select count(*)=6 from jsonb_object_keys(v)) and v->'actor'=expected->i->'actor' and v->'id'=expected->i->'id'
   and ml_p4g4.g4_piece_integer(v->'generation') and ml_p4g4.g4_piece_integer(v->'turn',-1,turn_n)
   and (v->>'stage'='ready' and v->'cell'='null'::jsonb or
    (v->>'generation')::bigint>0 and ml_p4g4.game_data(s,'map') ? (v->>'cell') and (
     v->>'stage'='board' and (select count(*)=1 from jsonb_array_elements(g->'tokens') x where x->>'stage'='board' and x->'cell'=v->'cell')
     or v->>'stage'='resolve' and exists(select 1 from jsonb_array_elements(s->'queue') j where j->>'action' in ('g4-token-resolve','g4-token-reward')
       and j->'actor'=v->'actor' and j#>'{data,id}'=v->'id' and j#>'{data,generation}'=v->'generation'))),false)
  then return false;end if;
  i:=i+1;
 end loop;
 return true;
exception when others then return false;
end$$;

create or replace function ml_p4g4.g4_board_vulnerability(s jsonb,hit jsonb) returns numeric language sql stable set search_path=pg_catalog as $$
 select (hit->>'amount')::numeric+case when (hit->>'amount')::numeric>0 and s->'players'->a->>'character'='god-011'
  and ml_p4g4.stage4_on_board(s,a) and ml_p4g4.stage4_board_water(s,s->'players'->a->>'cell',a) then 1 else 0 end
 from (select (hit->>'target')::int a) x
$$;
create or replace function ml_p4g4.g4_board_scope(s jsonb,v jsonb) returns jsonb language sql immutable set search_path=pg_catalog as $$
 select jsonb_build_object('id',v->'id','generation',v->'generation','turn',s#>'{stage3,turn}')
$$;
create or replace function ml_p4g4.g4_board_pos(s jsonb,a integer,id jsonb) returns integer language sql immutable set search_path=pg_catalog as $$
 select n::int-1 from jsonb_array_elements(s#>'{p4,g4,board,tokens}') with ordinality q(v,n) where v->'actor'=to_jsonb(a) and v->'id'=id
$$;
create or replace function ml_p4g4.g4_board_occupied(s jsonb,cell text) returns boolean language sql stable set search_path=pg_catalog as $$
 select exists(select 1 from generate_series(0,3) n where s->'players'->n->>'cell'=cell and ml_p4g4.stage4_on_board(s,n))
$$;
create or replace function ml_p4g4.g4_board_cells(s jsonb,a integer,from_token text default null) returns jsonb language plpgsql stable set search_path=pg_catalog as $$
declare origin text:=s->'players'->a->>'cell';cells jsonb;
begin
 if not ml_p4g4.stage4_on_board(s,a) then return '[]';end if;
 if from_token is null and ml_p4g4.stage4_board_water(s,origin,a) then return jsonb_build_array(origin);end if;
 select coalesce(jsonb_agg(v->'id' order by n),'[]') into cells
 from jsonb_array_elements(ml_p4g4.game_data(s,'cells')) with ordinality q(v,n)
 where ml_p4g4.distance_for_version(s->>'version',coalesce(from_token,origin),v->>'id')=1
 and not exists(select 1 from jsonb_array_elements(s#>'{p4,g4,board,tokens}') x where x->>'stage'='board' and x->'cell'=v->'id')
 and case when from_token is null then not ml_p4g4.stage4_board_water(s,v->>'id',a) and not ml_p4g4.g4_board_occupied(s,v->>'id')
  and ml_p4g4.stage4_board_empty(s||'{"_fPlacement":true}',a,v->>'id',jsonb_build_array(a))
 else not(coalesce(s#>>'{classic,farmClosed}'='true',false) and v->>'region'='高唐农场') end;
 return cells;
end$$;
create or replace function ml_p4g4.g4_board_start(s jsonb,a integer) returns jsonb language plpgsql stable set search_path=pg_catalog as $$
declare g jsonb:=s#>'{p4,g4,board}';tn jsonb:=s#>'{stage3,turn}';tasks jsonb:='[]';v jsonb;b integer;placed boolean:=false;k text;
begin
 if tn is not null and g->'turned'<>tn and ml_p4g4.stage4_on_board(s,a) then
  s:=jsonb_set(s,'{p4,g4,board}',g||jsonb_build_object('turned',tn,'replacements','[]'::jsonb));
  for v in select value from jsonb_array_elements(g->'tokens') loop
   b:=(v->>'actor')::int;
   if not ml_p4g4.stage4_on_board(s,b) then continue;end if;
   if b=a and v->>'stage'='ready' and not placed and g->'placements'->b<>tn then k:='g4-token-place';placed:=true;
   elsif b<>a and v->>'stage'='board' and v->'turn'<>tn then k:='g4-token-move';
   else continue;end if;
   tasks:=tasks||jsonb_build_array(ml_p4g4.stage3_task(k,jsonb_build_object('actor',b,'data',ml_p4g4.g4_board_scope(s,v))));
  end loop;
 end if;
 return s||jsonb_build_object('_g4BoardTasks',tasks);
end$$;
-- Claim each matching generation at scheduling time, including all pieces of a fallen owner.
create or replace function ml_p4g4.g4_board_claim(s jsonb,a integer,mode text,root text,piece_id jsonb default null)
returns jsonb language plpgsql stable set search_path=pg_catalog as $$
declare v jsonb;i int:=0;tasks jsonb:='[]';d jsonb;
begin
 for v in select value from jsonb_array_elements(s#>'{p4,g4,board,tokens}') loop
  if (case when piece_id is not null then v->'actor'=to_jsonb(a) and v->'id'=piece_id
   when mode='death' then v->>'stage'='board' and v->'actor'=to_jsonb(a)
   else v->>'stage'='board' and v->'cell'=s->'players'->a->'cell' and ml_p4g4.stage4_on_board(s,a) end) then
   s:=jsonb_set(s,array['p4','g4','board','tokens',i::text,'stage'],'"resolve"');
   d:=ml_p4g4.g4_board_scope(s,v)||jsonb_build_object('root',root,'mode',mode,'cell',v->'cell');
   tasks:=tasks||jsonb_build_array(ml_p4g4.stage3_task('g4-token-resolve',jsonb_build_object('actor',v->'actor','data',d)));
  end if;
  i:=i+1;
 end loop;
 return s||jsonb_build_object('_g4BoardTasks',tasks);
end$$;
create or replace function ml_p4g4.g4_board_arrival(s jsonb,a integer,root text) returns jsonb language sql stable set search_path=pg_catalog as $$
 select ml_p4g4.g4_board_claim(s,a,'contact',root)
$$;
create or replace function ml_p4g4.g4_board_death(s jsonb,a integer,death_id integer) returns jsonb language plpgsql stable set search_path=pg_catalog as $$
begin
 if s->'players'->a->>'character'='god-011' and s->'players'->a#>'{godState,snapshots,-1,id}'=to_jsonb(death_id)
  and (s#>>array['p4','g4','board','deaths',a::text])::int<death_id then
  s:=jsonb_set(s,array['p4','g4','board','deaths',a::text],to_jsonb(death_id));
  return ml_p4g4.g4_board_claim(s,a,'death','death:'||a||':'||death_id);
 end if;
 return s||'{"_g4BoardTasks":[]}';
end$$;
create or replace function ml_p4g4.g4_board_hits(s jsonb,a integer,d jsonb,src jsonb) returns jsonb language sql stable set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(jsonb_build_object('target',b,'amount',1,'source',a,'category','response','group',true,'g2Source',src) order by n),'[]')
 from jsonb_array_elements_text(s->'order') with ordinality q(x,n)
 cross join lateral (select x::int b,s->'players'->(x::int)->>'cell' cell) p
 where ml_p4g4.g3_enemy_ok(s,a,b,'role-locked') and ml_p4g4.g2_allowed(s,b,src)
 and case when d->>'mode'='water' then ml_p4g4.stage4_board_water(s,cell,b) or exists(
  select 1 from jsonb_array_elements(ml_p4g4.game_data(s,'cells')) w
  where ml_p4g4.stage4_board_water(s,w->>'id',b) and ml_p4g4.distance_for_version(s->>'version',w->>'id',cell)=1)
 else ml_p4g4.region_at(s->>'version',cell)=ml_p4g4.region_at(s->>'version',d->>'cell') end
$$;
create or replace function ml_p4g4.g4_board_task(s jsonb,t jsonb,at double precision) returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare a int:=(t->>'actor')::int;k text:=t->>'action';d jsonb:=t->'data';i int:=ml_p4g4.g4_board_pos(s,a,d->'id');
 v jsonb:=s#>array['p4','g4','board','tokens',i::text];cells jsonb;hits jsonb;rkey text;
begin
 if v is null or v->'generation'<>d->'generation' then return s;end if;
 if k in ('g4-token-resolve','g4-token-reward') then
  if v->>'stage'<>'resolve' or v->'cell'<>d->'cell' then return s;end if;
  if k='g4-token-resolve' then
   s:=ml_p4g4.g2_skill_source(s,a,'g4-token',false);
   hits:=ml_p4g4.g4_board_hits(s,a,d,s->'_g2Source');s:=s-'_g2Source';
   s:=ml_p4g4.emit(s,'skill','S'||(a+1)||' 生活委员棋子：'||case d->>'mode' when 'death' then '陨落' when 'water' then '水域' else '区域' end||'结算');
   if hits<>'[]'::jsonb then s:=ml_p4g4.damage(s,hits,false);end if;
   return ml_p4g4.stage3_prepend(s,coalesce(s->'_triggers','[]')||jsonb_build_array(ml_p4g4.stage3_task('g4-token-reward',jsonb_build_object('actor',a,'data',d))))-'_triggers';
  end if;
  s:=jsonb_set(s,array['p4','g4','board','tokens',i::text],v||'{"stage":"ready","cell":null}');
  if d->>'mode'<>'contact' or not ml_p4g4.stage4_on_board(s,a) then return s;end if;
  s:=ml_p4g4.heal(s,a,1);rkey:=a||':'||(d->>'root');
  if s#>'{p4,g4,board,replacements}' ? rkey then return s;end if;
  s:=jsonb_set(s,'{p4,g4,board,replacements}',(s#>'{p4,g4,board,replacements}')||to_jsonb(rkey));
  cells:=ml_p4g4.g4_board_cells(s,a);
  if cells<>'[]'::jsonb then return ml_p4g4.select_choice(s,'g4-token-replace',a,at,jsonb_build_object('cells',cells,'data',ml_p4g4.g4_board_scope(s,v)||jsonb_build_object('root',d->'root')));end if;
 elsif d->'turn'=s#>'{stage3,turn}' and ml_p4g4.stage4_on_board(s,a) then
  if k='g4-token-place' and v->>'stage'='ready' and s->'active'=t->'actor' and s#>array['p4','g4','board','placements',a::text]<>d->'turn' then
   s:=jsonb_set(s,array['p4','g4','board','placements',a::text],d->'turn');cells:=ml_p4g4.g4_board_cells(s,a);
   if cells<>'[]'::jsonb then return ml_p4g4.select_choice(s,k,a,at,jsonb_build_object('cells',cells,'data',d));end if;
  elsif k='g4-token-move' and v->>'stage'='board' and s->'active'<>t->'actor' and v->'turn'<>d->'turn' then
   cells:=ml_p4g4.g4_board_cells(s,a,v->>'cell');
   if cells<>'[]'::jsonb then
    s:=jsonb_set(s,array['p4','g4','board','tokens',i::text,'turn'],d->'turn');
    return ml_p4g4.select_choice(s,k,a,at,jsonb_build_object('cells',cells,'data',d));
   end if;
  end if;
 end if;
 return s;
end$$;
create or replace function ml_p4g4.g4_board_choose(s jsonb,c jsonb,cmd jsonb,at double precision,timeout boolean)
returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare a int:=(c->>'actor')::int;k text:=c->>'kind';d jsonb:=c->'data';i int:=ml_p4g4.g4_board_pos(s,a,d->'id');
 v jsonb:=s#>array['p4','g4','board','tokens',i::text];cell text:=cmd->>'cell';mode text;root text:=coalesce(d->>'root','turn:'||(d->>'turn'));
begin
 if timeout then return s;end if;
 perform ml_p4g4.need(not exists(select 1 from jsonb_object_keys(cmd) x where x not in ('type','id','revision','actor','choice','cell','accept'))
  and (not(cmd ? 'cell') or jsonb_typeof(cmd->'cell') in ('null','string')) and (not(cmd ? 'accept') or cmd->'accept'='false' and cell is null),'棋子选择只接受落格或放弃');
 if cell is null then return s;end if;
 perform ml_p4g4.need(v is not null and v->'generation'=d->'generation' and d->'turn'=s#>'{stage3,turn}' and ml_p4g4.stage4_on_board(s,a)
  and c->'cells' ? cell,'棋子选择窗口已失效');
 if k='g4-token-move' then
  perform ml_p4g4.need(s->'active'<>c->'actor' and v->>'stage'='board' and v->'turn'=d->'turn' and ml_p4g4.g4_board_cells(s,a,v->>'cell') ? cell,'棋子移动落格无效');
  if ml_p4g4.g4_board_occupied(s,cell) then mode:='contact';root:='token-move:'||(c->>'id');end if;
 else
  perform ml_p4g4.need(v->>'stage'='ready' and ml_p4g4.g4_board_cells(s,a) ? cell
   and (k='g4-token-place' and s->'active'=c->'actor' and s#>array['p4','g4','board','placements',a::text]=d->'turn'
    or k='g4-token-replace' and d ? 'root' and s#>'{p4,g4,board,replacements}' ? (a||':'||(d->>'root'))),'棋子放置落格无效');
  perform ml_p4g4.need((v->>'generation')::bigint<9007199254740991,'棋子代际无效');
  v:=v||jsonb_build_object('generation',(v->>'generation')::bigint+1,'turn',d->'turn','stage','board');
  if ml_p4g4.stage4_board_water(s,s->'players'->a->>'cell',a) then mode:='water';end if;
 end if;
 s:=jsonb_set(s,array['p4','g4','board','tokens',i::text],v||jsonb_build_object('cell',cell));
 if mode is not null then
  s:=ml_p4g4.g4_board_claim(s,a,mode,root,d->'id');
  s:=ml_p4g4.stage3_prepend(s,s->'_g4BoardTasks')-'_g4BoardTasks';
 end if;
 return s;
end$$;

-- Each chain has one cost and a visited-seat set. The exact prepared hit and
-- the eventual relocation commit write independent receipts before continuation.
create or replace function ml_p4g4.g4_man_initial() returns jsonb language sql immutable set search_path=pg_catalog as $$
 select '{"used":[-1,-1,-1,-1],"chains":[]}'::jsonb
$$;
create or replace function ml_p4g4.g4_man_pending(s jsonb) returns boolean language sql immutable set search_path=pg_catalog as $$
 select coalesce(jsonb_array_length(s#>'{p4,g4,man,chains}')>0,false)
$$;
create or replace function ml_p4g4.g4_man_index(s jsonb,a integer,id jsonb) returns integer language sql immutable set search_path=pg_catalog as $$
 select n::int-1 from jsonb_array_elements(s#>'{p4,g4,man,chains}') with ordinality q(v,n) where v->'actor'=to_jsonb(a) and v->'id'=id
$$;
create or replace function ml_p4g4.g4_man_critical(s jsonb,a integer,id jsonb) returns boolean language sql immutable set search_path=pg_catalog as $$
 select coalesce(id<>'null' and (s#>'{p4,g4,zeros}') @> jsonb_build_array(jsonb_build_object('id',id,'actor',a,'first',true,'stage','response')),false)
$$;
create or replace function ml_p4g4.g4_man_can(s jsonb,a integer,id jsonb) returns boolean language sql immutable set search_path=pg_catalog as $$
 select coalesce(p->>'character'='god-016' and (ml_p4g4.stage4_on_board(s,a) or
  ml_p4g4.g4_man_critical(s,a,id) and p->'hp'='0' and p->'eliminated'='null' and not coalesce((p#>>'{godState,eliminated}')::boolean,false)
  and (p->>'maxHp')::numeric>0 and s#>array['stage3','deathTurns',a::text]<>'-1' and
  not coalesce((s#>>array['stage4','offMap',a::text])::boolean,false)),false)
 from (select s->'players'->a p) u
$$;
create or replace function ml_p4g4.g4_man_funded(s jsonb,a integer) returns boolean language sql immutable set search_path=pg_catalog as $$
 select coalesce((s->'players'->a->>'ap')::numeric>=1 and jsonb_array_length(s->'players'->a->'hand')>0,false)
$$;
create or replace function ml_p4g4.g4_man_valid(s jsonb) returns boolean language plpgsql stable set search_path=pg_catalog as $$
declare g jsonb:=s#>'{p4,g4,man}';c jsonb;a int;id jsonb;ch jsonb:=s->'choice';tn bigint:=(s#>>'{stage3,turn}')::bigint;
begin
 if not coalesce((select count(*)=2 from jsonb_object_keys(g)) and jsonb_array_length(g->'used')=4
  and jsonb_array_length(g->'chains')=(select count(distinct x->'id') from jsonb_array_elements(g->'chains') x),false) then return false;end if;
 for a in 0..3 loop
  if not coalesce(g->'used'->a='-1' or ml_p4g4.g4_piece_integer(g->'used'->a,0,tn) and s->'players'->a->>'character'='god-016',false) then return false;end if;
 end loop;
 for c in select value from jsonb_array_elements(g->'chains') loop
  a:=(c->>'actor')::int;id:=c->'id';
  if not coalesce((select count(*)=8 from jsonb_object_keys(c)) and ml_p4g4.g4_piece_integer(id,1,(s#>>'{p4,g4,serial}')::bigint)
   and ml_p4g4.g4_piece_integer(c->'actor',0,3) and s->'players'->a->>'character'='god-016'
   and (c->'zero'='null' or ml_p4g4.g4_piece_integer(c->'zero',1) and ml_p4g4.g4_man_critical(s,a,c->'zero'))
   and c#>>'{src,identity}'='skill:g4-man' and ml_p4g4.g4_piece_integer(c#>'{src,root}',1,(s#>>'{p4,g2,serial}')::bigint)
   and c#>'{src,source}'=c->'actor' and c#>'{src,active}'=to_jsonb(c->'zero'='null')
   and jsonb_array_length(c->'visited') between 1 and 3 and jsonb_array_length(c->'visited')=(
    select count(distinct v) from jsonb_array_elements(c->'visited') v where ml_p4g4.g4_piece_integer(v,0,3) and v<>c->'actor')
   and c->>'stage' in ('hit','steer','pushing','next') and jsonb_typeof(c->'moved')='boolean'
   and (c->'loss'='null' or jsonb_typeof(c->'loss')='number' and ml_p4g4.g4_piece_integer(to_jsonb((c->>'loss')::numeric*2)))
   and ((ch->'actor'=c->'actor' and ch->>'kind' in ('g4-elbow-next','g4-elbow-push') and ch#>'{data,id}'=id)
    or exists(select 1 from jsonb_array_elements(s->'queue') j where j->'actor'=c->'actor' and j->>'action' like 'g4-man-%' and j#>'{data,id}'=id)),false)
  then return false;end if;
 end loop;
 return true;
exception when others then return false;
end$$;
create or replace function ml_p4g4.g4_man_origin(src jsonb) returns text language sql immutable set search_path=pg_catalog as $$
 select case when src->>'active'='true' then 'role-active' else 'role-locked' end
$$;
create or replace function ml_p4g4.g4_man_preview(s jsonb,a integer,active boolean) returns jsonb language sql immutable set search_path=pg_catalog as $$
 select jsonb_build_object('identity','skill:g4-man','source',a,'root',(s#>>'{p4,g2,serial}')::bigint+1,'active',active)
$$;
create or replace function ml_p4g4.g4_man_targets(s jsonb,a integer,src jsonb,visited jsonb default '[]') returns jsonb language sql stable set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(b order by n),'[]') from jsonb_array_elements_text(s->'order') with ordinality q(x,n)
 cross join lateral (select x::int b,ml_p4g4.region_at(s->>'version',s->'players'->a->>'cell') r,
  ml_p4g4.region_at(s->>'version',s->'players'->(x::int)->>'cell') dest) p
 where b<>a and not(visited @> jsonb_build_array(b)) and ml_p4g4.stage4_on_board(s,b)
 and (r=dest or ml_p4g4.neighbor_for_version(s->>'version',r,dest))
 and ml_p4g4.character_effect_allowed(jsonb_build_object('origin',ml_p4g4.g4_man_origin(src),'actor',a,'roleModifiers','[]'::jsonb),b,s->'players'->b->>'character')
 and not ml_p4g4.stage4_single_protected(s,a,b) and ml_p4g4.p4d_damage_allowed(s,jsonb_build_object('target',b,'source',a,'amount',1,'category','response'))
 and ml_p4g4.g2_allowed(s,b,src)
$$;
create or replace function ml_p4g4.g4_man_actions(s jsonb,a integer) returns jsonb language plpgsql stable set search_path=pg_catalog as $$
declare targets jsonb:='[]';
begin
 if s->>'phase'='action' and s->'choice'='null' and s->'active'=to_jsonb(a) and ml_p4g4.g4_man_can(s,a,null)
  and ml_p4g4.p3h_active_allowed(s,a) and s#>array['p4','g4','man','used',a::text]<>coalesce(nullif(s#>'{p4,g4,actionTurn}','null'),s#>'{stage3,turn}') and ml_p4g4.g4_man_funded(s,a)
 then targets:=ml_p4g4.g4_man_targets(s,a,ml_p4g4.g4_man_preview(s,a,true));end if;
 return jsonb_build_object('available',targets<>'[]'::jsonb,'targets',targets);
end$$;
create or replace function ml_p4g4.g4_man_job(action text,c jsonb) returns jsonb language sql immutable set search_path=pg_catalog as $$
 select ml_p4g4.stage3_task(action,jsonb_build_object('actor',c->'actor','data',jsonb_build_object('id',c->'id')))
$$;
create or replace function ml_p4g4.g4_man_start(s jsonb,a integer,b integer,zero_id jsonb) returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare id bigint:=(s#>>'{p4,g4,serial}')::bigint+1;src jsonb;chain jsonb;cards jsonb:=s->'players'->a->'hand';ap numeric:=(s->'players'->a->>'ap')::numeric;
begin
 perform ml_p4g4.need(ml_p4g4.g4_man_can(s,a,zero_id) and ml_p4g4.g4_man_funded(s,a) and id<=9007199254740991,'连肘缺少有效角色、费用或事件');
 s:=ml_p4g4.g2_skill_source(s,a,'g4-man',zero_id is null);src:=s->'_g2Source';s:=s-'_g2Source';
 chain:=jsonb_build_object('id',id,'actor',a,'zero',zero_id,'src',src,'visited',jsonb_build_array(b),'stage','hit','loss',null,'moved',false);
 s:=jsonb_set(jsonb_set(s,'{p4,g4,serial}',to_jsonb(id)),'{p4,g4,man,chains}',(s#>'{p4,g4,man,chains}')||jsonb_build_array(chain));
 s:=ml_p4g4.exercise_discard(jsonb_set(s,array['players',a::text,'hand'],'[]'),cards);
 s:=ml_p4g4.p3d_pay(s,a,ap);
 s:=ml_p4g4.emit(s,'skill','S'||(a+1)||case when zero_id is null then ' 连肘' else ' 牢' end||'：支付'||trim_scale(ap)||'AP与'||jsonb_array_length(cards)||'张手牌');
 return ml_p4g4.stage3_prepend(s,ml_p4g4.g2_recipients(s,src,jsonb_build_array(b),jsonb_build_array(ml_p4g4.g4_man_job('g4-man-hit',chain))));
end$$;
create or replace function ml_p4g4.g4_man_skill(s jsonb,cmd jsonb,at double precision) returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare a int:=(cmd->>'actor')::int;act jsonb:=ml_p4g4.g4_man_actions(s,a);
begin
 perform ml_p4g4.need(not exists(select 1 from jsonb_object_keys(cmd) v where v not in ('type','id','revision','actor','kind','target'))
  and ml_p4g4.g4_piece_integer(cmd->'target',0,3) and act->>'available'='true' and act->'targets' @> jsonb_build_array(cmd->'target'),'连肘目标、费用或次数无效');
 s:=jsonb_set(s,array['p4','g4','man','used',a::text],coalesce(nullif(s#>'{p4,g4,actionTurn}','null'),s#>'{stage3,turn}'));
 s:=ml_p4g4.p4a_append(jsonb_set(s,'{phase}','"resolving"'),jsonb_build_array(ml_p4g4.stage3_task('p4c-end')));
 return ml_p4g4.g4_man_start(s,a,(cmd->>'target')::int,null);
end$$;
create or replace function ml_p4g4.g4_man_zero(s jsonb,z jsonb,at double precision) returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare a int:=(z->>'actor')::int;targets jsonb;
begin
 if z->>'first'='true' and ml_p4g4.g4_man_critical(s,a,z->'id') and ml_p4g4.g4_man_can(s,a,z->'id') and ml_p4g4.g4_man_funded(s,a) then
  targets:=ml_p4g4.g4_man_targets(s,a,ml_p4g4.g4_man_preview(s,a,false));
  if targets<>'[]'::jsonb then return ml_p4g4.select_choice(s,'g4-elbow-first',a,at,jsonb_build_object('targets',targets,'data',jsonb_build_object('id',z->'id')));end if;
 end if;
 return s;
end$$;
create or replace function ml_p4g4.g4_man_loss(s jsonb,hit jsonb,actual numeric) returns jsonb language plpgsql immutable set search_path=pg_catalog as $$
declare i int;c jsonb;
begin
 if hit ? 'g4Man' and hit->'source'<>'null' then
  i:=ml_p4g4.g4_man_index(s,(hit->>'source')::int,hit->'g4Man');c:=s#>array['p4','g4','man','chains',i::text];
  if c->>'stage'='hit' and c#>'{visited,-1}'=hit->'target' and c->'loss'='null' and hit#>'{g2Source,root}'=c#>'{src,root}' then
   s:=jsonb_set(s,array['p4','g4','man','chains',i::text,'loss'],to_jsonb(actual));
  end if;
 end if;
 return s;
end$$;
create or replace function ml_p4g4.g4_man_moved(s jsonb,actor integer,from_cell text,to_cell text,root text,source integer)
returns jsonb language plpgsql immutable set search_path=pg_catalog as $$
declare i int:=0;c jsonb;
begin
 if from_cell<>to_cell and root like 'g4-man:%' then
  for c in select value from jsonb_array_elements(s#>'{p4,g4,man,chains}') loop
   if c->'actor'=to_jsonb(source) and c#>'{visited,-1}'=to_jsonb(actor) and c->>'stage'='pushing'
    and root='g4-man:'||(c->>'id')||':'||actor then
    return jsonb_set(s,array['p4','g4','man','chains',i::text,'moved'],'true');
   end if;
   i:=i+1;
  end loop;
 end if;
 return s;
end$$;
create or replace function ml_p4g4.g4_man_close(s jsonb,i integer,c jsonb) returns jsonb language sql immutable set search_path=pg_catalog as $$
 select jsonb_set(ml_p4g4.g2_clear(s,c->'src'),'{p4,g4,man,chains}',(s#>'{p4,g4,man,chains}')-i)
$$;
create or replace function ml_p4g4.g4_man_cells(s jsonb,c jsonb) returns jsonb language plpgsql stable set search_path=pg_catalog as $$
declare a int:=(c->>'actor')::int;b int:=(c#>>'{visited,-1}')::int;origin text:=s->'players'->a->>'cell';pos text:=s->'players'->b->>'cell';cells jsonb;
begin
 if not ml_p4g4.g4_man_can(s,a,c->'zero') or not ml_p4g4.stage4_on_board(s,b) or ml_p4g4.g2_protected(s,b,a)
  or not ml_p4g4.character_effect_allowed(jsonb_build_object('origin',ml_p4g4.g4_man_origin(c->'src'),'actor',a,'roleModifiers','[]'::jsonb),b,s->'players'->b->>'character')
 then return '[]';end if;
 select coalesce(jsonb_agg(v order by n),'[]') into cells from jsonb_array_elements_text(ml_p4g4.stage3_elbow_cells(s,a,b)) with ordinality q(v,n)
 where ml_p4g4.distance_for_version(s->>'version',pos,v)=1 and (origin=pos or ml_p4g4.distance_for_version(s->>'version',origin,v)>ml_p4g4.distance_for_version(s->>'version',origin,pos))
 and ml_p4g4.p4d_teleport_allowed(s,b,v,'move') and ml_p4g4.playtest_relocation_cell(s,b,pos,v)=v
 and ml_p4g4.stage4_board_empty(s,b,v,jsonb_build_array(b)) and not ml_p4g4.g4_board_occupied(s,v);
 return cells;
end$$;
-- Re-check after consent / redirection. Only the original unchanged source
-- may earn a movement receipt, and never through automatic destination remapping.
create or replace function ml_p4g4.g4_man_allows_move(s jsonb,target integer,cell text,root text,source integer,requested text default null)
returns boolean language plpgsql stable set search_path=pg_catalog as $$
declare c jsonb;
begin
 if root is null or root not like 'g4-man:%' or s#>'{p4,g4,man}' is null then return true;end if;
 for c in select value from jsonb_array_elements(s#>'{p4,g4,man,chains}') loop
  if c#>'{visited,-1}'=to_jsonb(target) and root='g4-man:'||(c->>'id')||':'||target then
   return coalesce(c->>'stage'='pushing' and (source is distinct from (c->>'actor')::int or
    cell=coalesce(requested,cell) and ml_p4g4.g4_man_cells(s,c) ? cell),false);
  end if;
 end loop;
 return false;
end$$;
create or replace function ml_p4g4.g4_man_reward(s jsonb,c jsonb) returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare a int:=(c->>'actor')::int;p jsonb:=s->'players'->a;hp numeric:=(p->>'hp')::numeric;bonus numeric;shield numeric;
begin
 if coalesce((c->>'loss')::numeric,0)<=0 or not ml_p4g4.g4_man_can(s,a,c->'zero') then return s;end if;
 if hp=0 then
  if c->'zero'<>'null' and (c->>'loss')::numeric>=0.5 then return ml_p4g4.g4_critical_heal(s,a,1);end if;
  return s;
 end if;
 bonus:=greatest(0,1-greatest(0,(p->>'maxHp')::numeric-hp));
 s:=ml_p4g4.heal(s,a,1);shield:=(s->'players'->a->>'shield')::numeric;bonus:=least(greatest(0,2-shield),bonus);
 if bonus>0 then
  s:=jsonb_set(s,array['players',a::text,'shield'],to_jsonb(shield+bonus));
  s:=ml_p4g4.emit(s,'shield','S'||(a+1)||' 连肘自然溢出：获得'||trim_scale(bonus)||'护盾 → '||trim_scale(shield+bonus));
 end if;
 return s;
end$$;
create or replace function ml_p4g4.g4_man_task(s jsonb,t jsonb,at double precision) returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare a int:=(t->>'actor')::int;k text:=t->>'action';i int:=ml_p4g4.g4_man_index(s,a,t#>'{data,id}');
 c jsonb:=s#>array['p4','g4','man','chains',i::text];b int:=(c#>>'{visited,-1}')::int;cells jsonb;targets jsonb;hit jsonb;
begin
 if i is null then return s;end if;
 if k='g4-man-hit' then
  if c->>'stage'<>'hit' or not ml_p4g4.g4_man_can(s,a,c->'zero') or not(ml_p4g4.g4_man_targets(s,a,c->'src') @> jsonb_build_array(b))
  then return ml_p4g4.g4_man_close(s,i,c);end if;
  hit:=jsonb_build_object('target',b,'amount',1,'source',a,'category','response','g2Source',c->'src','g4Man',c->'id');
  s:=ml_p4g4.damage(s,jsonb_build_array(hit),false);
  return ml_p4g4.stage3_prepend(s,coalesce(s->'_triggers','[]')||jsonb_build_array(ml_p4g4.g4_man_job('g4-man-steer',c)))-'_triggers';
 elsif k='g4-man-steer' then
  if c->>'stage'<>'hit' then return s;end if;
  s:=jsonb_set(s,array['p4','g4','man','chains',i::text,'stage'],'"steer"');
  s:=ml_p4g4.g4_man_reward(s,c);
  if c->'loss'='null' or not ml_p4g4.stage4_on_board(s,a) then return ml_p4g4.g4_man_close(s,i,c);end if;
  cells:=ml_p4g4.g4_man_cells(s,c);
  if cells='[]'::jsonb then return ml_p4g4.g4_man_close(s,i,c);end if;
  return ml_p4g4.select_choice(s,'g4-elbow-push',a,at,jsonb_build_object('source',b,'cells',cells,'data',t->'data'));
 elsif k='g4-man-next' then
  if c->>'stage'<>'pushing' then return s;end if;
  if coalesce((c->>'loss')::numeric,0)<=0 or c->>'moved'<>'true' or not ml_p4g4.stage4_on_board(s,a) or jsonb_array_length(c->'visited')>=3
  then return ml_p4g4.g4_man_close(s,i,c);end if;
  targets:=ml_p4g4.g4_man_targets(s,a,c->'src',c->'visited');
  if targets='[]'::jsonb then return ml_p4g4.g4_man_close(s,i,c);end if;
  s:=jsonb_set(s,array['p4','g4','man','chains',i::text,'stage'],'"next"');
  return ml_p4g4.select_choice(s,'g4-elbow-next',a,at,jsonb_build_object('targets',targets,'data',t->'data'));
 end if;
 raise exception '未知连肘任务';
end$$;
create or replace function ml_p4g4.g4_man_choose(s jsonb,c jsonb,cmd jsonb,at double precision,timeout boolean)
returns jsonb language plpgsql volatile set search_path=pg_catalog as $$
declare a int:=(c->>'actor')::int;k text:=c->>'kind';id jsonb:=c#>'{data,id}';i int:=ml_p4g4.g4_man_index(s,a,id);
 chain jsonb:=s#>array['p4','g4','man','chains',i::text];b int;key text:=case when k='g4-elbow-push' then 'cell' else 'target' end;
 v jsonb:=case when timeout then null else nullif(cmd->key,'null') end;root text;
begin
 if not timeout then
  perform ml_p4g4.need(not exists(select 1 from jsonb_object_keys(cmd) f where f not in ('type','id','revision','actor','choice',key,'accept'))
   and (v is null or (key='cell' and jsonb_typeof(v)='string' or key='target' and ml_p4g4.g4_piece_integer(v,0,3)))
   and (not(cmd ? 'accept') or cmd->'accept'='false' and v is null),'连肘选择只接受合法目标、落格或放弃');
 end if;
 if k='g4-elbow-first' then
  if v is null then return s;end if;
  perform ml_p4g4.need(ml_p4g4.g4_man_critical(s,a,id) and ml_p4g4.g4_man_can(s,a,id) and ml_p4g4.g4_man_funded(s,a)
   and c->'targets' @> jsonb_build_array(v) and ml_p4g4.g4_man_targets(s,a,ml_p4g4.g4_man_preview(s,a,false)) @> jsonb_build_array(v),'牢的目标或资源已失效');
  return ml_p4g4.g4_man_start(s,a,(v#>>'{}')::int,id);
 end if;
 perform ml_p4g4.need(i is not null,'连肘事件已失效');
 if k='g4-elbow-push' then
  perform ml_p4g4.need(chain->>'stage'='steer','连肘撞位状态无效');
  if v is null then return ml_p4g4.g4_man_close(s,i,chain);end if;
  b:=(chain#>>'{visited,-1}')::int;
  perform ml_p4g4.need(c->'source'=to_jsonb(b) and c->'cells' ? (v#>>'{}') and ml_p4g4.g4_man_cells(s,chain) ? (v#>>'{}'),'连肘撞位无效');
  s:=jsonb_set(s,array['p4','g4','man','chains',i::text,'stage'],'"pushing"');
  root:='g4-man:'||(id#>>'{}')||':'||b;
  s:=ml_p4g4.p3e_relocate(s,b,v#>>'{}',false,false,true,a,root,'move',jsonb_build_object('g2Origin',ml_p4g4.g4_man_origin(chain->'src')));
  return ml_p4g4.stage3_prepend(s,(s->'_relocationTasks')||jsonb_build_array(ml_p4g4.g4_man_job('g4-man-next',chain)))-'_relocationTasks';
 end if;
 perform ml_p4g4.need(k='g4-elbow-next' and chain->>'stage'='next','连肘续击状态无效');
 if v is null then return ml_p4g4.g4_man_close(s,i,chain);end if;
 perform ml_p4g4.need(ml_p4g4.stage4_on_board(s,a) and jsonb_array_length(chain->'visited')<3 and c->'targets' @> jsonb_build_array(v)
  and ml_p4g4.g4_man_targets(s,a,chain->'src',chain->'visited') @> jsonb_build_array(v),'连肘续击目标无效');
 chain:=chain||jsonb_build_object('stage','hit','loss',null,'moved',false,'visited',(chain->'visited')||jsonb_build_array(v));
 s:=jsonb_set(s,array['p4','g4','man','chains',i::text],chain);
 return ml_p4g4.stage3_prepend(s,ml_p4g4.g2_recipients(s,chain->'src',jsonb_build_array(v),jsonb_build_array(ml_p4g4.g4_man_job('g4-man-hit',chain))));
end$$;
