# Supabase database backups

This repository can create a weekly encrypted logical backup of the TripBalancing database using GitHub Actions.

## Required GitHub Actions secrets

In the private GitHub repository, open **Settings → Secrets and variables → Actions → New repository secret** and add:

- `SUPABASE_DB_URL`: the Supabase Postgres connection string. Prefer the Session Pooler connection string if the runner cannot reach the direct IPv6 endpoint. Treat it as a password.
- `BACKUP_ENCRYPTION_PASSPHRASE`: a long, unique backup encryption passphrase. Generate and keep it in a password manager. Do not put it in the repository or send it in chat.

Do not use a Supabase service-role/API key as the database password. The connection string is available from the Supabase project's **Connect** panel.

## Schedule and retention

- Runs every Monday at 02:17 UTC, or manually from **Actions → Scheduled Supabase Database Backup → Run workflow**.
- The workflow exports custom roles, schema, and application database data; encrypts the archive with AES-256-CBC using PBKDF2; then uploads only the encrypted archive and checksum as a GitHub Actions artifact.
- Artifacts are retained for 30 days. Download important backups and keep a second copy in secure storage if longer retention is required.
- GitHub Actions artifact retention and storage quotas apply. This is not a permanent backup service.

## Important scope limitations

Supabase CLI database dumps intentionally exclude Supabase-managed schemas, including `auth` and `storage`, and extension-created schemas. This backup therefore does **not** contain Auth users/password hashes, Storage file objects, Edge Functions, Auth/provider settings, project secrets, or other dashboard configuration. Storage file objects need a separate export. Do not describe this workflow as a complete project disaster-recovery backup.

The encrypted archive is sensitive. Anyone with the passphrase can read the exported application data. Keep the passphrase separate from GitHub and retain it securely.

## Restore outline

Restore only into a separate, newly created recovery project first—never directly over production during a test.

1. Download the encrypted artifact from the successful workflow run.
2. Verify its checksum using the accompanying `backup-sha256.txt`.
3. Decrypt with the same passphrase:
   ```sh
   openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 \
     -pass env:BACKUP_ENCRYPTION_PASSPHRASE \
     -in tripbalancing-db-backup-<timestamp>.tar.gz.enc \
     -out tripbalancing-db-backup.tar.gz
   tar -xzf tripbalancing-db-backup.tar.gz
   ```
4. Follow Supabase's current [CLI backup and restore guide](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) to restore roles, schema, and data into the recovery project. Review default privileges and extensions before restoring.
5. Separately restore Storage objects and reconfigure Auth settings, Edge Functions, secrets, and integrations as needed.
6. Verify table counts, key application flows, RLS, grants, and application connectivity in the recovery project.

A successful export is not proof of recoverability. The first restore drill must be performed and verified before calling the backup process tested.
