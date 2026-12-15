-- Private candidate verification. Run only with an authorized isolated owner role.
-- True *_must_be_true flags establish consistency; rollout_enabled remains a separate gate.
with h as materialized (select public.ml_health() v)
select v as health,
 v @> '{"schemaVersion":2,"engineRevision":39,"ruleVersion":"web-v0.1.28","p4G1Ready":true,
        "p4G2Ready":true,"godDefinitions":12,"godCatalogDefinitions":16,"characterDefinitions":53,
        "cardDefinitions":76,"cardInstances":191,"courseDefinitions":8}'::jsonb as g3_catalog_protocol_must_be_true,
 coalesce((v->>'p4G3Ready')::boolean,false)=ml_p4g3.g3_authority_complete() as g3_activation_gate_must_be_true,
 coalesce((v->>'p4G3Ready')::boolean,false) as rollout_enabled
from h;

with c as materialized (
 select value from ml_private.catalog where key='ruleset:web-v0.1.28'
), prior as materialized (
 select value from ml_private.catalog where key='ruleset:web-v0.1.27'
)
select coalesce(jsonb_array_length(c.value#>'{runtimeData,characterIds}')=65 and
 c.value#>'{runtimeData,cards}'=prior.value#>'{runtimeData,cards}' and
 c.value#>'{runtimeData,allCards}'=prior.value#>'{runtimeData,allCards}' and
 c.value#>'{runtimeData,cardTags}'=prior.value#>'{runtimeData,cardTags}' and
 c.value#>'{p4,enabledGodIds}'='["god-003","god-006","god-009","god-010","god-005","god-007","god-013","god-014","god-001","god-002","god-012","god-015"]'::jsonb and
 prior.value#>'{p4,enabledGodIds}'='["god-003","god-006","god-009","god-010","god-005","god-007","god-013","god-014"]'::jsonb,false) as g3_exact_roster_and_physical_ledger_must_be_true
from c cross join prior;

select count(*)=2 as both_roles_must_be_true,
 bool_and(not has_schema_privilege(rolname,'ml_p4g3','usage,create') and
  not has_schema_privilege(rolname,'ml_private','usage,create') and
  not exists(select 1 from pg_proc p where p.pronamespace in ('ml_private'::regnamespace,'ml_p4g3'::regnamespace)
   and has_function_privilege(rolname,p.oid,'execute'))) as private_graph_must_be_true,
 bool_and(has_function_privilege(rolname,'public.ml_room(jsonb)','execute') and
  has_function_privilege(rolname,'public.ml_watch(jsonb)','execute') and
  has_function_privilege(rolname,'public.ml_health()','execute')) as public_rpc_must_be_true
from pg_roles where rolname in ('anon','authenticated');
