-- Disposable PostgreSQL integration test for STEP11_TRIP_REVISION_CONCURRENCY.sql.
\set ON_ERROR_STOP on

create role anon;
create role authenticated;
create role service_role bypassrls;

create schema auth;
create or replace function auth.uid()
returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create or replace function auth.jwt()
returns jsonb language sql stable
as $jwt$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $jwt$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid(), auth.jwt() to authenticated;

create table public.trips (
  id text primary key,
  user_id uuid not null,
  title text not null
);
create table public.buddy_invitations (
  id text primary key,
  trip_id text not null,
  recipient_email text not null,
  access_type text not null,
  status text not null
);

alter table public.trips enable row level security;
create policy "Trip owners can update their trips"
on public.trips for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);
create policy "Trip owners can read their trips"
on public.trips for select to authenticated
using ((select auth.uid()) = user_id);
create policy "Accepted write buddies can read shared trips"
on public.trips for select to authenticated
using (
  exists (
    select 1 from public.buddy_invitations bi
    where bi.trip_id = trips.id
      and bi.status = 'accepted'
      and bi.access_type = 'write'
      and lower(bi.recipient_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
);
create policy "Accepted write buddies can update shared trip content"
on public.trips for update to authenticated
using (
  exists (
    select 1 from public.buddy_invitations bi
    where bi.trip_id = trips.id
      and bi.status = 'accepted'
      and bi.access_type = 'write'
      and lower(bi.recipient_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
)
with check (
  exists (
    select 1 from public.buddy_invitations bi
    where bi.trip_id = trips.id
      and bi.status = 'accepted'
      and bi.access_type = 'write'
      and lower(bi.recipient_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
);

grant select, update on public.trips to authenticated;
grant select on public.buddy_invitations to authenticated;

insert into public.trips(id, user_id, title) values
  ('shared-trip', '00000000-0000-4000-8000-000000000001', 'Initial');
insert into public.buddy_invitations(id, trip_id, recipient_email, access_type, status)
values ('write-invite', 'shared-trip', 'buddy@example.test', 'write', 'accepted');

\ir ../STEP11_TRIP_REVISION_CONCURRENCY.sql

-- Owner's first write succeeds and advances revision from 1 to 2.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","email":"owner@example.test"}', false);
do $block$
declare affected integer;
begin
  update public.trips set title = 'Owner saved', revision = 2 where id = 'shared-trip' and revision = 1;
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'Expected owner update at revision 1 to succeed'; end if;

  -- Simulate a second browser tab that still holds revision 1.
  update public.trips set title = 'Stale owner overwrite' where id = 'shared-trip' and revision = 1;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'Stale owner write was not rejected'; end if;

  -- A legacy client that omits the revision is rejected by the trigger.
  begin
    update public.trips set title = 'Legacy client overwrite' where id = 'shared-trip' and revision = 2;
    raise exception 'Legacy update without a revision was accepted';
  exception when sqlstate '40001' then null;
  end;
end $block$;
reset role;

-- Accepted write buddy can update the latest revision, but a stale buddy write
-- is rejected in exactly the same way.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000002","email":"buddy@example.test"}', false);
do $block$
declare affected integer;
begin
  update public.trips set title = 'Buddy saved', revision = 3 where id = 'shared-trip' and revision = 2;
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'Expected accepted write buddy update at revision 2 to succeed'; end if;

  update public.trips set title = 'Stale buddy overwrite' where id = 'shared-trip' and revision = 2;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'Stale buddy write was not rejected'; end if;

  update public.trips set title = 'Buddy saved again', revision = 4
  where id = 'shared-trip' and revision = 3;
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'Expected current buddy update at revision 3 to succeed'; end if;

  -- A client cannot invent a future revision to bypass the compare-and-swap.
  begin
    update public.trips set title = 'Spoofed revision', revision = 999
    where id = 'shared-trip' and revision = 4;
    raise exception 'Spoofed revision was accepted';
  exception when sqlstate '40001' then null;
  end;
end $block$;
reset role;

do $block$
declare current_revision bigint;
declare current_title text;
begin
  select revision, title into current_revision, current_title
  from public.trips where id = 'shared-trip';
  if current_revision <> 4 then
    raise exception 'Expected database-managed revision 4, found %', current_revision;
  end if;
  if current_title <> 'Buddy saved again' then
    raise exception 'Stale write overwrote latest content: %', current_title;
  end if;
  if has_function_privilege('anon', 'public.bump_trip_revision()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.bump_trip_revision()', 'EXECUTE')
     or has_function_privilege('service_role', 'public.bump_trip_revision()', 'EXECUTE') then
    raise exception 'Revision trigger function is directly executable by an API role';
  end if;
end $block$;

select 'PASS: stale owner and buddy writes are rejected; every accepted update increments the database-owned revision' as result;
