-- G2 revision 038 read-only verification. Every *_must_be_true column must pass.
-- rollout_enabled is intentionally false for the isolated candidate; never
-- deploy a candidate simply because its build/engine fingerprint validates.
with h as materialized (select public.ml_health() v)
select v as health,
 v @> '{"engineRevision":38,"ruleVersion":"web-v0.1.27","p4G1Ready":true,
        "godDefinitions":8,"godCatalogDefinitions":16,"characterDefinitions":53,
        "cardDefinitions":76,"cardInstances":191,"courseDefinitions":8}'::jsonb as g2_catalog_protocol_must_be_true,
 coalesce((v->>'p4G2Ready')::boolean,false)=ml_p4g2.g2_authority_complete() as g2_activation_gate_must_be_true,
 coalesce((v->>'p4G2Ready')::boolean,false) as rollout_enabled
from h;

with c as materialized (
 select value from ml_private.catalog where key='ruleset:web-v0.1.27'
), prior as materialized (
 select value from ml_private.catalog where key='ruleset:web-v0.1.26'
)
select coalesce(jsonb_array_length(c.value#>'{runtimeData,characterIds}')=61 and
 c.value#>'{runtimeData,cards}'=prior.value#>'{runtimeData,cards}' and
 c.value#>'{runtimeData,allCards}'=prior.value#>'{runtimeData,allCards}' and
 c.value#>'{runtimeData,cardTags}'=prior.value#>'{runtimeData,cardTags}' and
 c.value#>'{p4,enabledGodIds}'='["god-003","god-006","god-009","god-010","god-005","god-007","god-013","god-014"]'::jsonb and
 prior.value#>'{p4,enabledGodIds}'='["god-003","god-006","god-009","god-010"]'::jsonb,false) as g2_exact_roster_and_physical_ledger_must_be_true
from c cross join prior;

select count(*)=2 as both_roles_must_be_true,
 bool_and(not has_schema_privilege(rolname,'ml_p4g2','usage,create') and
  not has_schema_privilege(rolname,'ml_private','usage,create') and
  not exists(select 1 from pg_proc p where p.pronamespace in ('ml_private'::regnamespace,'ml_p4g2'::regnamespace)
   and has_function_privilege(rolname,p.oid,'execute'))) as private_graph_must_be_true,
 bool_and(has_function_privilege(rolname,'public.ml_room(jsonb)','execute') and
  has_function_privilege(rolname,'public.ml_watch(jsonb)','execute') and
  has_function_privilege(rolname,'public.ml_health()','execute')) as public_rpc_must_be_true
from pg_roles where rolname in ('anon','authenticated');
