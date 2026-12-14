\getenv stage_id STAGE_ID
create schema ml_stage_meta;
revoke all on schema ml_stage_meta from public;
create table ml_stage_meta.identity(
 id text primary key check (id ~ '^[a-f0-9]{32}$'),
 mode text not null check (mode in ('clean','patched','transition')));
insert into ml_stage_meta.identity values (:'stage_id','clean');
grant usage on schema ml_stage_meta to mlstage_runtime,mlstage_fixture;
grant select on ml_stage_meta.identity to mlstage_runtime,mlstage_fixture;
grant usage on schema public to mlstage_runtime;
grant execute on function public.ml_health(),public.ml_maintenance(integer),public.ml_room(jsonb),public.ml_watch(jsonb),public.ml_chat(jsonb) to mlstage_runtime;
grant usage on schema ml_private to mlstage_fixture;
grant select (id,game,revision),update (game,status,match_id,revision) on ml_private.rooms to mlstage_fixture;
-- Explicit, fixture-role-only policies in an empty synthetic test database.
-- Do not disable RLS or expose these statements on any production path.
create policy render_fixture_read on ml_private.rooms for select to mlstage_fixture using (true);
create policy render_fixture_seed on ml_private.rooms for update to mlstage_fixture using (true) with check (true);
