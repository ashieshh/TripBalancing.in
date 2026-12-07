-- TripBalancing Step 10: prevent shared-trip ownership reassignment.
-- Review and run only after the matching application release is approved.
-- This migration changes RLS policies on public.trips and adds an immutable-owner
-- trigger. It does not touch payments, Razorpay, or production trip data.

begin;

alter table public.trips enable row level security;

-- Remove every existing UPDATE policy so permissive legacy policies cannot OR
-- around the hardened rules. Keep SELECT/INSERT/DELETE policies unchanged.
do $$
declare policy_name text;
begin
  for policy_name in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'trips'
      and cmd = 'UPDATE'
  loop
    execute format('drop policy %I on public.trips', policy_name);
  end loop;
end
$$;

-- Owners retain full trip editing. Accepted write buddies may edit shared trip
-- content, but the trigger below makes the owner identity immutable.
create policy "Trip owners can update their trips"
on public.trips
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Accepted write buddies can update shared trip content"
on public.trips
for update
to authenticated
using (
  exists (
    select 1
    from public.buddy_invitations bi
    where bi.trip_id = trips.id
      and bi.status = 'accepted'
      and bi.access_type = 'write'
      and lower(bi.recipient_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
)
with check (
  exists (
    select 1
    from public.buddy_invitations bi
    where bi.trip_id = trips.id
      and bi.status = 'accepted'
      and bi.access_type = 'write'
      and lower(bi.recipient_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
);

-- RLS WITH CHECK evaluates the new row and cannot compare OLD.user_id with
-- NEW.user_id. Enforce immutability at the row level so neither owners nor
-- accepted write buddies can transfer a trip by changing its user_id.
create or replace function public.prevent_trip_owner_change()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'Trip ownership cannot be changed'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists prevent_trip_owner_change on public.trips;
create trigger prevent_trip_owner_change
before update of user_id on public.trips
for each row
execute function public.prevent_trip_owner_change();

-- Trigger-only function: do not expose it as an RPC callable by API roles.
revoke all privileges on function public.prevent_trip_owner_change()
  from public, anon, authenticated, service_role;

commit;
