-- P4 B v22/revision33. READ ONLY. No test initialization or production writes.
select public.ml_health() as health;
select coalesce((public.ml_health()->>'ok')::boolean,false) and
 public.ml_health()->>'ruleVersion'='web-v0.1.22' and
 (public.ml_health()->>'engineRevision')::int=33 and
 public.ml_health()->>'p4BReady'='true' as p4_b_ready_must_be_true;
select key,
 jsonb_array_length(value#>'{runtimeData,characterIds}')=53 as ordinary_roles_53,
 (select count(*)=76 from jsonb_object_keys(value#>'{runtimeData,cards}')) as basic_definitions_76,
 jsonb_array_length(value#>'{runtimeData,allCards}')=191 as basic_entities_191,
 (select count(*)=4 from jsonb_object_keys(value#>'{p4,courses}')) as course_definitions_4,
 value#>>'{p4,physicalCoursePool}'='false' as courses_nonphysical
 from ml_private.catalog where key='ruleset:web-v0.1.22';
select rolname,
 has_schema_privilege(rolname,'ml_private','usage') as private_schema_must_be_false,
 has_schema_privilege(rolname,'ml_p4b','usage') as p4_schema_must_be_false,
 has_function_privilege(rolname,'ml_p4b.p4b_course(jsonb,jsonb,double precision)','execute') as p4_execute_must_be_false,
 has_function_privilege(rolname,'public.ml_room(jsonb)','execute') as room_rpc_must_be_true,
 has_function_privilege(rolname,'public.ml_watch(jsonb)','execute') as watch_rpc_must_be_true
 from pg_roles where rolname in ('anon','authenticated') order by rolname;
select count(*)=22 as saved_version_catalogs_22 from ml_private.catalog where key like 'ruleset:web-v0.1.%';
