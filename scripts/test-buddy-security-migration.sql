-- Disposable PostgreSQL integration test for STEP7_BUDDY_SECURITY.sql.
-- This script runs only in the ephemeral PostgreSQL service in GitHub Actions.
\set ON_ERROR_STOP on

create role anon;
create role authenticated;
create role service_role bypassrls;

create schema auth;
create table auth.users (
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb default '{}'::jsonb
);
create table public.user_profiles (
  id uuid primary key,
  email text,
  created_by_trigger boolean not null default false
);
create table public.trips (
  id text primary key,
  user_id uuid not null
);
create table public.buddy_invitations (
  id text primary key,
  trip_id text not null,
  sender_email text not null,
  recipient_email text not null,
  access_type text not null default 'read',
  status text not null default 'pending',
  created_at timestamptz default now()
);

create or replace function auth.jwt()
returns jsonb
language sql
stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
$$;

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

-- Minimal trigger fixtures: same signatures/security mode as the live functions.
create or replace function public.handle_new_tripbalancing_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.user_profiles(id, email, created_by_trigger)
  values (new.id, new.email, true);
  return new;
end;
$$;

create trigger on_auth_user_created_tripbalancing
after insert on auth.users
for each row execute function public.handle_new_tripbalancing_user();

create or replace function public.rls_auto_enable()
returns event_trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  cmd record;
begin
  for cmd in
    select * from pg_event_trigger_ddl_commands()
    where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      and object_type in ('table', 'partitioned table')
  loop
    if cmd.schema_name = 'public' then
      execute format('alter table if exists %s enable row level security', cmd.object_identity);
    end if;
  end loop;
end;
$$;

create event trigger ensure_rls
on ddl_command_end
when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
execute function public.rls_auto_enable();

alter table public.trips enable row level security;

-- Mirror the relevant live trips SELECT policies. In particular, the accepted
-- buddy policy reads buddy_invitations under the recipient's JWT identity.
create policy "Users can view own trips" on public.trips
for select to public
using (auth.uid() = user_id);

create policy "Accepted buddies can view shared trips" on public.trips
for select to authenticated
using (
  exists (
    select 1
    from public.buddy_invitations bi
    where bi.trip_id = trips.id
      and bi.status = 'accepted'
      and lower(bi.recipient_email) = lower(coalesce((auth.jwt() ->> 'email'), ''))
  )
);

create policy trips_select on public.trips
for select to authenticated
using (
  (auth.uid()::text = user_id::text)
  or exists (
    select 1
    from public.buddy_invitations
    where buddy_invitations.trip_id = trips.id
      and buddy_invitations.recipient_email = (auth.jwt() ->> 'email')
      and buddy_invitations.status = 'accepted'
  )
);

grant select on public.trips to authenticated;

\ir ../STEP7_BUDDY_SECURITY.sql

-- Function ACLs must block direct API invocation but preserve trigger execution.
do $$
begin
  if has_function_privilege('anon', 'public.handle_new_tripbalancing_user()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.handle_new_tripbalancing_user()', 'EXECUTE')
     or has_function_privilege('service_role', 'public.handle_new_tripbalancing_user()', 'EXECUTE') then
    raise exception 'handle_new_tripbalancing_user remains directly executable by an API role';
  end if;

  if has_function_privilege('anon', 'public.rls_auto_enable()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.rls_auto_enable()', 'EXECUTE')
     or has_function_privilege('service_role', 'public.rls_auto_enable()', 'EXECUTE') then
    raise exception 'rls_auto_enable remains directly executable by an API role';
  end if;

  if not has_function_privilege('postgres', 'public.handle_new_tripbalancing_user()', 'EXECUTE')
     or not has_function_privilege('postgres', 'public.rls_auto_enable()', 'EXECUTE') then
    raise exception 'Function owner lost its implicit execution privilege';
  end if;
end $$;

-- Verify event-trigger execution still works after EXECUTE revocation.
create table public.rls_probe (id integer primary key);
do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.rls_probe'::regclass) then
    raise exception 'rls_auto_enable did not enable RLS after EXECUTE was revoked';
  end if;
end $$;

-- Verify auth trigger still works after EXECUTE revocation.
insert into auth.users(id, email)
values ('00000000-0000-4000-8000-000000000001', 'owner@example.test');
do $$
begin
  if not exists (
    select 1 from public.user_profiles
    where id = '00000000-0000-4000-8000-000000000001'
      and created_by_trigger
  ) then
    raise exception 'auth user trigger stopped working after EXECUTE was revoked';
  end if;
end $$;

insert into auth.users(id, email)
values ('00000000-0000-4000-8000-000000000002', 'buddy@example.test');

insert into public.trips(id, user_id)
values
  ('trip-owned-by-user-1', '00000000-0000-4000-8000-000000000001'),
  ('trip-owned-by-user-3', '00000000-0000-4000-8000-000000000003');

-- Owner can create a pending invitation only for a trip they own.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","email":"owner@example.test"}', false);
insert into public.buddy_invitations(id, trip_id, sender_email, recipient_email, access_type, status)
values ('invite-1', 'trip-owned-by-user-1', 'owner@example.test', 'buddy@example.test', 'write', 'pending');

-- Sender cannot change the response status.
do $$
declare affected integer;
begin
  update public.buddy_invitations set status = 'accepted' where id = 'invite-1';
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'sender was able to accept their own invitation'; end if;
end $$;
reset role;

-- A sender cannot create an invitation for another user's trip.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","email":"owner@example.test"}', false);
do $$
begin
  begin
    insert into public.buddy_invitations(id, trip_id, sender_email, recipient_email, access_type, status)
    values ('invite-forbidden', 'trip-owned-by-user-3', 'owner@example.test', 'someone@example.test', 'read', 'pending');
    raise exception 'owner created an invitation for a trip they do not own';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;

-- Recipient can respond once, but cannot respond again after the pending state ends.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000002","email":"buddy@example.test"}', false);
do $$
declare affected integer;
begin
  update public.buddy_invitations set status = 'accepted' where id = 'invite-1';
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'recipient could not accept a pending invitation (affected rows: %)', affected; end if;
end $$;
do $$
declare affected integer;
begin
  update public.buddy_invitations set status = 'declined' where id = 'invite-1';
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'recipient changed an already-answered invitation'; end if;
end $$;

-- The real trips SELECT policy must now expose the accepted shared trip to
-- this recipient, while keeping unrelated trips hidden.
do $$
declare visible_count integer;
begin
  select count(*) into visible_count from public.trips where id = 'trip-owned-by-user-1';
  if visible_count <> 1 then
    raise exception 'accepted recipient could not read the shared trip (visible rows: %)', visible_count;
  end if;

  select count(*) into visible_count from public.trips where id = 'trip-owned-by-user-3';
  if visible_count <> 0 then
    raise exception 'recipient could read a trip they were not invited to';
  end if;
end $$;

-- Column-level grants must prevent changing protected invitation fields.
do $$
declare
  column_name text;
  protected_columns text[] := array[
    'id',
    'trip_id',
    'sender_email',
    'recipient_email',
    'access_type',
    'created_at'
  ];
begin
  if has_table_privilege('authenticated', 'public.buddy_invitations', 'UPDATE') then
    raise exception 'authenticated unexpectedly has table-level UPDATE privilege';
  end if;

  if not has_column_privilege('authenticated', 'public.buddy_invitations', 'status', 'UPDATE') then
    raise exception 'authenticated must retain status column update privilege';
  end if;

  foreach column_name in array protected_columns loop
    if has_column_privilege('authenticated', 'public.buddy_invitations', column_name, 'UPDATE') then
      raise exception 'authenticated unexpectedly has UPDATE privilege on protected column %', column_name;
    end if;
  end loop;

  begin
    update public.buddy_invitations
    set recipient_email = 'attacker@example.test'
    where id = 'invite-1';
    raise exception 'recipient_email update unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;

-- Anonymous role cannot access the table at all.
set role anon;
do $$
begin
  begin
    perform * from public.buddy_invitations;
    raise exception 'anon unexpectedly read buddy invitations';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;

-- Check that exactly the intended policies remain and no DELETE grant exists.
do $$
declare policy_count integer;
begin
  select count(*) into policy_count
  from pg_policies
  where schemaname = 'public'
    and tablename = 'buddy_invitations';

  if policy_count <> 3 then
    raise exception 'expected exactly 3 buddy invitation policies, found %', policy_count;
  end if;

  if has_table_privilege('authenticated', 'public.buddy_invitations', 'DELETE') then
    raise exception 'authenticated unexpectedly has DELETE privilege';
  end if;

  if not has_column_privilege('authenticated', 'public.buddy_invitations', 'status', 'UPDATE') then
    raise exception 'authenticated must retain status column update privilege';
  end if;
  if has_column_privilege('authenticated', 'public.buddy_invitations', 'recipient_email', 'UPDATE') then
    raise exception 'authenticated unexpectedly has recipient_email update privilege';
  end if;
end $$;

select 'PASS: buddy invitation RLS, column grants, one-time responses, and internal trigger function grants verified' as result;
