-- P4 D v24 / schema 2 / revision 35. Read only; run with catalog inspection privileges.
-- Every column ending in _must_be_true must be true. No production initialization.
with h as materialized (select public.ml_health() as v)
select v as health,
 coalesce(v @> '{"ok":true,"schemaVersion":2,"ruleVersion":"web-v0.1.24","engineRevision":35,
   "p4AReady":true,"p4BReady":true,"p4CReady":true,"p4DReady":true,
   "stage4Ready":true,"characterDefinitions":53,"cardDefinitions":76,
   "cardInstances":191,"courseDefinitions":8,"godDefinitions":0}'::jsonb,false) as p4_d_ready_must_be_true
from h;

select exists (
 select 1 from ml_private.catalog where key='ruleset:web-v0.1.24'
  and jsonb_array_length(value#>'{runtimeData,characterIds}')=53
  and (select count(*) from jsonb_object_keys(value#>'{runtimeData,cards}'))=76
  and jsonb_array_length(value#>'{runtimeData,allCards}')=191
  and value->'p4' @> '{"batch":"D","physicalCoursePool":false,"physicalBasicCards":191,
    "capabilities":{"courseAcquisition":true,"courseUse":true,
    "godAcquisition":false,"godAwakening":false,"godFall":false}}'::jsonb
  and (select array_agg(id order by id) from jsonb_object_keys(value#>'{p4,courses}') id)
       = array['course-001','course-002','course-003','course-004','course-005','course-006','course-007','course-008']
) as d_catalog_must_be_true,
exists (
 select 1 from ml_private.catalog where key='ruleset:web-v0.1.23'
  and value#>>'{p4,batch}'='C'
  and (select array_agg(id order by id) from jsonb_object_keys(value#>'{p4,courses}') id)
       = array['course-001','course-002','course-003','course-004','course-005','course-006']
) as saved_c_catalog_must_be_true,
(select count(*)=24 from ml_private.catalog where key like 'ruleset:web-v0.1.%') as version_count_must_be_true;

select count(*)=2 as both_roles_must_be_true,
 bool_and(not has_schema_privilege(rolname,'ml_private','usage')
          and not has_schema_privilege(rolname,'ml_p4d','usage')
          and not exists (select 1 from pg_proc p where p.pronamespace='ml_p4d'::regnamespace
                          and has_function_privilege(rolname,p.oid,'execute'))) as private_access_blocked_must_be_true,
 bool_and(has_function_privilege(rolname,'public.ml_room(jsonb)','execute')
          and has_function_privilege(rolname,'public.ml_watch(jsonb)','execute')
          and has_function_privilege(rolname,'public.ml_health()','execute')) as public_rpc_must_be_true
from pg_roles where rolname in ('anon','authenticated');
