-- These lookups use mapDefinition, not the similarly named runtimeData.map:
-- their authoritative sections must stay distinct after catalog refreshes.
create or replace function ml_private.region_at(v text,cell text) returns text language plpgsql stable
set search_path=pg_catalog,ml_private as $$
declare region text:=ml_private.lat31_map_cell(v,cell)->>'region';
begin
 perform ml_private.need(region is not null,'位置无效');
 return region;
end $$;

create or replace function ml_private.distance_for_version(v text,a text,b text) returns integer language plpgsql stable
set search_path=pg_catalog,ml_private as $$
declare x jsonb:=ml_private.lat31_map_cell(v,a); y jsonb:=ml_private.lat31_map_cell(v,b);
begin
 perform ml_private.need(x is not null and y is not null,'位置无效');
 return abs((x->>'row')::int-(y->>'row')::int)+abs((x->>'col')::int-(y->>'col')::int);
end $$;

create or replace function ml_private.classic_native(s jsonb,a integer) returns boolean language sql stable
set search_path=pg_catalog,ml_private as $$
 select coalesce((ml_private.lat31_part(s->>'version','characterTraits')#>>array[s->'players'->a->>'character','waterNative'])::boolean,false)
$$;

create or replace function ml_private.location_card_allowed(v text,cell text,card text) returns boolean language sql stable
set search_path=pg_catalog,ml_private as $$
 select case when v in ('web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.20')
 then not (coalesce(ml_private.lat31_part(v,'locationPolicy')#>array['prohibitedCards',ml_private.region_at(v,cell)],'[]'::jsonb) ? split_part(card,'#',1))
 else not (v in ('web-v0.1.4','web-v0.1.5','web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9') and ml_private.region_at(v,cell) in ('教学楼','秀松苑') and split_part(card,'#',1) in ('basic-009','basic-010')) end
$$;

-- Same breadth-first expansion as 029. Project the 32 coordinates once per
-- expansion, not once for each region pair. Do not follow regions that the
-- selected version does not list, or assume that its board is rectangular.
create or replace function ml_private.p3g_card_range(s jsonb,a integer,d jsonb,cell text) returns boolean language plpgsql stable
set search_path=pg_catalog,ml_private as $$
declare
 v text:=s->>'version';
 origin text:=ml_private.region_at(v,s#>>array['players',a::text,'cell']);
 dest text:=ml_private.region_at(v,cell);
 reached jsonb:=jsonb_build_array(origin);
 board jsonb;
 bonus integer:=jsonb_array_length(ml_private.p3g_combat_gears(s,a,'basic-058'));
 hops integer:=bonus+case when d->>'range'='adjacent' then 1 else 0 end;
begin
 if ml_private.p3c_feather(s,a) and d->>'type'='attack' or d->>'range'='global' or origin=dest then return true;end if;
 if hops=0 then return false;end if;
 board:=ml_private.lat31_part(v,'mapDefinition');
 for i in 1..hops loop
  with cells as materialized (
   select c->>'region' region,
          (board#>>array['map',c->>'id','row'])::int r,
          (board#>>array['map',c->>'id','col'])::int col
   from jsonb_array_elements(board->'cells') c
  ), adjacent as (
   select distinct y.region from cells x join cells y on abs(x.r-y.r)+abs(x.col-y.col)=1
    where reached ? x.region and x.region<>y.region
  )
  select coalesce(jsonb_agg(key order by key),'[]') into reached
   from jsonb_object_keys(board->'regions') key
   where reached ? key or key in (select region from adjacent);
 end loop;
 return reached ? dest;
end $$;

-- For v19/v20 an unblocked board with no water-restricting mount has no
-- cell-dependent entry rule except occupancy and the farm closure. Resolve
-- shared/copied mounts and the four physical occupants once. Keep the original
-- predicate for every special case and every older rule version.
create or replace function ml_private.p3_potato_cells(s jsonb,a integer) returns jsonb language plpgsql stable
set search_path=pg_catalog,ml_private as $$
declare occupied_cells jsonb; board jsonb;
 closed boolean:=coalesce((s#>>'{classic,farmClosed}')::boolean,(s->>'farmClosed')::boolean,false);
begin
 if s->>'version' in ('web-v0.1.19','web-v0.1.20')
    -- classic_enter uses mapDefinition, while stage4_board_entry uses runtime.
    -- With different maps, preserve both checks via the canonical path below.
    and (not closed or ml_private.game_data(s,'map')=ml_private.lat31_part(s->>'version','mapDefinition')->'map')
    and coalesce(s#>'{stage4,blocks}','[]')='[]'::jsonb
    and not exists(select 1 from ml_private.arr(ml_private.p3h_gear_cards(s,a)) gear
      where ml_private.stage4_equipment_definition(s,gear#>>'{}') in ('basic-063','basic-064')) then
  board:=ml_private.game_data(s,'map');
  select coalesce(jsonb_agg(p->'cell'),'[]') into occupied_cells
   from ml_private.arr(s->'players') p
   where (p->>'hp')::int>0 and (p->>'seat')::int<>-1
     and ml_private.stage4_on_board(s,(p->>'seat')::int)
     and ml_private.p3h_blocks(s,-1,(p->>'seat')::int);
  return (select coalesce(jsonb_agg(c->'id' order by ord),'[]')
   from jsonb_array_elements(ml_private.game_data(s,'cells')) with ordinality t(c,ord)
   where board ? (c->>'id') and not (occupied_cells ? (c->>'id'))
     and (not closed or board#>>array[c->>'id','region']<>'高唐农场'));
 end if;
 return (select coalesce(jsonb_agg(c->'id'),'[]') from ml_private.arr(ml_private.game_data(s,'cells')) c
  where ml_private.classic_enter(s,c->>'id') and not ml_private.occupied(s,c->>'id')
   and ml_private.stage3_can_enter(s,a,c->>'id'));
end $$;

-- 031 classic_step_cost returns a cost only for a native landing or a
-- Manhattan neighbor. Reject impossible costs before expensive board checks.
-- Keep the runtime cell order, the mapDefinition coordinates used by
-- distance_for_version, and both independent walk validations. Unknown
-- coordinates fall through to the original cost function (not a rejection).
create or replace function ml_private.legal_steps(s jsonb) returns jsonb language plpgsql stable set search_path=pg_catalog,ml_private as $$ declare result jsonb:='[]';c jsonb;a integer:=(s->>'active')::int;p jsonb:=s->'players'->a;cost integer;target integer;valid boolean;
 fast boolean:=s->>'version' in ('web-v0.1.19','web-v0.1.20');
 landings jsonb; board jsonb; origin jsonb; dest jsonb;
begin
 if s->>'version' not in ('web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.20') then return ml_private.legal_steps_before_stage3(s);end if;
 if s->>'phase'<>'moving' or s->'movement'='null'::jsonb then return result;end if;
 if fast then
  landings:=ml_private.classic_landings(s,a);
  board:=ml_private.lat31_part(s->>'version','mapDefinition')->'map';
  origin:=board->(p->>'cell');
 end if;
 for c in select * from ml_private.arr(ml_private.game_data(s,'cells')) loop
  if fast and not (landings ? (c->>'id')) then
   dest:=board->(c->>'id');
   if abs((origin->>'row')::int-(dest->>'row')::int)
     +abs((origin->>'col')::int-(dest->>'col')::int)<>1 then continue;end if;
  end if;
  cost:=ml_private.classic_step_cost(s,a,c->>'id');
  if fast and (cost is null or cost>(s#>>'{movement,remaining}')::int) then continue;end if;
 if not ml_private.p3f_preview_move(s,a,c->>'id') or not ml_private.stage3_can_enter(s,a,c->>'id') or (s#>>'{movement,direction}' is not null and not ml_private.stage3_west_step(p->>'cell',c->>'id',s#>>'{movement,direction}')) then continue;end if;
 select (q->>'seat')::int into target from ml_private.arr(s->'players') q where (q->>'hp')::int>0 and (q->>'seat')::int<>a and ml_private.p3h_blocks(s,a,(q->>'seat')::int) and q->'cell'=c->'id' limit 1;
 if target is not null and (p->>'character'='character-040' or s->>'version' in ('web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.20') and p->>'character'<>'character-045' and not ml_private.p3g_haki(s,a)) then continue;end if;
 if target is not null and p->>'character'='character-045' then valid:=not(ml_private.p3e_enabled(s) and s#>>array['players',target::text,'character']='character-016' and coalesce(s#>>array['stage3','e','permissions',ml_private.p3e_root(s)||':'||a||':'||target],'true')='false') and cost is not null and cost<=(s#>>'{movement,remaining}')::int and not ml_private.stage4_location_stops(s,a,c->>'id') and jsonb_array_length(ml_private.stage3_collision_path(ml_private.stage3_board(s),a,target,ml_private.stage3_direction(s,p->>'cell',c->>'id')))>0;
 else valid:=cost is not null and cost<=(s#>>'{movement,remaining}')::int and ml_private.escape(s,a,c->>'id',(s#>>'{movement,remaining}')::int-cost);end if;
 if valid then result:=result||jsonb_build_array(c->'id');end if;end loop;return result;
end $$;

-- 030 observer: preserve all pending-turn checks (including ties) before
-- skipping a redundant whole-state copy. Compare JSON, not projected text:
-- absent, null or string flags must still become JSON booleans.
create or replace function ml_private.p3h_observe_hp(s jsonb,initial boolean default false) returns jsonb language plpgsql immutable set search_path=pg_catalog,ml_private as $$declare q jsonb;a integer;minhp integer;low boolean;begin
 if not ml_private.p3h_enabled(s) then return s;end if;select min((v->>'hp')::int) into minhp from ml_private.arr(s->'players') v where (v->>'hp')::int>0;
 for q in select * from ml_private.arr(s->'players') loop a:=(q->>'seat')::int;low:=(q->>'hp')::int>0 and (q->>'hp')::int=minhp;
 if not initial and q->>'character'='character-015' and low and s#>>array['stage3','h','lowest',a::text]='false' and a<>(s->>'active')::int and not(s#>'{stage3,h,pendingTurns}' @> jsonb_build_array(a)) then s:=jsonb_set(s,'{stage3,h,pendingTurns}',(s#>'{stage3,h,pendingTurns}')||jsonb_build_array(a));end if;
 if (s#>array['stage3','h','lowest',a::text]) is distinct from to_jsonb(coalesce(low,false)) then
  s:=jsonb_set(s,array['stage3','h','lowest',a::text],to_jsonb(coalesce(low,false)));
 end if;end loop;return s;end $$;

-- 031 stage3_handle_task: the seven H guards in 030 accept only:
-- gear: h-equip-draw; small: h-small; leap: h-respect;
-- ren: h-ren-duel, h-ren-gear, h-ren-retreat, h-ren-back, h-ren-expel;
-- cooperate: h-link-mirror, h-link-done; circle: h-circle-boundary;
-- base: h-attract. On all other non-null actions each returns the same
-- state plus _hHandled=false, which the dispatcher finally removes. Bypass
-- this identity chain only when that key was absent. Preserve it for null
-- actions (SQL three-valued logic), existing markers (including JSON null),
-- legacy versions and unusual seat values (the handlers cast them to int).
-- Do not bypass G handlers: even non-G actions can change their state.
create or replace function ml_private.stage3_handle_task(s jsonb,t jsonb,at double precision) returns jsonb language plpgsql volatile
set search_path=pg_catalog,ml_private as $$ declare c jsonb:=s#>'{cardStack,stack,-1}';definition text:=c->>'definition';d jsonb;targets jsonb;exercise boolean;target integer;paid integer;power integer;amount integer;hits jsonb:='[]';after_tasks jsonb:='[]';begin if ml_private.p3dw_enabled(s) and t->>'action'='dadiwen-ap' then return ml_private.p3dw_task(s,t,at);end if;
 if (s->>'version' in ('web-v0.1.19','web-v0.1.20')) is not true
    or t->>'action' is null or t->>'action' like 'h-%' or s ? '_hHandled'
    or coalesce(t->>'actor','0') not in ('0','1','2','3')
    or coalesce(t->>'target','0') not in ('0','1','2','3') then
  s:=ml_private.p3h_gear_task(s,t,at);if s->>'_hHandled'<>'true' then s:=s-'_hHandled';s:=ml_private.p3h_small_task(s,t,at);end if;if s->>'_hHandled'<>'true' then s:=s-'_hHandled';s:=ml_private.p3h_leap_task(s,t,at);end if;if s->>'_hHandled'<>'true' then s:=s-'_hHandled';s:=ml_private.p3h_ren_task(s,t,at);end if;if s->>'_hHandled'<>'true' then s:=ml_private.p3h_cooperate_task(s,t);end if;if s->>'_hHandled'<>'true' then s:=ml_private.p3h_circle_task(s,t,at);end if;if s->>'_hHandled'<>'true' then s:=ml_private.p3h_task(s,t,at);end if;if s->>'_hHandled'='true' then return s-'_hHandled';end if;s:=s-'_hHandled';
 end if;
 s:=ml_private.p3g_dual_task(s,t,at);if s->>'_gDualHandled'='true' then return s-'_gDualHandled';end if;s:=s-'_gDualHandled'; s:=ml_private.p3g_card_task(s,t,at);if s->>'_gCardHandled'='true' then return s-'_gCardHandled';end if;s:=s-'_gCardHandled';s:=ml_private.p3g_observer_task(s,t,at);if s->>'_gObserverHandled'='true' then return s-'_gObserverHandled';end if;s:=s-'_gObserverHandled'; s:=ml_private.p3g_cube_task(s,t,at);if s->>'_gCubeHandled'='true' then return s-'_gCubeHandled';end if;s:=s-'_gCubeHandled';s:=ml_private.p3g_haki_task(s,t,at);if s->>'_gHakiHandled'='true' then return s-'_gHakiHandled';end if;s:=s-'_gHakiHandled'; s:=ml_private.p3g_food_task(s,t,at);if s->>'_gFoodHandled'='true' then return s-'_gFoodHandled';end if;s:=s-'_gFoodHandled';
 if ml_private.p3f_enabled(s) and t->>'action' like 'f-%' then return ml_private.p3f_task(s,t,at);end if;
 if ml_private.p3e_enabled(s) and t->>'action' like 'e-%' then return ml_private.p3e_task(s,t,at);end if;
 if ml_private.p3d_enabled(s) and t->>'action' in ('encourage','encourage-discard','nailong-shake') then return ml_private.p3d_task(s,t,at);end if;
 if t->>'action'='primitive-food' then return ml_private.p3c_food_task(s,(t->>'actor')::int,at);end if;
 if s->>'version' in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.20') then s:=ml_private.stage4_movement_task(s,t,at);if s->>'_movementHandled'='true' then return s-'_movementHandled';end if;s:=s-'_movementHandled';s:=ml_private.stage4_combat_task(s,t,at);if s->>'_combatHandled'='true' then return s-'_combatHandled';end if;s:=s-'_combatHandled';s:=ml_private.stage4_equipment_task(s,t,at);if s->>'_gearHandled'='true' then return s-'_gearHandled';end if;s:=s-'_gearHandled';s:=ml_private.stage4_counter_task(s,t,at);if s->>'_stage4Handled'='true' then return s-'_stage4Handled';end if;s:=s-'_stage4Handled';s:=ml_private.stage4_interrupt_task(s,t,at);if s->>'_interruptHandled'='true' then return s-'_interruptHandled';end if;s:=s-'_interruptHandled';s:=ml_private.stage4_map_task(s,t,at);if s->>'_boardHandled'='true' then return s-'_boardHandled';end if;s:=s-'_boardHandled';end if;
 if s->>'version' not in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.20') or t->>'action'<>'effect' then return ml_private.stage3_handle_task_before_stage4(s,t,at);end if;
 exercise:=definition in ('basic-003','basic-004','basic-005') and exists(select 1 from ml_private.arr(c->'targets') v where s#>>array['stage4','exerciseGuard',v#>>'{}']='true');
 if definition not in ('basic-007','basic-011','basic-012','basic-014','basic-018','basic-019','basic-022','basic-025','basic-029','basic-030','basic-035','basic-036','basic-040','basic-042','basic-043','basic-044','basic-048','basic-013','basic-020','basic-021','basic-023','basic-026','basic-031','basic-032','basic-033','basic-034') and not(definition='basic-009' and c#>>'{stage4,dodge}'='true') and not exercise then return ml_private.stage3_handle_task_before_stage4(s,t,at);end if;
 d:=ml_private.stage4_content()#>array['cards',definition];s:=ml_private.stage3_record_combo(s,(c->>'actor')::int,definition);targets:=ml_private.stage3_available_targets(s,c);s:=ml_private.p3c_mark_food(s,targets);
 for target in select (v#>>'{}')::int from ml_private.arr(targets) v loop
  if definition in ('basic-011','basic-012','basic-014') then null;
  elsif definition='basic-007' then hits:=hits||jsonb_build_array(jsonb_build_object('target',target,'amount',case when (s#>>array['players',target::text,'character']='character-037' or ml_private.p3f_enabled(s) and s#>>array['players',target::text,'character'] in ('character-051','character-052')) then 3 else 2 end,'source',c->'actor','category','attack'));
  elsif definition='basic-009' then hits:=hits||jsonb_build_array(jsonb_build_object('target',target,'amount',2,'source',c->'actor','category','attack'));
  elsif exercise then
   if s#>>array['stage4','exerciseGuard',target::text]='true' then s:=jsonb_set(s,array['stage4','exerciseGuard',target::text],'false');s:=ml_private.emit(s,'buff','S'||(target+1)||' 农夫三拳免本次搏击操AP扣减');
   else power:=(ml_private.rule_card(s,c->>'card')->>'power')::int;paid:=least((s#>>array['players',target::text,'ap'])::int,power);s:=jsonb_set(s,array['players',target::text,'ap'],to_jsonb((s#>>array['players',target::text,'ap'])::int-paid));
    if paid<power then hits:=hits||jsonb_build_array(jsonb_build_object('target',target,'amount',power-paid,'source',c->'actor','category','attack'));end if;end if;
  elsif definition='basic-018' then s:=jsonb_set(s,array['stage4','downPending',target::text],'true');s:=jsonb_set(s,array['stage3','coffeeRound',target::text],'true');s:=jsonb_set(s,array['stage3','coffeeUntilStart',target::text],to_jsonb((s#>>array['stage3','starts',target::text])::int+1));
  elsif definition='basic-019' then amount:=least(2,(s#>>array['players',target::text,'ap'])::int);s:=jsonb_set(s,array['players',target::text,'ap'],to_jsonb((s#>>array['players',target::text,'ap'])::int-amount));s:=ml_private.stage3_gain_ap(s,(c->>'actor')::int,amount);s:=ml_private.emit(s-'_gain','ap','借我张纸拿取'||amount||'AP');
  elsif definition='basic-022' then s:=jsonb_set(s,array['stage3','breadPending',target::text],'true');
  elsif definition='basic-025' then s:=ml_private.draw(s,target,coalesce((c#>>'{stage4,x}')::int,0));
  elsif definition in ('basic-029','basic-030','basic-035','basic-036') then s:=ml_private.stage4_change_faction(s,target,case when definition='basic-029' then 'monkey' when definition='basic-030' then 'dimon' else null end);s:=ml_private.emit(s,'faction','S'||(target+1)||' 当前归属：'||(s#>>array['players',target::text,'faction'])||case when s->>'mode'='team' then '／'||(s#>>array['players',target::text,'team'])||'队' else '' end);
  elsif definition='basic-048' then s:=ml_private.p3g_owned_die(s,'油泼',(c->>'actor')::int);amount:=(s->>'_roll')::int;s:=s-'_roll';
   if amount=6 then s:=ml_private.damage(s,jsonb_build_array(jsonb_build_object('target',target,'amount',1,'source',c->'actor','category','attack')));after_tasks:=after_tasks||(s->'_triggers');s:=s-'_triggers';
   else s:=ml_private.heal(s,target,case when ml_private.p3f_uncapped(s,target) then 2 else (s#>>array['players',target::text,'maxHp'])::int-(s#>>array['players',target::text,'hp'])::int end,true);end if;
  else s:=ml_private.heal(s,target,case when definition='basic-040' and s#>>array['players',target::text,'character']='character-040' then (s#>>array['players',target::text,'maxHp'])::int-(s#>>array['players',target::text,'hp'])::int else 1 end,true);
   if definition='basic-042' then s:=jsonb_set(s,array['stage4','buffSources',target||':tea'],c->'effect');s:=jsonb_set(s,array['stage4','tea',target::text],'true');end if;
   if definition='basic-043' then s:=jsonb_set(s,array['stage4','buffSources',target||':dodge'],c->'effect');s:=jsonb_set(s,array['stage4','dodge',target::text],'true');end if;
   if definition='basic-044' then s:=jsonb_set(s,array['stage4','buffSources',target||':exerciseFree'],c->'effect');s:=jsonb_set(s,array['stage4','exerciseFree',target::text],'true');s:=jsonb_set(s,array['stage4','exerciseGuard',target::text],'true');end if;
  end if;
 end loop;
 if definition in ('basic-007','basic-009') or exercise then s:=ml_private.damage(s,hits);after_tasks:=after_tasks||(s->'_triggers');s:=s-'_triggers';end if;
 if definition in ('basic-011','basic-012','basic-014') then for target in select (x#>>'{}')::int from ml_private.arr(s->'order') x where targets @> jsonb_build_array(x) loop after_tasks:=after_tasks||jsonb_build_array(ml_private.stage3_task('stage4-deliver',jsonb_build_object('actor',target,'serial',c->'serial')));end loop;end if;
 s:=ml_private.emit(s,'effect',(d->>'name')||'结算');return ml_private.stage3_prepend(s,after_tasks||jsonb_build_array(ml_private.stage3_task('cleanup',jsonb_build_object('serial',c->'serial'))));
end $$;

-- 031 fresh play only. The core appends via eventSerial; finish can change
-- only its freshly emitted result. Leave seen, random and eventSerial intact.
-- Keep the unmodified driver.base (including the complete event prefix) for
-- replay. Restore events on both normal/error returns and before p3g_capture:
-- it records eventStart from the full history and saves the original driver.
-- Never trim initial games, in-flight choices with dice, or resumed steps.
create or replace function ml_private.p3g_execute(driver jsonb,steps jsonb,random jsonb,at double precision) returns jsonb language plpgsql volatile set search_path=pg_catalog,ml_private as $$declare s jsonb:=driver->'base';v jsonb;detail text;
 history jsonb; captured jsonb;
begin
 if s->>'version'='web-v0.1.20' and driver->>'kind'='command' and driver#>>'{command,type}'='play'
    and steps='[]'::jsonb and random='[]'::jsonb and s#>'{stage3,g,dice}' is null
    and jsonb_typeof(s->'events')='array' then
  if jsonb_array_length(s->'events')>=64 then
   history:=s->'events';s:=jsonb_set(s,'{events}','[]');
  end if;
 end if;
 s:=s||jsonb_build_object('_gReplay',jsonb_build_object('index',0,'steps',steps,'now',at,'continued',false,'logicalAt',driver->'at'));s:=jsonb_set(s,'{random,_gTrace}',jsonb_build_object('index',0,'entries',random));
 begin
  if driver->>'kind'='initial' then v:=jsonb_build_object('state',ml_private.p3g_initial_core(s,(driver->>'at')::double precision),'ok',true);
  else v:=ml_private.p3g_dispatch_core(s,driver->'command',(driver->>'at')::double precision);end if;
  if v->>'ok'='true' then s:=v->'state';s:=((s-'_gReplay')#-'{random,_gTrace}')#-'{stage3,g,dice}';v:=jsonb_set(v,'{state}',s);end if;
  if history is not null then v:=jsonb_set(v,'{state,events}',history||(v#>'{state,events}'));end if;
  return v;
 exception when sqlstate 'P3G01' then
  get stacked diagnostics detail=pg_exception_detail;captured:=detail::jsonb;
  if history is not null then captured:=jsonb_set(captured,'{state,events}',history||(captured#>'{state,events}'));end if;
  return jsonb_build_object('state',ml_private.p3g_capture(captured,driver,steps,at),'ok',true);
 end;end $$;
