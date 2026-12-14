#!/usr/bin/env bash
set -Eeuo pipefail
cd "$(dirname "$0")/../.."
unset PGSERVICE PGSERVICEFILE PGOPTIONS PGHOSTADDR
action=${1:?Usage: db.sh init or patch}
[[ "$action" == init || "$action" == patch ]]
[[ "${PGDATABASE:-}" =~ ^mlstage_p310(_[a-z0-9]+)?$ && "${STAGE_ID:-}" =~ ^[0-9a-f]{32}$ ]]
if [[ "${STAGE_LOCAL_SMOKE:-}" == 1 ]]; then
 [[ "${PGHOST:-}" == 127.0.0.1 ]]
else
 [[ "${PGHOST:-}" =~ ^dpg-[a-z0-9-]+(\.[a-z0-9-]+)*\.render\.com$ ]]
 export PGSSLMODE=verify-full PGSSLROOTCERT=system
fi
pg=("${PSQL:-psql}" -X -v ON_ERROR_STOP=1)
check=$("${pg[@]}" -Atq -c 'select current_database()')
[[ "$check" == "$PGDATABASE" ]]
if [[ "$action" == init ]]; then
 [[ "${STAGE_RUNTIME_PASSWORD:-}" =~ ^[a-f0-9]{48}$ && "${STAGE_FIXTURE_PASSWORD:-}" =~ ^[a-f0-9]{48}$ && "$STAGE_RUNTIME_PASSWORD" != "$STAGE_FIXTURE_PASSWORD" ]]
 check=$("${pg[@]}" -Atq -c "select count(*) from pg_namespace where nspname not in ('pg_catalog','information_schema','public') and nspname not like 'pg_%'")
 [[ "$check" == 0 ]]
 check=$("${pg[@]}" -Atq -c "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p','v','m','f')")
 [[ "$check" == 0 ]]
 files=(database/migrations/{000..031}_*.sql)
 [[ ${#files[@]} == 32 ]]
 cmd=()
 for file in "${files[@]}"; do [[ -f "$file" ]];cmd+=(-f "$file");done
 "${pg[@]}" --single-transaction -f staging/render/roles.sql "${cmd[@]}" -f staging/render/grants.sql
else
 check=$("${pg[@]}" -Atq -c 'select id || chr(58) || mode from ml_stage_meta.identity')
 [[ "$check" == "$STAGE_ID:clean" ]]
 # Offline change: marker blocks a gateway starting between migration and verification.
 "${pg[@]}" -c "update ml_stage_meta.identity set mode='transition' where mode='clean'"
 "${pg[@]}" -f database/performance/v31/apply.sql -f database/performance/v31/verify.sql -f staging/render/verify-p310.sql
 "${pg[@]}" -c "update ml_stage_meta.identity set mode='patched' where mode='transition'"
fi
"${pg[@]}" -f staging/render/verify-p310.sql
