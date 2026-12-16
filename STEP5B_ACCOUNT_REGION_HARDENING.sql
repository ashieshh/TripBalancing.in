-- TripBalancing: production reconciliation for signup pricing-region derivation.
-- This migration replaces the live signup trigger with the hardened implementation.
-- Draft migration only. Do not run against production until separately approved.
-- Billing country is not independently verified by this migration; signup metadata
-- remains a self-declaration and must not be described as verified billing country.
-- The pricing region is derived exclusively from an allowlisted country_code;
-- independently supplied pricing_region metadata is deliberately ignored.

begin;

create or replace function public.handle_new_tripbalancing_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta_country text;
  meta_region text;
begin
  meta_country := upper(btrim(coalesce(new.raw_user_meta_data ->> 'country_code', '')));

  -- Accept only ISO 3166-1 alpha-2 codes. Never trust the independent
  -- user-editable pricing_region metadata field.
  if meta_country = any (array[
    'AD','AE','AF','AG','AI','AL','AM','AO','AQ','AR','AS','AT','AU','AW','AX','AZ','BA','BB','BD','BE','BF','BG','BH','BI','BJ','BL','BM','BN','BO','BQ','BR','BS','BT','BV','BW','BY','BZ','CA','CC','CD','CF','CG','CH','CI','CK','CL','CM','CN','CO','CR','CU','CV','CW','CX','CY','CZ','DE','DJ','DK','DM','DO','DZ','EC','EE','EH','ER','ES','ET','FI','FJ','FK','FM','FO','FR','GA','GB','GD','GE','GF','GG','GH','GI','GL','GM','GN','GP','GQ','GR','GS','GT','GU','GW','GY','HK','HM','HN','HR','HT','HU','ID','IE','IL','IM','IN','IO','IQ','IR','IS','IT','JE','JM','JO','JP','KE','KG','KH','KI','KM','KN','KP','KR','KW','KY','KZ','LA','LB','LC','LI','LK','LR','LS','LT','LU','LV','LY','MA','MC','MD','ME','MF','MG','MH','MK','ML','MM','MN','MO','MP','MQ','MR','MS','MT','MU','MV','MW','MX','MY','MZ','NA','NC','NE','NF','NG','NI','NL','NO','NP','NR','NU','NZ','OM','PA','PE','PF','PG','PH','PK','PL','PM','PN','PR','PS','PT','PW','PY','QA','RE','RO','RS','RU','RW','SA','SB','SC','SD','SE','SG','SH','SI','SJ','SK','SL','SM','SN','SO','SR','SS','ST','SV','SX','SY','SZ','TC','TD','TF','TG','TH','TJ','TK','TL','TM','TN','TO','TR','TT','TV','TW','TZ','UA','UG','UM','US','UY','UZ','VA','VC','VE','VG','VI','VN','VU','WF','WS','YE','YT','ZA','ZM','ZW'
  ]::text[]) then
    meta_region := case when meta_country = 'IN' then 'IN' else 'INTL' end;
  else
    meta_country := null;
    meta_region := null;
  end if;

  insert into public.user_profiles (
    id, email, plan, is_premium, free_trips_used, paid_trips_balance,
    country_code, pricing_region
  )
  values (
    new.id, new.email, 'free', false, 0, 0,
    meta_country, meta_region
  )
  on conflict (id) do update set
    email = excluded.email,
    country_code = coalesce(public.user_profiles.country_code, excluded.country_code),
    pricing_region = case
      when public.user_profiles.country_code is not null
        then case when public.user_profiles.country_code = 'IN' then 'IN' else 'INTL' end
      else excluded.pricing_region
    end;

  return new;
end;
$$;

commit;
