-- TripBalancing public share links
-- Apply in a controlled Supabase development branch before enabling share links.
-- Public visitors never receive direct table access. The server stores only
-- SHA-256 token hashes and checks owner, expiry and revocation before returning
-- a sanitized itinerary through the public API.

begin;

create table if not exists public.trip_share_links (
  id uuid primary key default gen_random_uuid(),
  trip_id text not null references public.trips(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);

create index if not exists trip_share_links_owner_trip_idx
  on public.trip_share_links (owner_user_id, trip_id);

create index if not exists trip_share_links_expiry_idx
  on public.trip_share_links (expires_at)
  where revoked_at is null;

alter table public.trip_share_links enable row level security;

-- No browser role can read or write share-token records. Only the backend's
-- service-role client may access this table; the raw token is never stored.
revoke all on public.trip_share_links from public, anon, authenticated;
grant all on public.trip_share_links to service_role;

commit;
