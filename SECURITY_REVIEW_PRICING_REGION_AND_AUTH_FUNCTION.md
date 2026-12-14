# TripBalancing — Pricing Region and SECURITY DEFINER Review

**Mode:** Read-only source audit and proposed remediation  
**Implementation authorization:** No application or database implementation authorized by this review  
**Production database / website:** No changes made  
**Budget:** No paid services or test infrastructure required

## Executive summary

The account pricing region is not currently proven by an independent source. It is derived from user-editable Supabase Auth metadata at registration, or from a country code submitted by the authenticated browser to the account setup endpoint. The server correctly derives the currency and price from the saved profile rather than accepting a browser-supplied amount, and it checks the saved region again during payment verification. However, a user can self-declare an Indian country code and obtain the INR price path. This is a pricing-eligibility weakness, not a payment-signature bypass.

**Business-rule direction:** Billing country is the preferred eligibility criterion. However, the Razorpay payment fields reviewed do not establish billing country. The documented `international` field indicates whether a card is issued by a foreign bank; it is not a billing-country field and does not cover non-card methods. Therefore billing-country verification must not be implemented by treating `payment.international` or card issuer data as a billing address/country.

A separate hardening opportunity exists in the Auth user trigger: it is a necessary `SECURITY DEFINER` trigger function, but its `search_path` is set to `public`. Its table reference is already schema-qualified, so it can use an empty search path without changing its business logic.

## 1. Data flow observed

### Registration

`src/lib/supabase.ts` sends `country_code` and `pricing_region` in `supabase.auth.signUp({ options: { data } })`. Those values become `raw_user_meta_data`, which the user can edit through Auth metadata APIs.

The trigger `public.handle_new_tripbalancing_user()` copies these values into `public.user_profiles`. It accepts a supplied `pricing_region` of either `IN` or `INTL` without requiring it to agree with `country_code`. For example, metadata with `country_code = 'US'` and `pricing_region = 'IN'` results in the India pricing region being stored.

### Existing-account setup

`server.ts` exposes authenticated `POST /api/account/pricing-region`. It validates the submitted country code only with the two-letter pattern `^[A-Z]{2}$`, maps `IN` to the India region and every other two-letter value to `INTL`, and saves it if no region is already set.

This is still self-declaration. The one-time lock prevents routine edits after setup; it does not verify that the initial declaration is true. The pattern also accepts non-ISO values such as `ZZ`.

### Pricing and payment

- `GET /api/account/pricing-region` reads the saved profile region.
- `POST /api/create-order` derives INR/USD and the plan amount on the server from that region.
- `POST /api/verify-payment` checks the Razorpay signature, fetches the authoritative order and payment, checks order ownership, currency, and expected amount, then grants entitlements server-side.

These checks are valuable and should be preserved. They do not independently establish that the account qualifies for India pricing.

## 2. Billing-country evidence check

Razorpay's documented payment response includes an `international` boolean indicating whether a payment was made using an international card. The expanded card details describe the card issuer/bank and whether the card is international. These fields do **not** provide the customer's billing country. They are also card-specific and cannot establish country for UPI, netbanking, wallets, or other payment methods.

References reviewed:
- Razorpay Fetch All Payments API: https://github.com/razorpay/markdown-docs/blob/master/api/payments/fetch-all-payments.md
- Razorpay Payments API documentation: https://d6xcmfyh68wv8.cloudfront.net/docs/api/payments/

**Decision:** Do not infer billing country from `payment.international`, card issuer, card network, phone number, email, IP address, or browser-submitted country. A billing-country-based pricing rule remains the preferred business rule, but it is not technically verified with the currently documented payment fields. Before implementation, obtain confirmation of a supported, authoritative billing-country source from the actual Razorpay account/API or choose a separate verification process.

## 3. Findings and severity

### P1 — Region eligibility is self-asserted

**Evidence:** Sign-up metadata is user-editable; the Auth trigger trusts a valid `pricing_region` even if it conflicts with `country_code`; the account setup endpoint accepts any two-letter country string and maps only `IN` to INR.

**Impact:** A person outside India can potentially select `IN` during signup or initial region setup and receive the INR price. This does not allow them to choose an arbitrary amount or bypass Razorpay signature verification.

**Recommendation:**
1. Use billing country as the intended commercial eligibility rule, subject to a reliable, independently verified billing-country source.
2. Do not treat `raw_user_meta_data`, a browser form, IP geolocation, or a client-supplied country as proof by itself.
3. Do not use Razorpay's `international` card indicator or card issuer as a substitute for billing country.
4. Confirm a suitable source against the actual Razorpay account/API documentation and a real test response, or define a documented manual verification process.
5. Until reliable verification exists, either use one global price or explicitly accept and label the residual risk of self-declared country pricing. Do not describe the region as verified.
6. Validate country codes against an ISO 3166-1 alpha-2 allowlist.
7. Enforce consistency: derive `pricing_region` on the server from the validated country code; do not accept an independent region value from signup metadata.
8. Make first-time region assignment atomic (conditional update only while both stored fields are null) and verify that exactly one row was updated, to avoid concurrent first-write races.
9. Record the source and timestamp of the region decision so future reviews can distinguish self-declaration from verified billing evidence.

### P2 — Auth trigger trusts inconsistent metadata

**Evidence:** `handle_new_tripbalancing_user()` accepts `meta_region = 'IN'` even if `meta_country` is not `IN`.

**Recommendation:** The trigger should derive region from the validated country value and ignore the supplied `pricing_region` field. If the country is absent or invalid, leave both fields null and require the account setup flow to complete later. This must be coordinated with the pricing eligibility decision above.

### P2 — SECURITY DEFINER trigger has a broad search path

**Evidence:** The live function is owned by `postgres`, uses `SECURITY DEFINER`, and sets `search_path=public`. It writes only to the explicitly qualified `public.user_profiles` table.

**Recommendation:** Keep `SECURITY DEFINER` because the Auth trigger needs to create a profile when a user signs up, but change its search path to an empty path (or a tightly controlled path) and keep all object references schema-qualified. Preserve its owner and trigger attachment. Test a new Auth-user insert and the existing-profile upsert in disposable PostgreSQL before considering a live migration.

### P3 — Leaked-password protection is disabled

Supabase's current security checks report leaked-password protection disabled. Enable the built-in leaked-password protection setting in Authentication password security when ready. This is a dashboard Auth setting, not a SQL migration. Confirm the current plan/feature availability in the dashboard; do not purchase an upgrade.

## 4. Proposed implementation sequence

1. **Business rule:** Billing country is the preferred eligibility criterion, but the authoritative source is not yet confirmed.
2. **Evidence gate:** Confirm a real billing-country field supported by the actual Razorpay account/API or agree a separate manual verification process. Do not substitute the `international` card flag.
3. **Interim launch decision:** Until that evidence gate is satisfied, choose one global price or explicitly accept self-declared country pricing and its abuse risk. A self-declared value must never be labelled verified.
4. **Pricing-region correction:** Once the evidence source and interim policy are settled, implement ISO country validation, server-side region derivation, metadata consistency, atomic first assignment, and source tracking. Keep all prices and currencies server-derived.
5. **Function hardening:** Update only `public.handle_new_tripbalancing_user()` search-path and metadata handling; do not alter `public.rls_auto_enable()` body.
6. **Tests:** Cover conflicting metadata (`US` + `IN`), invalid country codes, self-declared India vs verified billing country, null/OAuth signup, duplicate concurrent first assignment, trigger insert/upsert, and no change to plan entitlements.
7. **Auth setting:** Enable leaked-password protection separately and verify sign-up/password-change behavior, if available without a paid upgrade.
8. **Review:** PR #35 was merged on 2026-12-04. This pricing-region hardening is a separate follow-up and does not imply applying a migration or changing production. No billing-country verification is introduced by accepting a syntactically valid ISO code.

## 5. Explicit non-actions

- No SQL was run against Supabase for this review.
- No Supabase migration was applied.
- No Auth setting was changed.
- No production code, database, or website was modified.
- No paid Supabase branch, project, or other paid resource was created.
- PR #35 was merged on 2026-12-04; this review's proposed pricing-region remediation was not part of that merge.

## 6. Source files reviewed

- `src/lib/supabase.ts` — signup metadata and profile reads/writes.
- `src/components/PremiumUpgradeModal.tsx` — region display and checkout initiation.
- `server.ts` — region read/setup, order creation, and payment verification handlers.
- `STEP5B_ACCOUNT_REGION_PRICING.sql` — region columns, check constraint, and Auth trigger definition.
- Live function definitions and current Supabase security findings were inspected read-only.


## 7. Follow-up implementation note (draft PR)

The follow-up branch `fix/pricing-region-trigger-hardening` implements the limited code-level safeguards proposed above:
- Signup trigger derives `pricing_region` only from a validated ISO 3166-1 alpha-2 `country_code`; it ignores the separate user-editable `pricing_region` metadata.
- The trigger uses `SET search_path = ''` and schema-qualified table references.
- Server-side region setup validates ISO country codes and uses an atomic first-write condition.
- The server derives pricing from the saved country code rather than trusting the stored region field.
- Signup no longer sends a separate `pricing_region` metadata field.
- Disposable PostgreSQL tests cover conflicting metadata, invalid codes, valid India derivation, profile creation/upsert and the empty function search path.

**Important limitation:** This does not verify a person's billing country. It only validates the format and membership of a self-declared country code. Billing-country eligibility remains unresolved until an authoritative source or manual verification process is chosen.
