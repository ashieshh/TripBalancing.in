-- STEP 9: atomic, idempotent Razorpay webhook event reconciliation.
-- Apply only after reviewing. CI runs this against disposable PostgreSQL only.

create table if not exists public.razorpay_webhook_events (
  event_id text primary key,
  event_type text not null,
  razorpay_payment_id text not null,
  processed_at timestamptz not null default clock_timestamp()
);

alter table public.razorpay_webhook_events enable row level security;

-- No browser-role policies are intentionally defined. The event ledger is
-- accessible only to the trusted service role, which bypasses RLS.
revoke all on table public.razorpay_webhook_events from public, anon, authenticated;
grant all on table public.razorpay_webhook_events to service_role;

create or replace function public.process_tripbalancing_razorpay_webhook(
  p_event_id text,
  p_event_type text,
  p_user_id uuid,
  p_user_email text,
  p_order_id text,
  p_payment_id text,
  p_plan text,
  p_amount numeric,
  p_currency text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_payment_result jsonb;
begin
  if coalesce(trim(p_event_id), '') = '' or length(p_event_id) > 255 then
    raise exception 'Invalid Razorpay webhook event ID';
  end if;
  if p_event_type <> 'payment.captured' then
    raise exception 'Unsupported Razorpay webhook event type';
  end if;
  if coalesce(trim(p_payment_id), '') = '' then
    raise exception 'Razorpay payment ID is required';
  end if;

  -- Event insert and entitlement processing share this transaction. If the
  -- payment RPC fails, this insert rolls back so Razorpay can safely retry.
  insert into public.razorpay_webhook_events(event_id, event_type, razorpay_payment_id)
  values (p_event_id, p_event_type, p_payment_id)
  on conflict (event_id) do nothing;

  if not found then
    return jsonb_build_object(
      'duplicate_event', true,
      'already_processed', true
    );
  end if;

  v_payment_result := public.process_verified_tripbalancing_payment(
    p_user_id,
    p_user_email,
    p_order_id,
    p_payment_id,
    p_plan,
    p_amount,
    p_currency
  );

  return v_payment_result || jsonb_build_object('duplicate_event', false);
end;
$function$;

revoke all on function public.process_tripbalancing_razorpay_webhook(
  text, text, uuid, text, text, text, text, numeric, text
) from public, anon, authenticated;

grant execute on function public.process_tripbalancing_razorpay_webhook(
  text, text, uuid, text, text, text, text, numeric, text
) to service_role;

comment on function public.process_tripbalancing_razorpay_webhook(
  text, text, uuid, text, text, text, text, numeric, text
) is 'Deduplicates a Razorpay payment.captured event and atomically invokes TripBalancing payment entitlement processing. Service-role only.';
