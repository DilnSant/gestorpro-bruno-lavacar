# Provisioning and data-migration runbook

This runbook prepares existing accounts and data for the Bruno Lava Car Supabase
project. It does not authorize a production migration or deployment. Use a
sanitized staging copy and a tested backup before any write operation.

## Safety rules

- Never place database URLs, Supabase secret keys, invitation links, emails, or
  personal data in Git, Vite variables, tickets, terminal transcripts, or
  migration reports.
- Keep `SUPABASE_SECRET_KEY`/`SUPABASE_SERVICE_ROLE_KEY` server-side. The
  browser receives only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
- Disable public sign-ups before provisioning. Do not reuse legacy Argon2 hashes
  or fixed/shared passwords.
- Do not apply `supabase/schema_bruno_lavacar.sql` to an existing populated
  project as an upgrade. It is a bootstrap; review a versioned migration against
  the target schema and take a verified backup first.
- The scripts in this repository do not copy business rows into Supabase.
  `migrate-users-to-supabase-auth.ts` audits source rows and prepares/upserts
  profiles only after the business data and company IDs are already present.
  Use a separately reviewed, transactional import for business data; do not
  assume a raw dump can be restored across the legacy and Supabase schemas.

## 1. Prepare staging and backup

1. Create a sanitized staging project and a sanitized copy of the legacy
   PostgreSQL database. Do not use production credentials for local tests.
2. Take a database backup and restore it into an isolated environment. Verify
   the restore before proceeding.
3. Apply the reviewed schema migration to staging using the approved database
   workflow. Import companies and business tables in dependency order while
   preserving every existing primary key, `company_id`, document number,
   relationship, and integer-cent amount.
4. Do not import `User.password` or legacy `Upload.data` into Auth or ordinary
   business tables. The upload bytes use the separate private-Storage transfer
   process in [Task 8](../superpowers/plans/2026-12-07-supabase-auth-data-migration.md).
5. Keep historical `ServiceOrder.created_by_id` as `NULL`; the legacy system
   does not provide verified authorship. Never assign old orders to the first
   administrator or to a staff member.

## 2. Provision and verify Auth identities

1. Disable public account creation in Supabase Auth.
2. Invite each known owner and employee through the Supabase Dashboard or a
   trusted server-side `auth.admin.inviteUserByEmail` workflow. Set the
   redirect URL to the approved application URL.
3. Require each recipient to complete the invitation and set a unique password.
   For any account created outside invitation, send the official password-reset
   flow before granting application access. Never copy or attempt to reuse the
   legacy password hash.
4. Verify the invitee's identity out of band and confirm the Auth account's
   email is verified. Do not use `user_metadata` as proof of role or identity.
5. Designate the single approved platform administrator through the documented
   administrative process. Include that verified email in
   `APPROVED_PLATFORM_ADMIN_EMAIL` only for the protected migration command.
6. Add a legacy employee ID to `APPROVED_STAFF_LEGACY_USER_IDS` only after the
   person is explicitly provisioned for staff access. Staff rows without this
   approval are rejected by the mapper.

## 3. Run a read-only readiness audit

Run the script from the repository root in an environment that can reach the
sanitized source and staging project. Supply these variables through a protected
secret manager or a short-lived shell environment; do not paste their values in
the repository:

- `LEGACY_DATABASE_URL`
- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY` (or the legacy server-only
  `SUPABASE_SERVICE_ROLE_KEY`/`SUPABASE_SECRET_KEYS`)
- `APPROVED_PLATFORM_ADMIN_EMAIL`
- `APPROVED_STAFF_LEGACY_USER_IDS` (comma-separated legacy user IDs; optional)

```bash
node --experimental-strip-types scripts/migrate-users-to-supabase-auth.ts --batch-size=50
```

Default mode is dry-run. It emits aggregate counts only, including per-table
counts, relationship-integrity checks, verified/missing/invalid upload
checksums, mapped profile-role counts, missing target company IDs, profile
conflicts, and rejected-account reasons. It does not print emails, names,
record IDs, file bytes, URLs, or key values.

Resolve every rejected account and every non-zero integrity/checksum count
before applying. Common reasons include an unverified/missing/ambiguous Auth
identity, a platform-admin identity not approved by the operator, a staff user
not explicitly provisioned, a missing company ID, and a conflicting existing
profile. The script deliberately fails closed rather than guessing.

## 4. Apply profile mappings in sanitized staging

Only after verifying the staging backup and reviewing a clean dry-run report,
set the following guard variables and run:

```bash
MIGRATION_ENVIRONMENT=sanitized \
MIGRATION_BACKUP_VERIFIED=true \
node --experimental-strip-types scripts/migrate-users-to-supabase-auth.ts --batch-size=50 --apply
```

`--apply` refuses any environment other than `sanitized` and requires the
verified-backup flag. It only upserts `public.profiles` by the verified Auth
user ID, in bounded batches. Re-running is idempotent. It does not create Auth
users, copy business tables, change passwords, or migrate Storage objects.

After applying, verify the expected profile totals and the access matrix for
`platform_admin`, `company_admin`, and `staff` in staging. Confirm that tenant
IDs match the source, historical order authorship remains `NULL`, and the
application cannot read another tenant's rows or files.

## 5. Production gate and rollback

Production migration remains blocked until all of these are recorded and
approved:

- A verified production backup and tested restore.
- A reviewed, schema-compatible business-data import with matching table
  counts, foreign keys, profile identities, and upload checksums.
- Passing Supabase PostgreSQL/pgTAP tests and the full role/tenant matrix in
  staging.
- A successful Vercel Preview smoke test with real test accounts and private
  Storage.
- An approved maintenance window, monitoring plan, and rollback owner.

Do not disable Express until cutover and the observation window are explicitly
approved. Because the legacy Express authorization cannot enforce staff
authorship limits, rollback must first block staff access there; otherwise
rollback means suspending the affected access, not reopening the legacy path.
