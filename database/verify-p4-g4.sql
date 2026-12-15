-- Candidate health plus owner-only reproduction proof. Rollout status is reported separately.
with h as materialized (select public.ml_health() v)
select v as health,
 v @> '{"schemaVersion":2,"engineRevision":40,"ruleVersion":"web-v0.1.29","p4G1Ready":true,
        "p4G2Ready":true,"p4G3Ready":true,"godDefinitions":16,"godCatalogDefinitions":16,"characterDefinitions":53,
        "cardDefinitions":76,"cardInstances":191,"courseDefinitions":8}'::jsonb as g4_catalog_protocol_must_be_true,
 coalesce((v->>'p4G4Ready')::boolean,false)=ml_p4g4.g4_authority_complete() as g4_activation_gate_must_be_true,
 coalesce((v->>'p4G4Ready')::boolean,false) as rollout_enabled
from h;

with c as materialized (select value from ml_private.catalog where key='ruleset:web-v0.1.29'),
 prior as materialized (select value from ml_private.catalog where key='ruleset:web-v0.1.28')
select coalesce(jsonb_array_length(c.value#>'{runtimeData,characterIds}')=69 and
 c.value#>'{runtimeData,cards}'=prior.value#>'{runtimeData,cards}' and
 c.value#>'{runtimeData,allCards}'=prior.value#>'{runtimeData,allCards}' and
 c.value#>'{runtimeData,cardTags}'=prior.value#>'{runtimeData,cardTags}' and
 c.value#>'{p4,capabilities,godAwakening}'='true'::jsonb and
 c.value#>'{p4,enabledGodIds}'='["god-003","god-006","god-009","god-010","god-005","god-007","god-013","god-014","god-001","god-002","god-012","god-015","god-004","god-008","god-011","god-016"]'::jsonb and
 prior.value#>'{p4,enabledGodIds}'='["god-003","god-006","god-009","god-010","god-005","god-007","god-013","god-014","god-001","god-002","god-012","god-015"]'::jsonb,false)
 as g4_exact_roster_and_physical_ledger_must_be_true
from c cross join prior;

select count(*)=2 as both_roles_must_be_true,
 bool_and(not has_schema_privilege(rolname,'ml_p4g4','usage,create') and
  not has_schema_privilege(rolname,'ml_private','usage,create') and
  not exists(select 1 from pg_proc p where p.pronamespace in ('ml_private'::regnamespace,'ml_p4g4'::regnamespace)
   and has_function_privilege(rolname,p.oid,'execute'))) as private_graph_must_be_true,
 bool_and(has_function_privilege(rolname,'public.ml_room(jsonb)','execute') and
  has_function_privilege(rolname,'public.ml_watch(jsonb)','execute') and
  has_function_privilege(rolname,'public.ml_health()','execute')) as public_rpc_must_be_true
from pg_roles where rolname in ('anon','authenticated');
