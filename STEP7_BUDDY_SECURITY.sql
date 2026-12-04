-- TripBalancing Step 7: buddy invitation RLS and internal function grants
-- Review and test in disposable PostgreSQL before any controlled Supabase rollout.
-- This migration is intentionally limited to buddy_invitations and two internal
-- trigger functions. It does not change function bodies or production data.

begin;

alter table public.buddy_invitations enable row level security;

-- Remove all legacy and duplicate policies observed on the live project.
drop policy if exists "Users can view invitations they sent or received" on public.buddy_invitations;
drop policy if exists "Users can insert invitations" on public.buddy_invitations;
drop policy if exists "Users can update invitations they sent or received" on public.buddy_invitations;
drop policy if exists "Recipients can update invitation status" on public.buddy_invitations;
drop policy if exists "buddy_invitations_delete" on public.buddy_invitations;
drop policy if exists "buddy_invitations_insert" on public.buddy_invitations;
drop policy if exists "buddy_invitations_select" on public.buddy_invitations;
drop policy if exists "buddy_invitations_update" on public.buddy_invitations;

-- Table grants are the first access-control layer; RLS below is the row layer.
-- No browser delete, truncate, or unrestricted column update is required by the
-- current client. Invitation responses may update only the status column.
revoke all privileges on table public.buddy_invitations from public, anon, authenticated;
grant select, insert on table public.buddy_invitations to authenticated;
grant update (status) on table public.buddy_invitations to authenticated;
grant all privileges on table public.buddy_invitations to service_role;

create policy "Buddy participants can view invitations"
on public.buddy_invitations
for select
to authenticated
using (
  lower(sender_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  or lower(recipient_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
);

create policy "Trip owners can create pending buddy invitations"
on public.buddy_invitations
for insert
to authenticated
with check (
  lower(sender_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  and status = 'pending'
  and access_type in ('read', 'write')
  and exists (
    select 1
    from public.trips t
    where t.id = trip_id
      and t.user_id = (select auth.uid())
  )
);

-- Only the addressed recipient may respond, and only while the invitation is
-- pending. Column-level UPDATE grants prevent changing sender, recipient, trip,
-- access level, or creation time while responding.
create policy "Recipients can respond to pending buddy invitations"
on public.buddy_invitations
for update
to authenticated
using (
  lower(recipient_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  and status = 'pending'
)
with check (
  lower(recipient_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  and status in ('accepted', 'declined')
);

-- These SECURITY DEFINER functions are internal trigger entry points, not RPC
-- endpoints. PostgreSQL triggers/event triggers execute their registered
-- functions without granting callers direct EXECUTE access. The owner retains
-- implicit privileges; browser and service roles receive none.
revoke all privileges on function public.handle_new_tripbalancing_user()
  from public, anon, authenticated, service_role;
revoke all privileges on function public.rls_auto_enable()
  from public, anon, authenticated, service_role;

commit;
