-- STEP 8: atomic, idempotent processing of verified Razorpay payments.
-- Apply only after reviewing this migration. It is not applied to production by CI.
-- Amounts are stored in the existing payments.amount major-unit convention.

create or replace function public.process_verified_tripbalancing_payment(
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
  v_payment_record_id uuid;
  v_existing record;
  v_now timestamptz := clock_timestamp();
  v_expiry timestamptz;
  v_trip_credits integer;
  v_profile_rows integer;
begin
  if p_user_id is null
     or coalesce(trim(p_user_email), '') = ''
     or coalesce(trim(p_order_id), '') = ''
     or coalesce(trim(p_payment_id), '') = '' then
    raise exception 'Required payment identity fields are missing';
  end if;

  if p_plan is null or p_plan not in ('monthly', 'yearly', 'lifetime', 'pay_per_trip') then
    raise exception 'Unsupported TripBalancing plan';
  end if;

  if p_currency is null or p_currency not in ('INR', 'USD')
     or p_amount is null
     or p_amount <= 0
     or round(p_amount, 2) <> p_amount then
    raise exception 'Invalid payment amount or currency';
  end if;

  v_expiry := case
    when p_plan = 'monthly' then v_now + interval '30 days'
    when p_plan = 'yearly' then v_now + interval '365 days'
    else null
  end;
  v_trip_credits := case
    when p_plan = 'pay_per_trip' and p_currency = 'USD' then 2
    when p_plan = 'pay_per_trip' then 1
    else 999
  end;

  -- The unique Razorpay payment ID is the concurrency gate. Only the
  -- transaction that inserts this row is allowed to grant the entitlement.
  insert into public.payments (
    user_id,
    user_email,
    razorpay_order_id,
    razorpay_payment_id,
    plan_type,
    plan_purchased,
    amount,
    currency,
    status,
    payment_status,
    is_test_mode
  )
  values (
    p_user_id,
    p_user_email,
    p_order_id,
    p_payment_id,
    p_plan,
    p_plan,
    p_amount,
    p_currency,
    'captured',
    'captured',
    false
  )
  on conflict (razorpay_payment_id) do nothing
  returning id into v_payment_record_id;

  if v_payment_record_id is null then
    select id, user_id, razorpay_order_id, payment_status
      into v_existing
      from public.payments
      where razorpay_payment_id = p_payment_id
      for update;

    if not found
       or v_existing.user_id is distinct from p_user_id
       or v_existing.razorpay_order_id is distinct from p_order_id
       or v_existing.payment_status <> 'captured' then
      raise exception 'Payment ID is already associated with a different or incomplete record';
    end if;

    return jsonb_build_object(
      'already_processed', true,
      'payment_record_id', v_existing.id
    );
  end if;

  -- A missing profile must abort the entire transaction, including the payment
  -- insert. This avoids acknowledging a payment without durable account access.
  update public.user_profiles
     set plan = p_plan,
         is_premium = p_plan in ('monthly', 'yearly', 'lifetime'),
         paid_trips_balance = case
           when p_plan = 'pay_per_trip' then coalesce(paid_trips_balance, 0) + v_trip_credits
           else paid_trips_balance
         end,
         updated_at = v_now
   where id = p_user_id;

  get diagnostics v_profile_rows = row_count;
  if v_profile_rows <> 1 then
    raise exception 'User profile not found; payment processing rolled back';
  end if;

  insert into public.subscriptions (
    user_id,
    user_email,
    current_plan,
    plan_type,
    purchase_date,
    starts_at,
    expiry_date,
    expires_at,
    remaining_trip_credits,
    status,
    razorpay_payment_id
  )
  values (
    p_user_id,
    p_user_email,
    p_plan,
    p_plan,
    v_now,
    v_now,
    v_expiry,
    v_expiry,
    v_trip_credits,
    'active',
    p_payment_id
  )
  on conflict (user_id) where user_id is not null
  do update set
    user_email = excluded.user_email,
    current_plan = excluded.current_plan,
    plan_type = excluded.plan_type,
    purchase_date = excluded.purchase_date,
    starts_at = excluded.starts_at,
    expiry_date = excluded.expiry_date,
    expires_at = excluded.expires_at,
    remaining_trip_credits = excluded.remaining_trip_credits,
    status = 'active',
    razorpay_payment_id = excluded.razorpay_payment_id;

  return jsonb_build_object(
    'already_processed', false,
    'payment_record_id', v_payment_record_id
  );
end;
$function$;

revoke all on function public.process_verified_tripbalancing_payment(
  uuid, text, text, text, text, numeric, text
) from public, anon, authenticated;

grant execute on function public.process_verified_tripbalancing_payment(
  uuid, text, text, text, text, numeric, text
) to service_role;

comment on function public.process_verified_tripbalancing_payment(
  uuid, text, text, text, text, numeric, text
) is 'Atomically records one captured Razorpay payment and grants the corresponding TripBalancing entitlement. Service-role only.';
