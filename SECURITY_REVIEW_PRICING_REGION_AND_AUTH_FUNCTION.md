# TripBalancing — Pricing Region and SECURITY DEFINER Review

**Mode:** Read-only source audit and proposed remediation  
**Implementation authorization:** Not granted by this document  
**Production database / website:** No changes made  
**Budget:** No paid services or test infrastructure required

## Executive summary

The account pricing region is not currently proven by an independent source. It is derived from user-editable Supabase Auth metadata at registration, or from a country code submitted by the authenticated browser to the account setup endpoint. The server correctly derives the currency and price from the saved profile rather than accepting a browser-supplied amount, and it checks the saved region again during payment verification. However, a user can self-declare an Indian country code and obtain the INR price path. This is a pricing-eligibility weakness, not a payment-signature bypass.

A separate hardening opportunity exists in the Auth user trigger: it is a necessary `SECURITY DEFINER` trigger function, but its `search_path` is set to `public`. Its table reference is already schema-qualified, so it can use an empty search path without changing its business logic.

## 1. Data flow observed

### Registration

`src/lib/supabase.ts` sends `country_code` and `pricing_region` in `supabase.auth.signUp({ options: { data } })`. Those values become `raw_user_meta_data`, which the user can edit through Auth metadata APIs.

The trigger `public.handle_new_tripbalancing_user()` copies these values into `public.user_profiles`. It accepts a supplied `pricing_region` of either `IN` or `INTL` without requiring it to agree with `country_code`. For example, metadata with `country_code = 'US'` and `pricing_region = 'IN'` results in the India pricing region being stored.

### Existing-account setup

`server.ts` exposes authenticated `POST /api/account/pricing-region`. It validates the submitted country code only with the two-letter pattern `^[A-Z]{2}$`, maps `IN` to the India region and every other two-letter value to `INTL`, and saves it if no region is already set.

This is better than accepting a currency or price from the browser, but it is still self-declaration. The one-time lock prevents routine edits after setup; it does not verify that the initial declaration is true. The pattern also accepts non-ISO values such as `ZZ`.

### Pricing and payment

- `GET /api/account/pricing-region` reads the saved profile region.
- `POST /api/create-order` derives INR/USD and the plan amount on the server from that region.
- `POST /api/verify-payment` checks the Razorpay signature, fetches the authoritative order and payment, checks order ownership, currency, and expected amount, then grants entitlements server-side.

These checks are valuable and should be preserved. They do not independently establish that the account qualifies for India pricing.

## 2. Findings and severity

### P1 — Region eligibility is self-asserted

**Evidence:** Sign-up metadata is user-editable; the Auth trigger trusts a valid `pricing_region` even if it conflicts with `country_code`; the account setup endpoint accepts any two-letter country string and maps only `IN` to INR.

**Impact:** A person outside India can potentially select `IN` during signup or initial region setup and receive the lower INR price. This does not allow them to choose an arbitrary amount or bypass Razorpay signature verification.

**Recommendation:**
1. Decide and document the commercial eligibility rule: country of residence, billing country, or another clearly defined criterion.
2. Do not treat `raw_user_meta_data`, a browser form, IP geolocation, or a client-supplied country as proof by itself.
3. Prefer a reliable billing-country signal available from the payment provider, or a documented manual verification process where necessary. Do not assume Razorpay exposes an issuer-country field until confirmed against the actual account/API response.
4. Until a reliable verification source exists, label the field as a self-declared country and explicitly accept the residual pricing-abuse risk, or temporarily use one global price. Do not silently describe the region as verified.
5. Validate country codes against an ISO 3166-1 alpha-2 allowlist.
6. Enforce consistency: derive `pricing_region` on the server from the validated country code; do not accept an independent region value from signup metadata.
7. Make first-time region assignment atomic (conditional update only while both stored fields are null) and verify that exactly one row was updated, to avoid concurrent first-write races.
8. Record the source and timestamp of the region decision so future reviews can distinguish self-declaration from verified billing evidence.

### P2 — Auth trigger trusts inconsistent metadata

**Evidence:** `handle_new_tripbalancing_user()` accepts `meta_region = 'IN'` even if `meta_country` is not `IN`.

**Recommendation:** The trigger should derive region from the validated country value and ignore the supplied `pricing_region` field. If the country is absent or invalid, leave both fields null and require the account setup flow to complete later. This must be coordinated with the region eligibility decision above.

### P2 — SECURITY DEFINER trigger has a broad search path

**Evidence:** The live function is owned by `postgres`, uses `SECURITY DEFINER`, and sets `search_path=public`. It writes only to the explicitly qualified `public.user_profiles` table.

**Recommendation:** Keep `SECURITY DEFINER` because the Auth trigger needs to create a profile when a user signs up, but change its search path to an empty path (or a tightly controlled path) and keep all object references schema-qualified. Preserve its owner and trigger attachment. Test a new Auth-user insert and the existing-profile upsert in disposable PostgreSQL before considering a live migration.

### P3 — Leaked-password protection is disabled

Supabase's current security checks report leaked-password protection disabled. Enable the built-in leaked-password protection setting in Authentication password security when ready. This is a dashboard Auth setting, not a SQL migration. Confirm the current plan/feature availability in the dashboard; do not purchase an upgrade.

## 3. Proposed implementation sequence

1. **Business rule decision:** choose the country eligibility definition and whether self-declaration is acceptable for launch.
2. **Pricing-region correction:** implement ISO country validation, server-side region derivation, metadata consistency, atomic first assignment, and source tracking. Keep all prices and currencies server-derived.
3. **Function hardening:** update only `public.handle_new_tripbalancing_user()` search-path and metadata handling; do not alter `public.rls_auto_enable()` body.
4. **Tests:** cover conflicting metadata (`US` + `IN`), invalid country codes, self-declared India vs verified country, null/OAuth signup, duplicate concurrent first assignment, trigger insert/upsert, and no change to plan entitlements.
5. **Auth setting:** enable leaked-password protection separately and verify sign-up/password-change behavior.
6. **Review:** keep migrations and application changes separate from PR #35 until tests and review are complete. No production migration, PR merge, or deployment is implied.

## 4. Explicit non-actions

- No SQL was run against Supabase for this review.
- No Supabase migration was applied.
- No Auth setting was changed.
- No production code, database, or website was modified.
- No paid Supabase branch, project, or other paid resource was created.
- PR #35 remains open and unmerged.

## 5. Source files reviewed

- `src/lib/supabase.ts` — signup metadata and profile reads/writes.
- `src/components/PremiumUpgradeModal.tsx` — region display and checkout initiation.
- `server.ts` — region read/setup, order creation, and payment verification handlers.
- `STEP5B_ACCOUNT_REGION_PRICING.sql` — region columns, check constraint, and Auth trigger definition.
- Live function definitions and current Supabase security findings were inspected read-only.
