-- Disposable PostgreSQL integration test for STEP10_TRIP_OWNERSHIP_RLS.sql.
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
as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $$;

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
-- Deliberately seed the legacy vulnerable policies. The migration must remove
-- every UPDATE policy before creating its canonical pair.
create policy trips_update on public.trips
for update to authenticated using (true);
create policy "Users can update own trips" on public.trips
for update to authenticated using (auth.uid() = user_id)
with check (auth.uid() = user_id);
create policy "Accepted write buddies can update shared trips" on public.trips
for update to authenticated using (true) with check (true);
create policy "Trips visible to owner" on public.trips
for select to authenticated using (auth.uid() = user_id);
create policy "Shared trips visible to buddies" on public.trips
for select to authenticated using (
  exists (
    select 1 from public.buddy_invitations bi
    where bi.trip_id = trips.id
      and bi.status = 'accepted'
      and lower(bi.recipient_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
);

grant select, update on public.trips to authenticated;
grant select on public.buddy_invitations to authenticated;

insert into public.trips(id, user_id, title) values
  ('trip-owner', '00000000-0000-4000-8000-000000000001', 'Owner trip');
insert into public.buddy_invitations(id, trip_id, recipient_email, access_type, status)
values ('invite-write', 'trip-owner', 'buddy@example.test', 'write', 'accepted');

\ir ../STEP10_TRIP_OWNERSHIP_RLS.sql

-- Ensure all prior UPDATE policies were replaced by exactly the intended pair.
do $$
declare n integer;
begin
  select count(*) into n from pg_policies
  where schemaname = 'public' and tablename = 'trips' and cmd = 'UPDATE';
  if n <> 2 then raise exception 'Expected exactly two canonical UPDATE policies, found %', n; end if;
  if has_function_privilege('anon', 'public.prevent_trip_owner_change()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.prevent_trip_owner_change()', 'EXECUTE')
     or has_function_privilege('service_role', 'public.prevent_trip_owner_change()', 'EXECUTE') then
    raise exception 'Trip owner guard function is directly executable by an API role';
  end if;
end $$;

-- Owner can update trip content but cannot reassign ownership.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","email":"owner@example.test"}', false);
update public.trips set title = 'Owner edit' where id = 'trip-owner';
do $$
begin
  begin
    update public.trips
    set user_id = '00000000-0000-4000-8000-000000000002'
    where id = 'trip-owner';
    raise exception 'Owner reassigned trip ownership';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Accepted write buddy can edit content but cannot take ownership.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000002","email":"buddy@example.test"}', false);
update public.trips set title = 'Buddy edit' where id = 'trip-owner';
do $$
begin
  begin
    update public.trips
    set user_id = '00000000-0000-4000-8000-000000000002'
    where id = 'trip-owner';
    raise exception 'Accepted write buddy reassigned trip ownership';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Verify the canonical owner identity is unchanged.
do $$
begin
  if (select user_id from public.trips where id = 'trip-owner')
     <> '00000000-0000-4000-8000-000000000001'::uuid then
    raise exception 'Trip owner identity changed';
  end if;
  if (select title from public.trips where id = 'trip-owner') <> 'Buddy edit' then
    raise exception 'Accepted write buddy lost legitimate content-edit access';
  end if;
end $$;

select 'PASS: owners and accepted write buddies can edit trip content, but ownership cannot be reassigned' as result;
