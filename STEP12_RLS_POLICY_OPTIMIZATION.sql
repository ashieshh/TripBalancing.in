-- TripBalancing Step 12: RLS policy performance and duplicate-policy cleanup
-- Prepared for review only. Do NOT apply to production until separately approved.
-- This migration changes policy definitions only; it does not modify application
-- data, payment records, subscriptions, trip rows, or table grants.
--
-- Goals:
-- 1. Evaluate auth.uid()/auth.jwt() once per statement rather than once per row.
-- 2. Consolidate overlapping trip and profile policies without changing access.
-- 3. Keep profile column grants and the trip-owner immutability trigger intact.

begin;

-- Optimize auth helper calls in public-schema RLS expressions. ALTER POLICY
-- preserves each policy's role, command, and permissive mode. Sentinels prevent
-- already-wrapped calls from being wrapped again if this file is re-run.
do $$
declare
  policy_row record;
  using_expression text;
  check_expression text;
  alter_statement text;
begin
  for policy_row in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (
        coalesce(qual, '') like '%auth.uid()%'
        or coalesce(qual, '') like '%auth.jwt()%'
        or coalesce(with_check, '') like '%auth.uid()%'
        or coalesce(with_check, '') like '%auth.jwt()%'
      )
  loop
    using_expression := policy_row.qual;
    check_expression := policy_row.with_check;

    if using_expression is not null then
      using_expression := replace(using_expression, '(select auth.uid())', '__TB_UID_CACHED__');
      using_expression := replace(using_expression, '(select auth.jwt())', '__TB_JWT_CACHED__');
      using_expression := replace(using_expression, 'auth.uid()', '(select auth.uid())');
      using_expression := replace(using_expression, 'auth.jwt()', '(select auth.jwt())');
      using_expression := replace(using_expression, '__TB_UID_CACHED__', '(select auth.uid())');
      using_expression := replace(using_expression, '__TB_JWT_CACHED__', '(select auth.jwt())');
    end if;

    if check_expression is not null then
      check_expression := replace(check_expression, '(select auth.uid())', '__TB_UID_CACHED__');
      check_expression := replace(check_expression, '(select auth.jwt())', '__TB_JWT_CACHED__');
      check_expression := replace(check_expression, 'auth.uid()', '(select auth.uid())');
      check_expression := replace(check_expression, 'auth.jwt()', '(select auth.jwt())');
      check_expression := replace(check_expression, '__TB_UID_CACHED__', '(select auth.uid())');
      check_expression := replace(check_expression, '__TB_JWT_CACHED__', '(select auth.jwt())');
    end if;

    alter_statement := format('alter policy %I on %I.%I',
      policy_row.policyname, policy_row.schemaname, policy_row.tablename);

    if using_expression is not null then
      alter_statement := alter_statement || format(' using (%s)', using_expression);
    end if;
    if check_expression is not null then
      alter_statement := alter_statement || format(' with check (%s)', check_expression);
    end if;

    execute alter_statement;
  end loop;
end
$$;

-- Trips: one policy per action. Owners retain their access; accepted buddies
-- retain read access; accepted write buddies retain shared-trip editing.
alter table public.trips enable row level security;

drop policy if exists "Users can view own trips" on public.trips;
drop policy if exists "Accepted buddies can view shared trips" on public.trips;
drop policy if exists trips_select on public.trips;

create policy "Trips owners and accepted buddies can view trips"
on public.trips for select to authenticated
using (
  (select auth.uid()) = user_id
  or exists (
    select 1 from public.buddy_invitations bi
    where bi.trip_id = trips.id
      and bi.status = 'accepted'
      and lower(bi.recipient_email) = lower(coalesce((select auth.jwt()) ->> 'email', ''))
  )
);

drop policy if exists "Users can insert own trips" on public.trips;
drop policy if exists trips_insert on public.trips;

create policy "Trip owners can insert own trips"
on public.trips for insert to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete own trips" on public.trips;
drop policy if exists trips_delete on public.trips;

create policy "Trip owners can delete own trips"
on public.trips for delete to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Trip owners can update their trips" on public.trips;
drop policy if exists "Accepted write buddies can update shared trip content" on public.trips;

create policy "Trip owners and accepted write buddies can update trips"
on public.trips for update to authenticated
using (
  (select auth.uid()) = user_id
  or exists (
    select 1 from public.buddy_invitations bi
    where bi.trip_id = trips.id
      and bi.status = 'accepted'
      and bi.access_type = 'write'
      and lower(bi.recipient_email) = lower(coalesce((select auth.jwt()) ->> 'email', ''))
  )
)
with check (
  (select auth.uid()) = user_id
  or exists (
    select 1 from public.buddy_invitations bi
    where bi.trip_id = trips.id
      and bi.status = 'accepted'
      and bi.access_type = 'write'
      and lower(bi.recipient_email) = lower(coalesce((select auth.jwt()) ->> 'email', ''))
  )
);

-- User profiles: retain one authenticated policy per action. Existing column
-- grants continue to restrict updates to the approved profile fields.
alter table public.user_profiles enable row level security;

drop policy if exists "Users can view own profile" on public.user_profiles;
drop policy if exists "Users can insert own profile" on public.user_profiles;
drop policy if exists "Users can update own profile" on public.user_profiles;
drop policy if exists "Users can delete own profile" on public.user_profiles;
drop policy if exists "Users can update own packing preferences" on public.user_profiles;

drop policy if exists user_profiles_select on public.user_profiles;
create policy user_profiles_select on public.user_profiles
for select to authenticated using ((select auth.uid()) = id);

drop policy if exists user_profiles_insert on public.user_profiles;
create policy user_profiles_insert on public.user_profiles
for insert to authenticated with check ((select auth.uid()) = id);

drop policy if exists user_profiles_update on public.user_profiles;
create policy user_profiles_update on public.user_profiles
for update to authenticated
using ((select auth.uid()) = id)
with check ((select auth.uid()) = id);

drop policy if exists user_profiles_delete on public.user_profiles;
create policy user_profiles_delete on public.user_profiles
for delete to authenticated using ((select auth.uid()) = id);

commit;
