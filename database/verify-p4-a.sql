-- P4 A v21/revision32. READ ONLY. No test initialization or production writes.
select public.ml_health() as health;
select coalesce((public.ml_health()->>'ok')::boolean,false) and
 public.ml_health()->>'ruleVersion'='web-v0.1.21' and
 (public.ml_health()->>'engineRevision')::int=32 and
 public.ml_health()->>'p4AReady'='true' as p4_a_ready_must_be_true;
select key,
 jsonb_array_length(value#>'{runtimeData,characterIds}')=53 as ordinary_roles_53,
 (select count(*)=76 from jsonb_object_keys(value#>'{runtimeData,cards}')) as basic_definitions_76,
 jsonb_array_length(value#>'{runtimeData,allCards}')=191 as basic_entities_191,
 (select count(*)=2 from jsonb_object_keys(value#>'{p4,courses}')) as course_definitions_2,
 value#>>'{p4,physicalCoursePool}'='false' as courses_nonphysical
 from ml_private.catalog where key='ruleset:web-v0.1.21';
select rolname,
 has_schema_privilege(rolname,'ml_private','usage') as private_schema_must_be_false,
 has_schema_privilege(rolname,'ml_p4a','usage') as p4_schema_must_be_false,
 has_function_privilege(rolname,'ml_p4a.p4a_execute(jsonb,jsonb,double precision)','execute') as p4_execute_must_be_false,
 has_function_privilege(rolname,'public.ml_room(jsonb)','execute') as room_rpc_must_be_true,
 has_function_privilege(rolname,'public.ml_watch(jsonb)','execute') as watch_rpc_must_be_true
 from pg_roles where rolname in ('anon','authenticated') order by rolname;
select count(*)=21 as saved_version_catalogs_21 from ml_private.catalog where key like 'ruleset:web-v0.1.%';
