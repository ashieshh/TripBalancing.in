-- Disposable PostgreSQL integration test for STEP8_PAYMENT_PROCESSING.sql.
-- Runs only against the ephemeral GitHub Actions PostgreSQL service.
\set ON_ERROR_STOP on

create role anon;
create role authenticated;
create role service_role bypassrls;

create schema auth;
create table auth.users (id uuid primary key, email text);
create table public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  plan text default 'free',
  is_premium boolean default false,
  paid_trips_balance integer default 0,
  updated_at timestamptz default now()
);
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  razorpay_order_id text,
  razorpay_payment_id text,
  plan_type text,
  amount numeric,
  currency text default 'INR',
  status text default 'created',
  created_at timestamptz default now(),
  user_email text,
  plan_purchased text,
  payment_status text not null default 'captured',
  is_test_mode boolean not null default false
);
create unique index payments_razorpay_payment_id_uidx
  on public.payments(razorpay_payment_id);
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_type text,
  status text default 'active',
  razorpay_payment_id text,
  starts_at timestamptz default now(),
  expires_at timestamptz,
  created_at timestamptz default now(),
  user_email text,
  current_plan text not null default 'free',
  purchase_date timestamptz not null default now(),
  expiry_date timestamptz,
  remaining_trip_credits integer not null default 0
);
create unique index subscriptions_user_id_uidx
  on public.subscriptions(user_id) where user_id is not null;

insert into auth.users(id,email) values
  ('00000000-0000-4000-8000-000000000001','buyer@example.test'),
  ('00000000-0000-4000-8000-000000000002','missing-profile@example.test');
insert into public.user_profiles(id,email) values
  ('00000000-0000-4000-8000-000000000001','buyer@example.test');

\ir ../STEP8_PAYMENT_PROCESSING.sql

-- Only service_role can invoke the RPC directly.
do $$
begin
  if has_function_privilege('anon',
    'public.process_verified_tripbalancing_payment(uuid,text,text,text,text,numeric,text)', 'EXECUTE')
    or has_function_privilege('authenticated',
    'public.process_verified_tripbalancing_payment(uuid,text,text,text,text,numeric,text)', 'EXECUTE') then
    raise exception 'API client roles must not execute the payment RPC';
  end if;
  if not has_function_privilege('service_role',
    'public.process_verified_tripbalancing_payment(uuid,text,text,text,text,numeric,text)', 'EXECUTE') then
    raise exception 'service_role must execute the payment RPC';
  end if;
end $$;

-- First captured INR pay-per-trip payment commits exactly once.
set role service_role;
do $$
declare result jsonb;
begin
  result := public.process_verified_tripbalancing_payment(
    '00000000-0000-4000-8000-000000000001',
    'buyer@example.test','order_test_1','pay_test_1',
    'pay_per_trip',99,'INR'
  );
  if (result ->> 'already_processed')::boolean then
    raise exception 'First payment was incorrectly treated as a duplicate';
  end if;
end $$;

-- A retry with the same payment ID must not add credits or rows again.
do $$
declare result jsonb;
begin
  result := public.process_verified_tripbalancing_payment(
    '00000000-0000-4000-8000-000000000001',
    'buyer@example.test','order_test_1','pay_test_1',
    'pay_per_trip',99,'INR'
  );
  if not (result ->> 'already_processed')::boolean then
    raise exception 'Duplicate payment was not recognized';
  end if;
end $$;

-- A second distinct payment adds its credits, and a premium payment updates
-- the profile and the single subscription row with an expiry.
reset role;

do $$
declare credits integer; payment_count integer; subscription_count integer;
begin
  select paid_trips_balance into credits from public.user_profiles
   where id = '00000000-0000-4000-8000-000000000001';
  select count(*) into payment_count from public.payments where razorpay_payment_id = 'pay_test_1';
  select count(*) into subscription_count from public.subscriptions where user_id = '00000000-0000-4000-8000-000000000001';
  if credits <> 1 or payment_count <> 1 or subscription_count <> 1 then
    raise exception 'First payment/idempotency mismatch: credits %, payments %, subscriptions %',
      credits, payment_count, subscription_count;
  end if;
end $$;

set role service_role;
do $$
declare result jsonb;
begin
  result := public.process_verified_tripbalancing_payment(
    '00000000-0000-4000-8000-000000000001',
    'buyer@example.test','order_test_2','pay_test_2',
    'pay_per_trip',2,'USD'
  );
  if (result ->> 'already_processed')::boolean then raise exception 'Second distinct payment treated as duplicate'; end if;

  result := public.process_verified_tripbalancing_payment(
    '00000000-0000-4000-8000-000000000001',
    'buyer@example.test','order_test_3','pay_test_3',
    'monthly',99,'USD'
  );
  if (result ->> 'already_processed')::boolean then raise exception 'Premium payment treated as duplicate'; end if;
end $$;
reset role;

do $$
declare credits integer; premium boolean; plan_name text; expiry timestamptz; subscription_count integer;
begin
  select paid_trips_balance, is_premium, plan
    into credits, premium, plan_name
    from public.user_profiles
    where id = '00000000-0000-4000-8000-000000000001';
  select expiry_date into expiry from public.subscriptions
    where user_id = '00000000-0000-4000-8000-000000000001';
  select count(*) into subscription_count from public.subscriptions
    where user_id = '00000000-0000-4000-8000-000000000001';
  if credits <> 3 then raise exception 'Expected 3 total trip credits, got %', credits; end if;
  if not premium or plan_name <> 'monthly' then raise exception 'Premium entitlement was not activated'; end if;
  if expiry is null or expiry <= now() then raise exception 'Monthly subscription expiry was not set'; end if;
  if subscription_count <> 1 then raise exception 'Expected one subscription row, got %', subscription_count; end if;
end $$;

-- A missing profile must roll back the inserted payment row as well.
do $$
declare payment_count integer;
begin
  begin
    perform public.process_verified_tripbalancing_payment(
      '00000000-0000-4000-8000-000000000002',
      'missing-profile@example.test','order_rollback','pay_rollback',
      'yearly',18,'USD'
    );
    raise exception 'Missing profile unexpectedly accepted a payment';
  exception when others then
    if sqlerrm = 'Missing profile unexpectedly accepted a payment' then raise; end if;
  end;
  select count(*) into payment_count from public.payments where razorpay_payment_id = 'pay_rollback';
  if payment_count <> 0 then raise exception 'Payment insert was not rolled back after missing profile'; end if;
end $$;

select 'PASS: captured-payment RPC atomicity, idempotency, entitlements, and grants verified' as result;
