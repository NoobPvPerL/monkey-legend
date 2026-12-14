-- The legacy (v30) overlay and WorkBuddy's temporary cache are deliberately
-- left intact. lat31_cache is rebuilt from the authoritative catalog only.
create or replace function ml_private.lat31_load(v text, profile jsonb) returns void
language plpgsql set search_path=pg_catalog,ml_private as $$
begin
 if v not in ('web-v0.1.19','web-v0.1.20') or v is null then return; end if;
 delete from ml_private.lat31_cache c where c.version=v;
 if profile is null then return; end if;
 insert into ml_private.lat31_cache values (v,'profile','',profile);
 if jsonb_typeof(profile)<>'object' then return; end if;
 insert into ml_private.lat31_cache select v,'part',e.key,e.value from jsonb_each(profile) e
  where e.key in ('locationPolicy','mapDefinition','characterTraits','environment','manifest','p3');
 if jsonb_typeof(profile#>'{mapDefinition,map}')='object' then
  insert into ml_private.lat31_cache select v,'map',e.key,e.value from jsonb_each(profile#>'{mapDefinition,map}') e;
 end if;
 -- Only statuses accepted by revision 31 for v19/v20 can produce runtime entries.
 if profile#>>'{manifest,status}' in ('playable','development') and jsonb_typeof(profile->'runtimeData')='object' then
  insert into ml_private.lat31_cache select v,'runtime',e.key,e.value from jsonb_each(profile->'runtimeData') e;
  if jsonb_typeof(profile#>'{runtimeData,cards}')='object' then
   insert into ml_private.lat31_cache select v,'card',e.key,e.value from jsonb_each(profile#>'{runtimeData,cards}') e;
  end if;
 end if;
end $$;

create or replace function ml_private.lat31_changed() returns trigger language plpgsql
set search_path=pg_catalog,ml_private as $$
begin
 if tg_op='TRUNCATE' then delete from ml_private.lat31_cache; return null; end if;
 if tg_op in ('DELETE','UPDATE') and old.key in ('ruleset:web-v0.1.19','ruleset:web-v0.1.20') then
  if tg_op='DELETE' or old.key is distinct from new.key then
   perform ml_private.lat31_load(substr(old.key,9),null);
  end if;
 end if;
 if tg_op in ('INSERT','UPDATE') and new.key in ('ruleset:web-v0.1.19','ruleset:web-v0.1.20') then
  perform ml_private.lat31_load(substr(new.key,9),new.value);
 end if;
 return null;
end $$;

create or replace function ml_private.version_catalog(v text) returns jsonb language plpgsql stable
set search_path=pg_catalog,ml_private as $$
declare result jsonb; begin
 select data into result from ml_private.lat31_cache where version=v and bucket='profile' and item='';
 if found then return result; end if;
 select value into result from ml_private.catalog where key='ruleset:'||v;
 perform ml_private.need(result is not null,'未知规则版本'); return result;
end $$;

create or replace function ml_private.runtime_data(v text,k text) returns jsonb language plpgsql stable
set search_path=pg_catalog,ml_private as $$
declare profile jsonb; result jsonb; begin
 select data into result from ml_private.lat31_cache where version=v and bucket='runtime' and item=k;
 if found then return result; end if;
 profile:=ml_private.version_catalog(v);
 perform ml_private.need((profile#>>'{manifest,status}'='playable' or (v in ('web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19','web-v0.1.20') and profile#>>'{manifest,status}'='development')),'经典图仅完成数据基础，后续规则未启用');
 result:=profile->'runtimeData'->k; perform ml_private.need(result is not null,'未知版本数据键'); return result;
end $$;

create or replace function ml_private.lat31_part(v text,section_name text) returns jsonb language plpgsql stable
set search_path=pg_catalog,ml_private as $$
declare result jsonb; begin
 select data into result from ml_private.lat31_cache where version=v and bucket='part' and item=section_name;
 if found then return result; end if;
 return ml_private.version_catalog(v)->section_name;
end $$;

create or replace function ml_private.lat31_map_cell(v text,cell_id text) returns jsonb language plpgsql stable
set search_path=pg_catalog,ml_private as $$
declare result jsonb; begin
 select data into result from ml_private.lat31_cache where version=v and bucket='map' and item=cell_id;
 if found then return result; end if;
 return ml_private.version_catalog(v)#>array['mapDefinition','map',cell_id];
end $$;

create or replace function ml_private.lat31_card(v text,card_id text) returns jsonb language plpgsql stable
set search_path=pg_catalog,ml_private as $$
declare result jsonb; begin
 select data into result from ml_private.lat31_cache where version=v and bucket='card' and item=card_id;
 if found then return result; end if;
 return ml_private.runtime_data(v,'cards')->card_id;
end $$;

create or replace function ml_private.rule_card(s jsonb,card text) returns jsonb language sql stable
set search_path=pg_catalog,ml_private as $$ select ml_private.lat31_card(s->>'version',split_part(card,'#',1)) $$;

-- Sharing requires team mode. Keep the original concatenation, including
-- for legacy states with missing equipment, and preserve owner-first order.
create or replace function ml_private.p3h_gear_cards(s jsonb,a integer) returns jsonb language sql stable
set search_path=pg_catalog,ml_private as $$
 select coalesce(s#>array['stage3','equipment',a::text],'[]')||case
  when s->>'mode' is distinct from 'team' then '[]'::jsonb
  when ml_private.p3h_gear_shared(s,a) then (
   select coalesce(jsonb_agg(card order by ord,n),'[]')
   from jsonb_array_elements(s->'players') with ordinality p(q,ord)
   cross join lateral jsonb_array_elements(s#>array['stage3','equipment',q->>'seat']) with ordinality g(card,n)
   where (q->>'seat')::int<>a and (q->>'hp')::int>0 and q->'team'=s#>array['players',a::text,'team']
  ) else '[]'::jsonb end
$$;
