-- The profile is immutable. Fail closed on tampering even when no caller asks to enable gods.
create or replace function ml_p4g0.g0_require_off(enabled boolean) returns void
language plpgsql stable set search_path=pg_catalog,ml_private as $$
declare profile jsonb:=ml_p4g0.version_catalog('web-v0.1.25');c jsonb:=profile->'p4';
begin
 perform ml_p4g0.need(c->>'batch'='G0' and c->'enabledGodIds'='[]'::jsonb
  and (select count(*)=53 and count(distinct id)=53 and bool_and(id ~ '^character-[0-9]{3}$')
       from jsonb_array_elements_text(profile#>'{runtimeData,characterIds}') roster(id))
  and (select count(*)=16 and bool_and(value ? 'enabled' and value->'enabled'='false'::jsonb) from jsonb_each(c->'gods')),
  'G0神牌目录无效');
 perform ml_p4g0.need(enabled is false,'G0 暂无已启用神角色');
end$$;

-- No call path from normal draft/creation installs a godState in G0.
-- Governance (which handler may consume which event) belongs to G1–G4.
create or replace function ml_p4g0.g0_initial() returns jsonb language sql immutable as $$
 select '{"dying":false,"awakenings":0,"confirmedDeaths":0,"eliminated":false,"firstZero":false,
  "events":[],"settled":[],"snapshots":[]}'::jsonb
$$;

create or replace function ml_p4g0.g0_record_loss(s jsonb,a integer) returns jsonb
language plpgsql immutable set search_path=pg_catalog as $$
declare p jsonb:=s->'players'->a;g jsonb:=p->'godState';e jsonb:=g->'events';
begin
 perform ml_p4g0.need(s->>'version'='web-v0.1.25' and a between 0 and 3 and g->'dying'='false'::jsonb
  and g->'eliminated'='false'::jsonb and p->'eliminated'='null'::jsonb,'失血对象无效');
 e:=e||jsonb_build_object('id',jsonb_array_length(e)+1,'kind','loss');
 if (p->>'hp')::numeric=0 then
  if g->'firstZero'='false'::jsonb then
   e:=e||jsonb_build_object('id',jsonb_array_length(e)+1,'kind','first-zero');
  end if;
  g:=g||jsonb_build_object('firstZero',true,'dying',true);
 end if;
 return jsonb_set(s,array['players',a::text,'godState'],g||jsonb_build_object('events',e));
end$$;

-- An authorized result only, never a general-purpose awakening skill or a client intent.
-- No selection, pricing, automatic effect or priority relative to rescue is assigned here.
create or replace function ml_p4g0.g0_awaken(s jsonb,a integer,new_hp numeric) returns jsonb
language plpgsql immutable set search_path=pg_catalog as $$
declare p jsonb:=s->'players'->a;g jsonb:=p->'godState';
begin
 perform ml_p4g0.need(s->>'version'='web-v0.1.25' and a between 0 and 3 and g->'dying'='true'::jsonb
  and g->'eliminated'='false'::jsonb and p->'eliminated'='null'::jsonb and (p->>'hp')::numeric=0
  and s#>'{p4,c,rescue}'='null'::jsonb and coalesce(s#>>array['stage3','deathTurns',a::text],'')<>'-1'
  and new_hp>0 and new_hp<=(p->>'maxHp')::numeric and new_hp*2=trunc(new_hp*2),'觉醒状态或生命值无效');
 g:=g||jsonb_build_object('dying',false,'awakenings',(g->>'awakenings')::int+1);
 s:=jsonb_set(s,array['p4','c','pendingKills',a::text],'null');
 return jsonb_set(s,array['players',a::text],p||jsonb_build_object('hp',new_hp,'godState',g));
end$$;

-- Called only at the old complete-damage boundary. Record references, not an owned zone.
create or replace function ml_p4g0.g0_before_death(s jsonb,a integer) returns jsonb
language plpgsql immutable set search_path=pg_catalog as $$
declare p jsonb:=s->'players'->a;g jsonb:=p->'godState';id integer;shot jsonb;permanent boolean;
begin
 perform ml_p4g0.need(s->>'version'='web-v0.1.25' and a between 0 and 3 and g is not null
  and s#>'{p4,c,rescue}'='null'::jsonb,'医学救援尚未完成或角色无效');
 if (p->>'hp')::numeric>0 then
  -- A rescued/awakened player (including one temporarily off board) is alive.
  return jsonb_set(s,array['players',a::text,'godState','dying'],'false');
 end if;
 if p->'eliminated'<>'null'::jsonb then return s;end if;
 permanent:=(p->>'maxHp')::numeric<=0 or coalesce(s#>>array['stage3','deathTurns',a::text],'')='-1';
 perform ml_p4g0.need(g->'eliminated'='false'::jsonb and (permanent or g->'dying'='true'::jsonb),'神角色死亡尚未确认');
 id:=jsonb_array_length(g->'events')+1;
 shot:=jsonb_build_object('id',id,'ap',p->'ap','shield',p->'shield','hand',p->'hand',
  'equipment',s#>array['stage3','equipment',a::text]);
 g:=g||jsonb_build_object('dying',false,'confirmedDeaths',(g->>'confirmedDeaths')::int+1,
  'eliminated',permanent,'events',(g->'events')||jsonb_build_object('id',id,'kind','death'),
  'snapshots',(g->'snapshots')||shot);
 return jsonb_set(s,array['players',a::text,'godState'],g);
end$$;

create or replace function ml_p4g0.g0_settle(s jsonb,a integer,event_id integer) returns jsonb
language plpgsql immutable set search_path=pg_catalog as $$
declare g jsonb:=s#>array['players',a::text,'godState'];
begin
 perform ml_p4g0.need(s->>'version'='web-v0.1.25' and a between 0 and 3 and event_id>0
  and g->'events'->(event_id-1)->'id'=to_jsonb(event_id)
  and not (g->'settled' @> jsonb_build_array(event_id)),'陨落事件不存在或已经结算');
 return jsonb_set(s,array['players',a::text,'godState','settled'],(g->'settled')||jsonb_build_array(event_id));
end$$;

-- The database, not a packet carrying a candidate list, determines the current legal land.
create or replace function ml_p4g0.g0_spawn_cells(s jsonb,a integer) returns jsonb
language sql stable set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(c->'id' order by n),'[]'::jsonb)
 from jsonb_array_elements(ml_p4g0.game_data(s,'cells')) with ordinality t(c,n)
 where s->>'version'='web-v0.1.25' and a between 0 and 3 and s->'players'->a ? 'godState'
  and s->'players'->a->>'cell'='' and s->'players'->a->>'godBirth' is null
  and (s->'players'->a->>'hp')::numeric>0 and c->>'terrain'='land'
  and not ml_p4g0.stage4_board_water(s,c->>'id',a)
  and ml_p4g0.stage4_board_entry(s,a,c->>'id')
  and not exists(select 1 from ml_p4g0.arr(s->'players') p where p->'cell'=c->'id'
    and ml_p4g0.stage4_on_board(s,(p->>'seat')::int))
$$;

create or replace function ml_p4g0.g0_spawn_begin(s jsonb,at bigint) returns jsonb
language plpgsql stable set search_path=pg_catalog as $$
declare a integer;
begin
 perform ml_p4g0.need(s->>'version'='web-v0.1.25' and not s ? 'godSpawn' and at>=(s->>'time')::bigint
   and (select count(distinct p->>'character')=4 from ml_p4g0.arr(s->'players') p)
   and (select jsonb_agg(v order by v) from ml_p4g0.arr(s->'order') v)='[0,1,2,3]'::jsonb,
   '神牌选角或出生顺序无效');
 select v::int into a from jsonb_array_elements_text(s->'order') with ordinality q(v,n)
 where s->'players'->(v::int) ? 'godState' and s->'players'->(v::int)->>'cell'='' order by n limit 1;
 perform ml_p4g0.need(a is not null,'没有待选出生角色');
 perform ml_p4g0.need(jsonb_array_length(ml_p4g0.g0_spawn_cells(s,a))>0,'没有合法空陆地');
 return s||jsonb_build_object('godSpawn',jsonb_build_object('actor',a,'deadline',at+30000));
end$$;

create or replace function ml_p4g0.g0_spawn_pick(s jsonb,a integer,cell text,at bigint) returns jsonb
language plpgsql volatile set search_path=pg_catalog as $$
declare cells jsonb;deadline bigint:=(s#>>'{godSpawn,deadline}')::bigint;
begin
 perform ml_p4g0.need(a=(s#>>'{godSpawn,actor}')::int and at>=deadline-30000
  and a=(select v::int from jsonb_array_elements_text(s->'order') with ordinality q(v,n)
   where s->'players'->(v::int) ? 'godState' and s->'players'->(v::int)->>'cell'='' order by n limit 1),'出生窗口已失效或非当前选择者');
 cells:=ml_p4g0.g0_spawn_cells(s,a);
 perform ml_p4g0.need(jsonb_array_length(cells)>0,'没有合法空陆地');
 if at>=deadline then
  perform ml_p4g0.need(cell is null,'出生选择超时');
  -- Use the existing server RNG: secure rooms draw from DB entropy; an
  -- isolated seeded fixture can replay the same choice without a shortcut.
  s:=ml_p4g0.int(s,jsonb_array_length(cells));
  cell:=cells->>((s->>'_int')::int);
  s:=s-'_int';
 else
  perform ml_p4g0.need(cells ? cell,'请选择合法空陆地');
 end if;
 s:=jsonb_set(s,array['players',a::text],(s->'players'->a)||jsonb_build_object('cell',cell,'godBirth',cell));
 s:=s-'godSpawn';
 if exists(select 1 from ml_p4g0.arr(s->'players') p where p ? 'godState' and p->>'cell'='') then
  return ml_p4g0.g0_spawn_begin(s,least(deadline,at));
 end if;
 return s;
end$$;
