-- TripBalancing Step 14: break buddy invitation / trips RLS recursion
-- Prepared for review only. Do NOT apply to production until separately approved.
-- Production schema verified: public.trips.id and buddy_invitations.trip_id are text.
-- The private SECURITY DEFINER helper performs one narrow ownership lookup,
-- validates the caller via auth.uid(), and is not exposed through the Data API.
-- Existing invitation permissions and accepted-buddy trip access remain unchanged.

begin;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.is_trip_owner(p_trip_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and exists (
      select 1
      from public.trips as t
      where t.id = p_trip_id
        and t.user_id = (select auth.uid())
    );
$$;

-- Do not expose this SECURITY DEFINER function as a public RPC endpoint.
revoke all on function private.is_trip_owner(text) from public, anon, authenticated;
grant execute on function private.is_trip_owner(text) to authenticated;

-- Replace only the invitation INSERT policy. The helper's narrowly scoped
-- ownership query bypasses trips RLS, so it cannot recurse through the trips
-- policy that itself reads buddy_invitations.
drop policy if exists "Trip owners can create pending buddy invitations"
  on public.buddy_invitations;

create policy "Trip owners can create pending buddy invitations"
on public.buddy_invitations
for insert
to authenticated
with check (
  lower(sender_email) = lower(coalesce((select auth.jwt()) ->> 'email', ''))
  and status = 'pending'
  and access_type in ('read', 'write')
  and private.is_trip_owner(trip_id)
);

commit;
