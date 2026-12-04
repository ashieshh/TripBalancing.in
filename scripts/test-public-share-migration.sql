-- Disposable PostgreSQL integration test for STEP6_PUBLIC_SHARE_LINKS.sql.
-- Runs only against the ephemeral PostgreSQL service created by GitHub Actions.
\set ON_ERROR_STOP on

create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create table auth.users (
  id uuid primary key
);
create table public.trips (
  id text primary key
);

\ir ../STEP6_PUBLIC_SHARE_LINKS.sql

do $$
declare
  trip_id_type text;
begin
  select format_type(a.atttypid, a.atttypmod)
    into trip_id_type
  from pg_attribute a
  where a.attrelid = 'public.trip_share_links'::regclass
    and a.attname = 'trip_id'
    and not a.attisdropped;

  if trip_id_type <> 'text' then
    raise exception 'trip_share_links.trip_id must be text, got %', trip_id_type;
  end if;

  if not (
    select c.confdeltype = 'c'
    from pg_constraint c
    where c.conrelid = 'public.trip_share_links'::regclass
      and c.contype = 'f'
      and c.conkey = array[
        (select attnum from pg_attribute
         where attrelid = 'public.trip_share_links'::regclass
           and attname = 'trip_id')
      ]::smallint[]
  ) then
    raise exception 'trip_id foreign key must cascade on trip deletion';
  end if;

  if not (
    select c.relrowsecurity
    from pg_class c
    where c.oid = 'public.trip_share_links'::regclass
  ) then
    raise exception 'row level security is not enabled';
  end if;

  if has_table_privilege('anon', 'public.trip_share_links', 'SELECT')
     or has_table_privilege('anon', 'public.trip_share_links', 'INSERT')
     or has_table_privilege('authenticated', 'public.trip_share_links', 'SELECT')
     or has_table_privilege('authenticated', 'public.trip_share_links', 'INSERT') then
    raise exception 'browser roles must not have share table access';
  end if;

  if not has_table_privilege('service_role', 'public.trip_share_links', 'SELECT')
     or not has_table_privilege('service_role', 'public.trip_share_links', 'INSERT')
     or not has_table_privilege('service_role', 'public.trip_share_links', 'UPDATE')
     or not has_table_privilege('service_role', 'public.trip_share_links', 'DELETE') then
    raise exception 'service_role must have full share table access';
  end if;
end $$;

-- Verify the trip foreign key actually cascades in this disposable database.
insert into auth.users (id) values ('00000000-0000-4000-8000-000000000001');
insert into public.trips (id) values ('tripbalancing-migration-test');
insert into public.trip_share_links
  (trip_id, owner_user_id, token_hash, expires_at)
values
  ('tripbalancing-migration-test',
   '00000000-0000-4000-8000-000000000001',
   repeat('a', 64),
   now() + interval '30 days');

delete from public.trips where id = 'tripbalancing-migration-test';

do $$
begin
  if exists (
    select 1 from public.trip_share_links
    where token_hash = repeat('a', 64)
  ) then
    raise exception 'trip deletion did not cascade to share links';
  end if;
end $$;

select 'PASS: share migration schema, RLS, grants, and trip cascade verified' as result;
