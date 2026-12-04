-- Disposable PostgreSQL integration test for STEP 9 and the Step 8 payment RPC.
\set ON_ERROR_STOP on

-- Reuse the schema and roles created by test-payment-processing-migration.sql.
-- This script runs second in the same disposable database.
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000000003','webhook-buyer@example.test'),
 ('00000000-0000-4000-8000-000000000004','webhook-missing@example.test');
insert into public.user_profiles(id,email) values
 ('00000000-0000-4000-8000-000000000003','webhook-buyer@example.test');

\ir ../STEP9_RAZORPAY_WEBHOOK.sql

do $$
begin
  if not exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'razorpay_webhook_events'
      and c.relrowsecurity
  ) then
    raise exception 'RLS must be enabled on razorpay_webhook_events';
  end if;
  if has_table_privilege('anon','public.razorpay_webhook_events','SELECT')
    or has_table_privilege('anon','public.razorpay_webhook_events','INSERT')
    or has_table_privilege('authenticated','public.razorpay_webhook_events','SELECT')
    or has_table_privilege('authenticated','public.razorpay_webhook_events','INSERT') then
    raise exception 'Browser roles must not access webhook event ledger';
  end if;
  if not has_table_privilege('service_role','public.razorpay_webhook_events','SELECT')
    or not has_table_privilege('service_role','public.razorpay_webhook_events','INSERT') then
    raise exception 'service_role must access webhook event ledger';
  end if;
  if has_function_privilege('anon',
    'public.process_tripbalancing_razorpay_webhook(text,text,uuid,text,text,text,text,numeric,text)','EXECUTE')
    or has_function_privilege('authenticated',
    'public.process_tripbalancing_razorpay_webhook(text,text,uuid,text,text,text,text,numeric,text)','EXECUTE') then
    raise exception 'Browser roles must not execute webhook reconciliation';
  end if;
  if not has_function_privilege('service_role',
    'public.process_tripbalancing_razorpay_webhook(text,text,uuid,text,text,text,text,numeric,text)','EXECUTE') then
    raise exception 'service_role must execute webhook reconciliation';
  end if;
end $$;

set role service_role;
do $$
declare r jsonb;
begin
  r := public.process_tripbalancing_razorpay_webhook(
    'evt_001','payment.captured',
    '00000000-0000-4000-8000-000000000003','webhook-buyer@example.test',
    'order_001','pay_001','pay_per_trip',99,'INR'
  );
  if (r->>'duplicate_event')::boolean or (r->>'already_processed')::boolean then
    raise exception 'First event must process a new payment';
  end if;

  -- Same event ID must be acknowledged without reprocessing.
  r := public.process_tripbalancing_razorpay_webhook(
    'evt_001','payment.captured',
    '00000000-0000-4000-8000-000000000003','webhook-buyer@example.test',
    'order_001','pay_001','pay_per_trip',99,'INR'
  );
  if not (r->>'duplicate_event')::boolean then raise exception 'Duplicate event ID was not detected'; end if;

  -- A different event ID for the same payment reaches the payment RPC,
  -- which independently protects entitlements by unique payment ID.
  r := public.process_tripbalancing_razorpay_webhook(
    'evt_002','payment.captured',
    '00000000-0000-4000-8000-000000000003','webhook-buyer@example.test',
    'order_001','pay_001','pay_per_trip',99,'INR'
  );
  if not (r->>'already_processed')::boolean or (r->>'duplicate_event')::boolean then
    raise exception 'Different event for an existing payment was not idempotent';
  end if;
end $$;
reset role;

do $$
declare credits integer; payment_count integer; event_count integer;
begin
  select paid_trips_balance into credits from public.user_profiles
    where id='00000000-0000-4000-8000-000000000003';
  select count(*) into payment_count from public.payments where razorpay_payment_id='pay_001';
  select count(*) into event_count from public.razorpay_webhook_events;
  if credits <> 1 or payment_count <> 1 or event_count <> 2 then
    raise exception 'Webhook idempotency failed: credits %, payments %, events %',credits,payment_count,event_count;
  end if;
end $$;

-- Failed entitlement processing must roll back the event claim, allowing a
-- subsequent delivery with the same event ID to succeed after repair.
set role service_role;
do $$
begin
  begin
    perform public.process_tripbalancing_razorpay_webhook(
      'evt_retry','payment.captured',
      '00000000-0000-4000-8000-000000000004','webhook-missing@example.test',
      'order_retry','pay_retry','monthly',99,'USD'
    );
    raise exception 'Missing profile unexpectedly processed';
  exception when others then
    if sqlerrm='Missing profile unexpectedly processed' then raise; end if;
  end;
end $$;
reset role;

do $$
begin
  insert into public.user_profiles(id,email)
  values ('00000000-0000-4000-8000-000000000004','webhook-missing@example.test');
end $$;

set role service_role;
do $$
declare r jsonb;
begin
  r := public.process_tripbalancing_razorpay_webhook(
    'evt_retry','payment.captured',
    '00000000-0000-4000-8000-000000000004','webhook-missing@example.test',
    'order_retry','pay_retry','monthly',99,'USD'
  );
  if (r->>'duplicate_event')::boolean or (r->>'already_processed')::boolean then
    raise exception 'Retry after rollback should process successfully';
  end if;
end $$;
reset role;

select 'PASS: webhook event deduplication, payment idempotency, rollback/retry, and grants verified' as result;
