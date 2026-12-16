# Supabase Auth recovery checklist

This document is a recovery reference for the TripBalancing Supabase project. It is documentation only: it does not change production Auth settings, export user records, or store credentials.

- Project: `TripBalancing`
- Project reference: `cjaayollsctcpfkcvceh`
- Region: `ap-south-1`
- Dashboard: https://supabase.com/dashboard/project/cjaayollsctcpfkcvceh/auth/users

## Important: current database backup limitation

The scheduled GitHub Actions workflow documented in [SUPABASE_BACKUPS.md](./SUPABASE_BACKUPS.md) uses `supabase db dump`. The Supabase CLI intentionally excludes managed schemas such as `auth` and `storage`.

Therefore, the existing encrypted artifact is **not** an Auth-user backup. It does not contain Auth users, password hashes, identities, sessions, refresh tokens, MFA records, Auth provider configuration, or project-level Auth settings. Do not treat it as a complete Supabase disaster-recovery backup.

Supabase documentation:
- [CLI database dump reference](https://supabase.com/docs/reference/cli/supabase-db-dump)
- [Backup and restore using the CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
- [Supabase Auth user management](https://supabase.com/docs/guides/auth/managing-user-data)

## Known current settings

These are facts confirmed during the December 16, 2026 review. Recheck them in the dashboard before a real recovery because settings can change.

- [x] Email confirmation is enabled (confirmed by project owner).
- [x] Leaked-password protection is disabled. The dashboard rejected enabling it because HaveIBeenPwned integration requires a Supabase Pro plan or higher.
- [ ] Site URL and all additional redirect URLs: record the exact values from **Authentication → URL Configuration**.
- [ ] Enabled sign-in methods/providers: record which providers are enabled from **Authentication → Sign In / Providers**.
- [ ] SMTP/email delivery configuration: record the provider and non-secret settings from **Project Settings → Authentication/SMTP** or the current dashboard location. Do not copy SMTP passwords or API keys into this repository.
- [ ] JWT expiry and session settings: record the current values from the Auth settings pages.
- [ ] MFA policy and enabled factor types: record the current policy from **Authentication → Multi-Factor Authentication**.
- [ ] Any CAPTCHA, rate-limit, abuse-protection, or custom SMTP settings: record enabled/disabled state and safe non-secret configuration.
- [ ] OAuth provider console redirect/callback URLs: record provider names and callback URLs, but never client secrets.
- [ ] Auth-related custom domains and DNS dependencies, if configured.

The checkboxes left open are intentionally not guessed. Complete them by reviewing the live dashboard. Do not paste secrets, private keys, access tokens, database passwords, or user personal data into this document.

## User-account recovery considerations

A database dump from the current scheduled workflow does not include Auth accounts. Supabase's Auth documentation describes querying `auth.users` and `auth.identities` for user export, but a user export contains sensitive personal data and must be handled separately with restricted access and encryption.

If a future recovery or migration requires preserving user accounts:

1. Review the current Supabase-supported migration/export method for the project and the destination's Auth version.
2. Decide explicitly whether preserving password hashes is required and supported for the chosen recovery path. Do not assume a normal `supabase db dump` includes them.
3. Export only the minimum necessary Auth data, protect it with encryption, keep the key separate, and restrict access.
4. Never commit raw Auth exports, password hashes, MFA secrets, refresh tokens, or user lists to GitHub.
5. Plan for users to re-authenticate if JWT signing configuration changes; existing sessions/tokens may not remain valid after migration.
6. Validate sign-in, email confirmation, password reset, OAuth callbacks, and MFA in a separate recovery environment before any production cutover.

Do not run manual SQL exports of Auth users as part of the routine backup workflow without a separate review and explicit approval.

## Recovery runbook checklist

Before rebuilding or migrating the project:

- [ ] Confirm the latest encrypted database artifact exists and has been downloaded to secure storage.
- [ ] Verify the artifact checksum and decrypt it using the separately stored backup passphrase.
- [ ] Create or designate a separate recovery project; never use production for a restore drill.
- [ ] Restore database roles, schema, and application data using the current official Supabase guide.
- [ ] Reconfigure Auth URL settings, providers, SMTP, JWT/session settings, abuse protection, and MFA policy using the values recorded above.
- [ ] Reconfigure provider-console callback URLs and DNS where needed.
- [ ] Restore Auth users only through a separately approved, supported process.
- [ ] Restore Storage objects separately if the project begins using Supabase Storage.
- [ ] Re-deploy Edge Functions and reconfigure secrets/integrations separately.
- [ ] Test signup, email confirmation, login, logout, password reset, OAuth, and MFA as applicable.
- [ ] Verify application access, RLS, grants, and key user journeys.
- [ ] Document the test date, recovery project, issues, and outcome without recording secrets or personal user data.

## Security notes

- Keep database connection strings, Supabase secret/service-role keys, OAuth client secrets, SMTP credentials, JWT signing secrets, and backup passphrases out of source control and chat.
- Use GitHub Actions secrets or an appropriate secret manager for automation credentials.
- Keep the backup encryption passphrase separate from the encrypted artifact.
- The current Supabase Free plan does not provide the leaked-password protection option shown in the dashboard; do not weaken other authentication controls to compensate.
- This checklist is not proof that Auth accounts can currently be restored. A separate recovery drill is still required.
