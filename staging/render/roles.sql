\getenv stage_runtime_password STAGE_RUNTIME_PASSWORD
\getenv stage_fixture_password STAGE_FIXTURE_PASSWORD
do $$
begin
 if not exists(select 1 from pg_catalog.pg_roles where rolname='anon') then create role anon nologin; end if;
 if not exists(select 1 from pg_catalog.pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
end$$;
create role mlstage_runtime login nosuperuser nocreatedb nocreaterole noinherit password :'stage_runtime_password';
create role mlstage_fixture login nosuperuser nocreatedb nocreaterole noinherit password :'stage_fixture_password';
