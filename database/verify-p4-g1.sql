-- P4 G1 v26 / revision 37. Read only, with catalog inspection privileges.
-- Every column ending in _must_be_true must be true.
with h as materialized (select public.ml_health() as v)
select v as health,
 coalesce(v @> '{"ok":true,"schemaVersion":2,"ruleVersion":"web-v0.1.26","engineRevision":37,
   "p4AReady":true,"p4BReady":true,"p4CReady":true,"p4DReady":true,"p4G0Ready":true,"p4G1Ready":true,
   "stage4Ready":true,"characterDefinitions":53,"cardDefinitions":76,
   "cardInstances":191,"courseDefinitions":8,"godDefinitions":4,"godCatalogDefinitions":16}'::jsonb,false)
 as p4_g1_ready_must_be_true from h;

select exists (
 select 1 from ml_private.catalog where key='ruleset:web-v0.1.26'
  and jsonb_array_length(value#>'{runtimeData,characterIds}')=57
  and (select count(*) from jsonb_object_keys(value#>'{runtimeData,cards}'))=76
  and jsonb_array_length(value#>'{runtimeData,allCards}')=191
  and value->'p4' @> '{"batch":"G1","physicalCoursePool":false,"physicalBasicCards":191,
    "capabilities":{"courseAcquisition":true,"courseUse":true,
    "godAcquisition":true,"godAwakening":false,"godFall":true}}'::jsonb
  and value#>'{p4,enabledGodIds}'='["god-003","god-006","god-009","god-010"]' ::jsonb
  and (select count(*)=16 and bool_and(ref @> '{"faction":"中立"}' and ref->'enabled'=to_jsonb(id in ('god-003','god-006','god-009','god-010'))
       and ref->>'id'=id and ref->'hp'=ref->'maxHp')
       and array_agg((ref->>'hp')::int order by id)=array[3,4,4,3,3,4,3,3,4,4,2,3,3,3,3,2]
       from jsonb_each(value#>'{p4,gods}') refs(id,ref))
  and (select array_agg(id order by id) from jsonb_object_keys(value#>'{p4,courses}') id)
       = array['course-001','course-002','course-003','course-004','course-005','course-006','course-007','course-008']
) as g1_catalog_must_be_true,
exists (
 select 1 from ml_private.catalog where key='ruleset:web-v0.1.25'
  and value#>>'{p4,batch}'='G0' and value#>'{p4,enabledGodIds}'='[]'::jsonb
) as saved_g0_catalog_must_be_true,
(select count(*)=26 from ml_private.catalog where key like 'ruleset:web-v0.1.%') as version_count_must_be_true;

select count(*)=2 as both_roles_must_be_true,
 bool_and(not has_schema_privilege(rolname,'ml_private','usage')
          and not has_table_privilege(rolname,'ml_private.p4g1_rooms','select,insert,update,delete')
          and not has_schema_privilege(rolname,'ml_p4g1','usage')
          and not exists (select 1 from pg_proc p where p.pronamespace='ml_p4g1'::regnamespace
                          and has_function_privilege(rolname,p.oid,'execute'))) as private_access_blocked_must_be_true,
 bool_and(has_function_privilege(rolname,'public.ml_room(jsonb)','execute')
          and has_function_privilege(rolname,'public.ml_watch(jsonb)','execute')
          and has_function_privilege(rolname,'public.ml_health()','execute')) as public_rpc_must_be_true
from pg_roles where rolname in ('anon','authenticated');
