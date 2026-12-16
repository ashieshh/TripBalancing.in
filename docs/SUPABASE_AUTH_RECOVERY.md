# Supabase Auth recovery checklist

This document is an operational reference for rebuilding TripBalancing authentication configuration after a Supabase project loss or migration. It is not an Auth-user backup and does not contain credentials or personal data.

## Current known facts

- Supabase project: `cjaayollsctcpfkcvceh` (production).
- Email confirmation was confirmed enabled during the December 2026 review.
- Leaked-password protection is currently unavailable on the project's Free plan; the dashboard rejected enabling it because the feature requires Pro or above.
- The scheduled encrypted database dump excludes Supabase-managed `auth` and `storage` schemas. It does not back up Auth users, password hashes, identities, sessions, MFA factors, or Auth dashboard configuration.
- Do not treat database dump success as proof that Auth can be restored.

Re-check these facts in the Supabase Dashboard before a recovery. Settings can change.

## Configuration inventory — record values in a secure operations vault

Do not commit secrets, SMTP credentials, OAuth client secrets, signing keys, user exports, or recovery codes to this repository. Record the non-secret settings here only if they are stable and safe to publish; otherwise keep the entire inventory in the restricted operations vault.

### Project URLs and redirects

- [ ] Project URL / API endpoint recorded.
- [ ] Site URL recorded.
- [ ] All allowed redirect URLs recorded exactly, including production and any intentionally supported preview/development URLs.
- [ ] Custom auth domain, if configured, and its DNS/TLS ownership documented.

### Sign-up and identity

- [ ] Email sign-up enabled/disabled state recorded.
- [ ] Email confirmation requirement recorded (last confirmed enabled).
- [ ] Phone sign-up and phone confirmation state recorded, if used.
- [ ] Anonymous sign-in state recorded, if used.
- [ ] Configured identity providers listed (for example, Google); provider enablement and callback URLs recorded.
- [ ] OAuth client IDs and secrets stored only in the secrets manager; never in this repository.
- [ ] Identity linking/unlinking behavior reviewed and documented.

### Email delivery and templates

- [ ] SMTP provider, sender name, sender address, and delivery configuration documented.
- [ ] SMTP password/API key stored only in the secrets manager.
- [ ] Confirmation, invite, magic-link, password-reset, and email-change templates exported or copied to the secure operations vault.
- [ ] Template URLs and redirect behavior tested after recovery.
- [ ] Email provider DNS records (SPF, DKIM, and DMARC) documented separately.

### Security and session policy

- [ ] Minimum password length and password complexity settings recorded.
- [ ] Leaked-password protection status recorded. On the current Free plan it could not be enabled; do not claim this control is active.
- [ ] MFA policy and supported factor types recorded.
- [ ] JWT expiry and refresh-token/session settings recorded.
- [ ] Rate limits and abuse-protection settings recorded.
- [ ] CAPTCHA configuration recorded, if used; keep CAPTCHA secrets outside the repository.
- [ ] Any custom access-token/JWT hooks and their dependencies documented.

### User and identity recovery

- [ ] Record the current Auth user count periodically as a non-sensitive inventory metric.
- [ ] If a user export is required, use a controlled, authorized administrative process and store the export encrypted with tightly restricted access and a defined deletion date.
- [ ] Never export or copy password hashes into GitHub Actions artifacts or this repository.
- [ ] Plan for users to reset passwords or re-authenticate if password credentials cannot be migrated safely.
- [ ] Document how to handle OAuth identities and account linking; do not assume that importing application profile rows recreates Auth identities.
- [ ] Do not copy active sessions or refresh tokens into a recovery project.

## Recovery sequence

1. Create a separate recovery Supabase project. Never test restoration over production.
2. Recreate and verify project URL, site URL, redirect allow-list, providers, email/SMTP settings, templates, and security policies using the secure configuration inventory.
3. Restore the application database using the encrypted database backup runbook in [SUPABASE_BACKUPS.md](./SUPABASE_BACKUPS.md). The database dump does not restore Auth or Storage.
4. Restore Auth users only through a supported, reviewed Supabase migration/export process. Confirm current Supabase documentation and test with a small, authorized sample first. Do not manually write to Supabase-managed Auth tables.
5. Expect that users may need password resets and fresh sign-ins. Do not restore old sessions or refresh tokens.
6. Restore Storage objects separately if the application begins using Supabase Storage.
7. Reconfigure Edge Functions, project secrets, integrations, and other dashboard-managed settings separately.
8. Verify email confirmation, sign-in, sign-out, password reset, OAuth callback, redirect allow-list, MFA (if enabled), RLS-protected application access, and account recovery.
9. Record the test date, recovery project, test outcomes, and any gaps. Do not call recovery tested until a complete isolated recovery drill succeeds.

## Operational guardrails

- This checklist is documentation only; it does not change production Auth settings or export user data.
- Never put database URLs, service-role/secret keys, JWT signing secrets, SMTP credentials, OAuth secrets, user lists, password hashes, MFA secrets, or recovery codes in Git.
- Keep the database-backup encryption passphrase separate from the encrypted backup artifact.
- Revisit the checklist after any Auth configuration change and at least quarterly.
- Supabase-managed Auth and Storage data require a separate recovery plan from the PostgreSQL application dump.

## Official references

- [Supabase Auth overview](https://supabase.com/docs/guides/auth)
- [Supabase Auth user management](https://supabase.com/docs/guides/auth/managing-user-data)
- [Supabase CLI database dump](https://supabase.com/docs/reference/cli/supabase-db-dump)
- [Supabase backup and restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
