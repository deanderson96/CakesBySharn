# Day-to-day operation and recovery

## Monitoring and email

GitHub Actions checks the public website, login page and API preflight twice daily (07:17 and 19:17 UTC) and at release. Check Actions notification settings for failed runs. These requests do not place orders or send email. A green check cannot establish inbox delivery or guarantee continuous uptime. Keep the public contact email available if the order service is unavailable. If Supabase pauses, restore the project from its dashboard, then verify the pages and API.

The admin listing flags failed emails and attempts pending for more than five minutes **on that page**. Open the record and select **Check email delivery**. If the provider key can only send mail, use the Resend dashboard to check delivery. Keep that key restricted. An accepted request is distinct from delivery to the receiving mail server. A bounce needs a verified contact address. Confirm uncertain sends in the provider history before taking any further action. Never mass-replay old notifications.

Transient failures get up to three attempts per message with the same provider key. A lost response may mean the provider accepted the email. In that case the attempt remains pending. An administrator may retry a definite failure or a missing notification when the record is still eligible. Resolve uncertain attempts by matching the provider event to its audit row through a reviewed repair. Do not delete the audit row to force another send.

Optional internal new-enquiry alerts use the server-side `ENQUIRY_ALERT_TO` Supabase secret. Leave it unset to avoid additional emails. If enabled, use an approved bakery inbox, confirm its owner and check provider limits first. Staff alerts contain a reference and admin link only. Protect admin mailboxes with MFA and unique passwords. The application retains its password and magic-link sign-in paths. Enforcing MFA inside the application requires enrolled accounts, tested recovery and consistent checks in Auth, the functions and database.

## Encrypted application backups

The script is opt-in. It does not schedule itself or export records through GitHub. Use a trusted private computer, a database client compatible with the server, Bash and GnuPG. Select a restricted private backup destination with an independent copy and retention policy. Keep keys, database access and archives outside this repository.

1. Use a database login authorised to read every relevant row. Use a direct or session-pooler connection. Set `PGHOST`, `PGPORT`, `PGUSER` and `PGSSLROOTCERT` to the values from the project and its trusted CA. Use a protected `.pgpass` or `PGPASSFILE` with mode 0600. The script forces full certificate verification. Keep credentials out of shell history and Git.
2. Import a verified public encryption key on that computer. Set `BACKUP_RECIPIENT` to the complete fingerprint and `BACKUP_DIR` to an existing private directory outside the checkout. Keep the matching private decryption key and recovery material separately.
3. Run `bash scripts/backup.sh`. Confirm a new encrypted archive and independent offsite copy. Once verified, use a private OS scheduler to run daily and alert on failures or stale copies. A daily schedule can lose up to a day of changes.
4. On an isolated recovery machine, decrypt to a pipe and inspect with `gpg --decrypt "$ARCHIVE" | pg_restore --list`. Rehearse a full restore in a disposable, access-controlled Supabase-compatible environment with outbound emails and scheduled tasks disabled. Check roles, grants, schema dependencies, identity references, counts, order totals, accounting and owner/operator access. Record the date, recovery time and result privately. Repeat after significant changes. Never restore a test into production.

The dump covers the public, accounting and audit schemas. It excludes managed Auth identities, storage objects, platform configuration, scheduler setup and secrets. Keep separate recovery plans for those dependencies, including how to remap admin IDs and redeploy the Edge Functions. No production recovery is established by the synthetic encryption test.

## Pending database guard

`docs/pending/guard_order_approval.sql` stays outside automatic migrations. It adds positive-price constraints and a transaction-level check on archived records. The live website and Edge Functions have their own checks. Direct database calls are a separate boundary until the proposed guard is installed.

After a verified backup and restore rehearsal, test this SQL against the current staging schema, refresh migration history, check for historic zero totals, then promote it to a new timestamped migration. Review locks, grants, row-level security, scheduled processing and Supabase advisors. Stop on a failed precondition. Do not rewrite existing records to make the check pass. A timestamp correction to the previous migration matches the original hosted SQL. Do not replay it.

## Release rollback

Use the previous tested Git revision for site rollback. Keep the compatible backend in place while the browser change rolls back. If reverting functions, restore their entrypoints and matching shared dependencies together, keeping JWT verification enabled for management and public submission configured as before. Avoid resending mail. Recheck the two API preflights, public pages and private login.
