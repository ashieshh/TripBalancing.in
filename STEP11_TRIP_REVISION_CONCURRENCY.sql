-- TripBalancing Step 11: optimistic concurrency control for trip updates.
-- Apply only after the matching application release is approved.
-- This migration adds a database-managed revision token. It does not modify
-- existing trip content, access policies, payment flows, or Razorpay objects.

begin;

alter table public.trips
  add column if not exists revision bigint;

update public.trips
set revision = 1
where revision is null;

alter table public.trips
  alter column revision set default 1,
  alter column revision set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.trips'::regclass
      and conname = 'trips_revision_positive'
  ) then
    alter table public.trips
      add constraint trips_revision_positive check (revision >= 1);
  end if;
end
$$;

-- Every successful row update must present exactly the next revision. This rejects
-- stale clients that do not participate in compare-and-swap updates.
create or replace function public.bump_trip_revision()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if new.revision is distinct from old.revision + 1 then
    raise exception 'Trip revision mismatch'
      using errcode = '40001';
  end if;
  return new;
end;
$$;

drop trigger if exists bump_trip_revision on public.trips;
create trigger bump_trip_revision
before update on public.trips
for each row
execute function public.bump_trip_revision();

-- Trigger-only function; it is not an RPC for API roles.
revoke all privileges on function public.bump_trip_revision()
  from public, anon, authenticated, service_role;

comment on column public.trips.revision is
  'Database-managed optimistic concurrency token; incremented on every successful row update.';

commit;
