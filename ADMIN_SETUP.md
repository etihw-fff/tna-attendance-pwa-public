# Admin setup

## Admin DB separation

Admin password settings, Admin MFA, Admin sessions, Security Event Log, and Admin audit logs are stored in a dedicated Turso DB.
Use a separate database such as `tna-admin`.

Required environment variables:

```env
TURSO_ADMIN_DB_URL=libsql://your-admin-db.turso.io
TURSO_ADMIN_DB_AUTH_TOKEN=your-admin-db-token
TURSO_MANAGEMENT_DB_URL=libsql://your-management-db.turso.io
TURSO_MANAGEMENT_DB_AUTH_TOKEN=your-management-db-token
APP_SECRET=replace-with-openssl-rand-base64-48
```

Admin password is stored only in `admin_settings` as `admin_password_hash`.
There is no `.env` password fallback. If the admin DB has no password hash, admin login is rejected until you run `npm run admin:set-password`.

Admin MFA is mandatory. On the first successful password authentication, the login screen starts TOTP enrollment and displays one-time Recovery Codes. TOTP secrets are encrypted with the application keyring; Recovery Codes are stored only as keyed hashes and are consumed once. User and Host accounts do not use MFA.

## Apply/reset admin DB

```bash
ALLOW_DB_RESET=1 npm run db:reset:admin
```

or, without dropping existing data:

```bash
npm run db:apply:admin
```

## Store admin password in admin DB

```bash
npm run admin:set-password
```

The command prompts for the new password without echoing it. The accepted length is 15 through 256 characters.
The command must be run in an interactive terminal. Piped stdin and other non-TTY input are rejected so passwords are not echoed, logged, or left in shell history. Passing the password as an argv argument is also rejected.

Changing the Admin password revokes other Admin sessions. `npm run admin:set-password` is an out-of-band credential reset and revokes all existing Admin sessions.

## Admin MFA / recovery

Normal Admin login requires the password plus TOTP after enrollment. A single-use Recovery Code may be used when the authenticator is temporarily unavailable. Recovery Codes are emergency login codes; they do not replace the Password+TOTP confirmation required by sensitive Admin operations.

High-risk Admin operations require the Admin password plus the current TOTP in the same request that performs the operation. There is no shared five-minute Admin reauthentication window. This applies to company hard delete, Admin-side company creation that creates initial Host credentials, company suspend/reactivate, MFA reset, Recovery Code reissue, Host credential/deactivation changes, manual recovery operations, and Admin password change. The Admin `Security` page also provides active-session listing, last-use time, individual revocation, logout of other sessions, Recovery Code reissue, MFA reset, and Security Event viewing.

If the authenticator and Recovery Codes are both unavailable, run the server-side reset command from an interactive terminal:

```bash
npm run admin:reset-mfa
```

The command requires an explicit destructive confirmation and revokes existing Admin sessions. The next successful password login performs MFA enrollment again.

## Important

Do not store Admin credentials, TOTP secrets, or Recovery Codes in `tna-management`. Admin authentication tables are in the dedicated Admin DB. Do not put plaintext secrets into the repository, logs, Patch ZIP, or documentation.

`APP_SECRET` rotationでは旧Versionのcredential / encrypted valueが残る間、対応する旧Secretを`APP_SECRET_PREVIOUS_JSON`へ保持します。削除条件は`OPS_RECOVERY.md`を参照してください。

## Internal API for future parent site

The attendance app exposes only these parent-site server APIs:

- `POST /api/internal/companies`
- `POST /api/internal/companies/validate`
- `POST /api/internal/companies/email-status`
- `POST /api/internal/companies/{companyId}/suspend`
- `POST /api/internal/companies/{companyId}/reactivate`
- `PATCH /api/internal/companies/{companyId}/settings`
- `POST /api/internal/companies/{companyId}/replace/validate`
- `POST /api/internal/companies/{companyId}/replace`

There is no internal delete API. Contract, payment, Stripe, cancellation screens, and parent-site login are outside this app.

Required environment variable:

```env
INTERNAL_API_HMAC_SECRET=replace-with-internal-api-hmac-secret
```

The HMAC signature is the Internal API authentication and request-integrity boundary. Each request must include:

- `X-Request-Id: <unique request id>`
- `X-Timestamp: <unix milliseconds>`
- `X-Signature: v1=<hmac_sha256>`

Write APIs distinguish omitted fields from explicitly invalid values. Omitted optional settings use documented defaults; invalid enum values, invalid times, invalid numbers, empty required fields, too-long strings, and malformed `X-Request-Id` values return 400 instead of being silently normalized.
Internal API JSON uses the canonical camelCase fields shown below. Legacy aliases such as `name`, `email`, `company_generation_id`, and `expectedCompanyGenerationId` are not accepted.

The signature message is:

```text
METHOD + "\n" + pathWithQuery + "\n" + X-Request-Id + "\n" + X-Timestamp + "\n" + rawBody
```

### curl helper

```bash
BASE_URL="http://localhost:3000"
INTERNAL_API_HMAC_SECRET="replace-with-internal-api-hmac-secret"

internal_api() {
  METHOD="$1"
  PATH_VALUE="$2"
  REQUEST_ID="$3"
  BODY="$4"
  TS="$(date +%s)000"
  CANONICAL_METHOD="$(printf '%s' "$METHOD" | tr '[:lower:]' '[:upper:]')"
  SIG="$(printf '%s\n%s\n%s\n%s\n%s' "$CANONICAL_METHOD" "$PATH_VALUE" "$REQUEST_ID" "$TS" "$BODY" | openssl dgst -sha256 -hmac "$INTERNAL_API_HMAC_SECRET" -hex | awk '{print $2}')"
  curl -sS -X "$METHOD" "$BASE_URL$PATH_VALUE" \
    -H "X-Request-Id: $REQUEST_ID" \
    -H "X-Timestamp: $TS" \
    -H "X-Signature: v1=$SIG" \
    -H "Content-Type: application/json" \
    -d "$BODY"
}
```

### Create company

```bash
BODY='{"companyId":"parent-demo-001","companyName":"Parent Demo","billingEmail":"owner@example.com","initialHost":{"displayName":"Owner","loginName":"owner001","pin":"1234"},"settings":{"planCode":"small","closingDay":15,"timeRoundingMinutes":1}}'
internal_api POST "/api/internal/companies" "payment_parent_demo_001" "$BODY"
```

Expected checks:

- `companies.status` is `active`
- `companies.provisioned_by` is `internal_api`
- `companies.created_at` is set
- `company_databases`, `hosts`, and `login_names` are created once
- the created host can login normally
- keep `company.companyGenerationId` from the response and send it as `companyGenerationId` on later write requests

### Suspend company

```bash
BODY='{"companyGenerationId":"company_generation_from_create_response","reason":"payment_failed"}'
internal_api POST "/api/internal/companies/parent-demo-001/suspend" "cancel_parent_demo_001" "$BODY"
```

Expected checks:

- `companies.status` is `inactive`
- `suspended_reason` and `suspended_at` are set
- login with the correct loginName/PIN returns `company_suspended`
- wrong loginName or wrong PIN still returns `invalid_credentials`

### Reactivate company

```bash
BODY='{"companyGenerationId":"company_generation_from_create_response","reason":"payment_restored"}'
internal_api POST "/api/internal/companies/parent-demo-001/reactivate" "reactivate_parent_demo_001" "$BODY"
```

Expected checks:

- `companies.status` is `active`
- `suspended_reason` and `suspended_at` are `NULL`
- the host can login again

### Update settings

```bash
BODY='{"companyGenerationId":"company_generation_from_create_response","companyName":"Parent Demo Updated","settings":{"planCode":"standard","closingDay":20,"timeRoundingMinutes":5}}'
internal_api PATCH "/api/internal/companies/parent-demo-001/settings" "settings_parent_demo_001" "$BODY"
```

Expected checks:

- `plan_code` is `standard`
- company name, closing day, time rounding, and Admin-controlled feature capabilities are updated
- `overtimeStartTime` is not accepted by the existing-company settings endpoint; change overtime rules from Host settings

### Idempotency checks

Send the exact same command twice with the same `X-Request-Id`.
The second request must not execute the operation again. It returns the **stored successful response body from the first request**. For a create operation the first response is HTTP 201 and the replay is HTTP 200; the JSON body keeps the original `status: "succeeded"` and company payload.

Then send the same `X-Request-Id` with a changed body.
The response should be `request_id_conflict`.

### Suspended active-session check

1. Login while the company is `active`.
2. Keep the logged-in screen open.
3. Suspend the company from the internal API or Admin.
4. Existing User/Host sessions are revoked as part of the suspend operation.
5. Try to add, update, or delete an attendance record from the previously open screen.
6. The record must not be saved and the client returns to Login.
7. Reactivating the company does not resurrect pre-suspend sessions; all User/Host actors must log in again.

### Internal API authentication checks

Confirm these are rejected:

- missing `X-Request-Id`
- missing `X-Timestamp`
- missing `X-Signature`
- timestamp outside five minutes
- invalid HMAC signature

### Admin checks

Admin remains a technical and emergency management surface.

- company list/detail still work
- status, suspended reason/date, provisioned source/date are visible
- admin suspend/reactivate uses the same company operation path as internal API
- admin settings changes use the same company settings update path as internal API
- complete deletion remains only a separated danger operation, not the normal contract flow

### Strict validation

Write APIs reject explicitly invalid values instead of silently replacing them with defaults. Omitted fields may use documented defaults, but invalid enum values, invalid times, invalid numbers, empty required strings, and overlong strings return 400-level errors. Known uniqueness and constraint conflicts are converted to meaningful 400/409 responses.

## Authentication/session notes

- User and Host passkeys are optional. Enrollment requires an active session, not administrator approval. Host can revoke User passkeys and Admin can revoke Host passkeys with the existing sensitive-operation verification. See [docs/passkeys.md](./docs/passkeys.md) for enrollment, revocation and deployment. Admin login remains Password + TOTP.

- User/Host authentication uses the HttpOnly `tna_session` cookie. Browser JavaScript does not persist or send the bearer session token.
- Unsafe User/Host requests require the separate CSRF token associated with the session. `/api/auth/me` is the bootstrap endpoint used after reload/PWA restart.
- User/Host sessions have a 30-day absolute lifetime and a 7-day idle timeout. Admin sessions have a 12-hour absolute lifetime and a 30-minute idle timeout.
- Host important operations use an inline PIN verification handoff for the next sensitive request only. The handoff expires after 30 seconds if abandoned and is consumed once. It is required for User PIN reveal/change, Host own PIN change, Company ID change, User creation, and User deactivation.
- User/Host PIN entry controls are masked by default; the UI may offer an explicit show/hide control. Normal Host dashboard/User-list responses do not contain decrypted PIN values.
- User deactivation and Host deactivation are soft lifecycle operations: identity/history rows remain, but sessions/login names/credential material are invalidated. Existing Host deactivation is Admin-only and the final active Host cannot be deactivated.
- Security events and selected operational/audit metadata are retained for 365 days by maintenance. Attendance records, attendance edit history, monthly-lock history, and historical overtime data are not deleted by that retention job.
- TNA business date/time semantics are fixed to `Asia/Tokyo`, including current date/period, attendance default/current clock time, future-date validation, policy effective dates, and business timestamp display.

## Operational notes

- Normal User 4-digit PIN login intentionally has no attempt-count limit, IP lock, rate limit, or progressive failure cooldown. This is a deployment requirement prioritizing immediate attendance recording and accessibility: enforced waiting periods can cause users to postpone or forget time-sensitive attendance entries. The resulting risk of online PIN guessing remains.
- Normal Host PIN login uses an account-specific bucket (company generation and Host ID), with a maximum of 20 attempts per 60-second window and a short progressive cooldown after more than six failures. It does not lock User accounts or impose IP-based restrictions. Successful Host login clears failure/cooldown state but retains the current window's attempt count.
- `login_rate_limits` is used for normal Host login, authenticated Host sensitive-operation PIN verification and cleanup of expired rate-limit rows. `admin_login_rate_limits` is used for Admin login and Admin sensitive-operation verification.
- Admin/Host-sensitive throttling uses separate buckets from normal Host login. User login remains unrestricted. Host-only throttling can temporarily delay legitimate Host login and can expose the existence of a Host account through a throttling response.
- Netlify scheduled maintenance is `0 * * * *` in UTC and runs hourly. Each run uses a 25,000 ms budget with a 1,000 ms safety buffer. Company DB cleanup remains bounded, overtime reconciliation advances through multiple bounded chunks while budget remains, expiring Company DB tokens are selected fairly by the oldest attempt checkpoint, and unfinished work is left for a later run.
- Residual company DB deletion work is tracked in `company_database_cleanups` and retried by maintenance.
- Cleanup retry is lease based. A worker must hold the cleanup claim before calling the provider delete API, and stale claims can be reclaimed by a later maintenance run.
- Admin company deletion first claims `delete_state = deleting` with a lease token and reads the current Company DB mapping in the same Management DB write transaction. If the company mapping or generation changed before that claim, the stale operation cannot proceed. Expired `deleting` claims and `delete_failed` rows are retryable; provider "not found" responses converge before Management metadata is removed.
- While `delete_state` is `deleting` or `delete_failed`, ordinary company writes and Company ID changes are blocked; only the delete retry lifecycle may reclaim or finish the deletion.
- User removal from the host screen is logical deactivation. Past attendance, summaries, and CSV output keep the inactive user identity.
- Overtime settings are stored in `company_overtime_policies` with an effective date and revision. The attendance date determines which overtime rule is used.
- Overtime current settings and future scheduled settings are separate. Future policy rows do not change today's current value until their effective date arrives.
- Overtime current settings shown to Admin, Host, and User come from the same effective-date resolver used by attendance calculation. `companies.overtime_enabled` is only the Admin-controlled capability flag; `company_overtime_policies` is the sole persisted source for date-effective overtime rule state and start time.
- Overtime reconciliation across the management DB and company DB is tracked in `overtime_reconciliation_jobs` and retried by maintenance if a company DB recalculation fails. Jobs store `policy_revision`, `cursor_date`, and `cursor_id`; maintenance processes bounded chunks of 100 attendance records by default and resumes from the saved cursor.
- Company ID changes run in one Management DB transaction. Overtime policies and reconciliation jobs follow the rename through `ON UPDATE CASCADE`; their generation, revision, and cursor state stay attached to the same company generation and physical Company DB.
- Admin/plan capability changes do not rewrite `company_overtime_policies`. Disabling the overtime capability blocks Host overtime configuration and makes overtime ineffective while disabled; re-enabling it resumes the date-effective Host policy without destroying policy history or future schedules.
- Locked monthly ranges are read from persisted lock `start_date` and `end_exclusive`, not recalculated from the current closing day.
- Browser zoom is not capped by the PWA viewport metadata.

## CLI scripts

The normal company operation scripts use the same business services as the application where possible:

- `npm run db:set-company-plan`
- `npm run db:set-closing-day`
- `npm run db:set-billing-email`

These paths share validation, company/generation guards, plan checks, and cache invalidation with the app/API code. Effective-date overtime policies remain Host-owned and are not rewritten by Admin plan/capability changes.
