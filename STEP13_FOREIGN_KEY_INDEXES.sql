-- TripBalancing Step 13: add indexes for uncovered foreign keys
-- Prepared for review only. Do NOT apply to production until separately approved.
-- These indexes support FK lookups and parent-row delete/update checks.
-- No table data, constraints, RLS policies, grants, or application behavior changes.

begin;

create index if not exists failed_admin_access_logs_user_id_idx
  on public.failed_admin_access_logs (user_id);

create index if not exists payments_user_id_idx
  on public.payments (user_id);

create index if not exists support_tickets_user_id_idx
  on public.support_tickets (user_id);

create index if not exists trip_reviews_user_id_idx
  on public.trip_reviews (user_id);

create index if not exists trip_share_links_trip_id_idx
  on public.trip_share_links (trip_id);

create index if not exists trips_user_id_idx
  on public.trips (user_id);

commit;
