-- Disposable PostgreSQL integration test for pricing-region trigger hardening.
\set ON_ERROR_STOP on

create schema auth;
create table auth.users (
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb default '{}'::jsonb
);
create table public.user_profiles (
  id uuid primary key,
  email text,
  plan text not null default 'free',
  is_premium boolean not null default false,
  free_trips_used integer not null default 0,
  paid_trips_balance integer not null default 0,
  country_code text,
  pricing_region text
);

\ir ../STEP5B_ACCOUNT_REGION_HARDENING.sql

create trigger on_auth_user_created_tripbalancing
after insert on auth.users
for each row execute function public.handle_new_tripbalancing_user();

insert into auth.users(id,email,raw_user_meta_data)
values ('10000000-0000-4000-8000-000000000001','us@example.test',
        '{"country_code":"US","pricing_region":"IN"}');
do $$
begin
  if not exists (select 1 from public.user_profiles where id='10000000-0000-4000-8000-000000000001' and country_code='US' and pricing_region='INTL') then
    raise exception 'conflicting metadata produced an incorrect region';
  end if;
end $$;

insert into auth.users(id,email,raw_user_meta_data)
values ('10000000-0000-4000-8000-000000000002','invalid@example.test',
        '{"country_code":"ZZ","pricing_region":"IN"}');
do $$
begin
  if not exists (select 1 from public.user_profiles where id='10000000-0000-4000-8000-000000000002' and country_code is null and pricing_region is null) then
    raise exception 'invalid country code was accepted';
  end if;
end $$;

insert into auth.users(id,email,raw_user_meta_data)
values ('10000000-0000-4000-8000-000000000003','india@example.test',
        '{"country_code":"IN","pricing_region":"INTL"}');
do $$
begin
  if not exists (select 1 from public.user_profiles where id='10000000-0000-4000-8000-000000000003' and country_code='IN' and pricing_region='IN') then
    raise exception 'India country code did not derive India pricing';
  end if;
end $$;

insert into public.user_profiles(id,email,country_code,pricing_region)
values ('10000000-0000-4000-8000-000000000004','existing@example.test','GB','INTL');
insert into auth.users(id,email,raw_user_meta_data)
values ('10000000-0000-4000-8000-000000000004','existing@example.test',
        '{"country_code":"IN","pricing_region":"IN"}');
do $$
begin
  if not exists (select 1 from public.user_profiles where id='10000000-0000-4000-8000-000000000004' and country_code='GB' and pricing_region='INTL') then
    raise exception 'existing profile region was overwritten';
  end if;
end $$;

do $$
declare function_config text;
begin
  select array_to_string(proconfig, ',') into function_config
  from pg_proc where oid='public.handle_new_tripbalancing_user()'::regprocedure;
  if function_config is distinct from 'search_path=""' then
    raise exception 'trigger function search_path is not empty: %', function_config;
  end if;
  if not exists (select 1 from public.user_profiles where id='10000000-0000-4000-8000-000000000001' and plan='free' and is_premium=false and free_trips_used=0 and paid_trips_balance=0) then
    raise exception 'default profile creation failed';
  end if;
end $$;

select 'PASS: country-derived pricing region, invalid-code rejection, profile upsert, and empty search_path' as result;
