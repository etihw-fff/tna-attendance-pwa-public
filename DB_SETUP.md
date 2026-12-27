# DB setup

This app uses three DB layers.

```txt
tna-admin
  admin_settings
  admin_sessions
  admin_mfa
  admin_recovery_codes
  admin_login_rate_limits
  admin_audit_logs
  security_events

tna-management
  companies
  company_generation_history
  company_databases
  company_database_cleanups
  company_overtime_policies
  overtime_reconciliation_jobs
  company_write_leases
  hosts
  users
  login_names
  sessions
  login_rate_limits
  passkey_credentials
  passkey_registration_grants
  passkey_consumed_challenges
  internal_api_logs
  security_events
  event_delivery_outbox
  maintenance_state

tna-<generated-db-id>
  attendance_records
  attendance_edit_logs
  export_logs
  monthly_locks
```

## Environment variables

```env
TURSO_ADMIN_DB_URL=libsql://your-admin-db.turso.io
TURSO_ADMIN_DB_AUTH_TOKEN=your-admin-db-token
TURSO_MANAGEMENT_DB_URL=libsql://your-management-db.turso.io
TURSO_MANAGEMENT_DB_AUTH_TOKEN=your-management-db-token
APP_SECRET=replace-with-openssl-rand-base64-48
INTERNAL_API_HMAC_SECRET=replace-with-internal-api-hmac-secret
TURSO_PLATFORM_API_TOKEN=your-turso-platform-api-token
TURSO_ORG_SLUG=your-turso-org-or-user-slug
TURSO_DATABASE_GROUP=default
# TURSO_API_BASE_URL=https://api.turso.tech
APP_SECRET_VERSION=v2
# APP_SECRET_PREVIOUS_JSON={"v1":"old-secret-value"}
TURSO_DB_TOKEN_EXPIRATION=30d
```

`TURSO_API_BASE_URL` is an optional Turso Platform API endpoint override. Leave it unset for the normal `https://api.turso.tech` endpoint; set it only for an intentional alternate/test endpoint.

## Runtime and schema baseline

The repository pins Node.js 24.x (`.nvmrc`, `package.json` engines, and Netlify build configuration). Use the pinned major for development/builds.

Schema updates in this repository change the current schema directly. This project intentionally does not keep old test-database compatibility migrations or request-time DDL. The current SQL files are the source of truth. If a disposable development/test database was created with an older schema, recreate it instead of adding legacy backfill logic.

## Additive passkey schema update for existing environments

The passkey schema adds three tables and their indexes without changing existing table definitions. Back up the intended Management DB, apply `npm run db:apply:management` from the updated code, and verify success before deploying the updated application. The new schema is required even when `PASSKEY_ORIGIN` is unset. Never use reset commands on an existing production DB. See [docs/passkeys.md](./docs/passkeys.md) for deployment and device validation.

## Fresh local reset for test data

```bash
ALLOW_DB_RESET=1 npm run db:reset:admin
ALLOW_DB_RESET=1 npm run db:reset:management
npm run admin:set-password
npm run db:inspect
```

If both DBs are fresh and empty, you can also run:

```bash
ALLOW_DB_RESET=1 npm run db:reset:all
npm run admin:set-password
npm run db:inspect
```

`db:reset:management` and `db:reset:all` read company DB names before dropping management tables and delete those Turso company DBs first. The management reset also drops known retired tables from older development schemas before reapplying the current source-of-truth schema, so a disposable database does not retain obsolete table residue. They intentionally refuse to run unless `ALLOW_DB_RESET=1` is set.

Reset commands are destructive test-data tools. Before dropping admin or management tables, `db:reset:all` verifies the admin DB target, management DB target, company DB mapping read, duplicate removal, and company DB delete target list. Mapping read failure stops the reset instead of treating it as an empty list. Company DB delete failure also stops the reset before the management mapping is removed, so the command can be fixed and retried without silently orphaning mapped company DBs.

The current schema is the source of truth. The application does not run request-time auto-DDL, legacy migration, or backfill for old test databases. When schema changes are introduced during development, recreate the test databases with `ALLOW_DB_RESET=1 npm run db:reset:all` and then set the admin password again.

Schema readiness checks compare the current SQL source-of-truth table and explicit index definitions for admin, management, and company attendance DBs. A successful structural check is cached per DB client for the lifetime of the current server process, so normal requests do not repeat the full table/index definition inspection on every call. A new process or a newly created company DB client performs the check again. Existing test DBs created before the current schema must be recreated; the app intentionally fails fast instead of altering schema during normal requests.

## Production recommendation

Use separate Turso DBs:

```txt
tna-admin
tna-management
tna-<generated-db-id>
```

Do not delete `tna-admin` or `tna-management` after deploying. Company DBs are created when admin or the internal API creates a company.

Run periodic maintenance in production with the bundled Netlify scheduled function `netlify/functions/tna-maintenance.mts`, or manually with:

```bash
npm run db:maintenance
```

The Netlify schedule is `0 * * * *` in UTC, which runs once per hour. Maintenance removes expired/revoked sessions and rate-limit rows, applies the 365-day retention policy to Security/Audit/eligible operation metadata, marks stale internal API processing logs as unknown, retries pending/stale company DB cleanup records, advances pending/stale overtime reconciliation jobs, rotates expiring Company DB tokens, expires stale Company Write Leases, and cleans old Company DB `export_logs` in bounded batches. Attendance records, attendance edit history, monthly-lock history, and historical overtime policy/calculation data are not removed by this retention cleanup.

Maintenance uses a 25,000 ms bounded time budget with a 1,000 ms safety buffer. Each run selects up to 5 company DB cleanup records and up to 5 overtime reconciliation jobs. It checks remaining budget before starting a provider delete or overtime reconciliation chunk and leaves unstarted work in `pending` or stale `processing` state for the next run. Overtime reconciliation processes attendance records in chunks of 100 by default and resumes from `cursor_date` and `cursor_id`.

Company DB deletion is tracked durably in `company_database_cleanups`. A worker must create or confirm the cleanup record and acquire an atomic lease claim before calling the Turso provider delete API. Failed or timed-out items are retryable; provider "not found" responses converge to `completed`.

Admin company deletion claims `delete_state = 'deleting'` with a lease token and reads the current `company_databases` mapping in the same Management DB write transaction. Physical Turso DB deletion is attempted only after that claim succeeds, so a stale pre-claim snapshot cannot delete a database after the company mapping or generation has changed. If the process stops after the claim or after provider deletion, a later retry can reclaim expired `deleting` state or retry `delete_failed`; provider "not found" is treated as converged before Management metadata is removed.
While `delete_state` is `deleting` or `delete_failed`, ordinary company writes and Company ID changes are blocked; only the delete retry lifecycle may reclaim or finish the deletion.

Normal User 4-digit PIN login intentionally has no attempt-count limit, IP lock, rate limit, or progressive failure cooldown. This is a deployment requirement prioritizing immediate attendance recording and accessibility: enforced waiting periods can cause users to postpone or forget time-sensitive attendance entries. The resulting risk of online PIN guessing remains. `login_rate_limits` is shared by normal Host PIN login (account-specific bucket) and authenticated Host sensitive-operation PIN verification (separate session-specific bucket); its short-lived rows expire automatically and are purged by hourly maintenance. `admin_login_rate_limits` is used for Admin login and Admin sensitive-operation verification. These controls are separate security boundaries and do not add throttling to normal User login. No additional table is required for normal Host login throttling.

Overtime policy changes are stored in `company_overtime_policies` as effective-date history. The effective policy resolver is the current-rule source for Admin, Host, User, and attendance calculation. Recalculation work that crosses from the Management DB to a Company DB is tracked in `overtime_reconciliation_jobs` with a policy revision, company generation, and durable cursor checkpoint, so failures or crashes can be retried idempotently from the last saved cursor.

Overtime reconciliation processes bounded chunks instead of all affected attendance rows at once. Each chunk uses one in-memory policy snapshot, updates only unlocked records, stores progress in the Management DB, and leaves newer same-date policy revisions pending if a rule changes while an older revision is processing.

Company ID changes are a single Management DB transaction. Current relational rows such as Hosts, Users, sessions, company DB mapping, overtime policies, and reconciliation jobs follow the `companies.id` rename through `ON UPDATE CASCADE`. The Company DB does not store the public Company ID, so attendance rows, edit logs, exports, and monthly locks do not need a cross-database ID rewrite. The company generation is unchanged by an ordinary Company ID rename, so generation-bound workers continue to target the same physical Company DB safely.

Company ID uniqueness is enforced by the authoritative `companies.id` primary key and the transaction that applies the operation. TNA does not keep a separate Company ID reservation lifecycle.

Monthly locks store the locked period range in `monthly_locks.start_date` and `monthly_locks.end_exclusive`. Locked history uses that persisted range even if the company's closing day changes later. Only unlocking and locking again uses the current closing-day setting.

Operational company changes should go through the app/API business services or the CLI commands that call those services.

Normal in-flight Company DB writes use short-lived `company_write_leases`; lifecycle operations wait for or reject active leases rather than completing a suspend/delete/deactivation/policy change underneath an in-flight write. Bounded maintenance retention of old `export_logs` also acquires a generation-bound Company Write Lease before resolving the Company DB and holds it through the cleanup transaction. That maintenance lease explicitly allows an inactive company so retention cleanup can continue while suspended, but deletion/replacement still serialize against the active lease.

`company_generation_history` is used only when a company is replaced with a new generation under the same public Company ID. It records the old generation and its replacement generation so Complete Delete and generation-bound Security/Audit cleanup can remove the correct historical ownership without reconstructing ownership from timestamps or a distributed Company ID migration log.

Internal API recovery does not infer success from a later matching external state. `internal_api_logs.applied_at` is written in the same Management DB transaction as the business change and is the request-specific durable proof that the operation committed; a stale/unknown operation is automatically marked successful only when that applied checkpoint and a safe postcondition can prove the operation's result.

Company DB auth tokens are provisioned with an expiration (`TURSO_DB_TOKEN_EXPIRATION`, default 30 days, minimum 8 days) and the expiration is stored in `company_databases.token_expires_at`. Maintenance runs hourly and begins rotation seven days before expiry. `token_expires_at` is the authoritative due date; `token_rotation_last_attempt_at` is retained only to order candidates fairly within the bounded maintenance budget. A failed rotation records that last-attempt checkpoint and is naturally retried by a later hourly run. TNA does not persist a separate token-rotation attempt counter, retry-after schedule, last-error field, exponential backoff, or priority-tier state.

The protected Admin `Operations` screen exposes bounded operational state for Company DB cleanup, overtime reconciliation, unknown internal operations, Security/Audit delivery backlog, active write leases, and maintenance status. Company ID changes no longer have a separate recovery state because the rename is atomic inside the Management DB.
