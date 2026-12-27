PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY,
  generation_id TEXT NOT NULL DEFAULT ('company_generation_' || lower(hex(randomblob(16)))),
  name TEXT NOT NULL,
  billing_email TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  plan_code TEXT NOT NULL DEFAULT 'small' CHECK (plan_code IN ('small', 'standard', 'enterprise')),
  closing_day_enabled INTEGER NOT NULL DEFAULT 1 CHECK (closing_day_enabled IN (0, 1)),
  closing_day INTEGER CHECK (closing_day IS NULL OR (closing_day >= 1 AND closing_day <= 30)),
  time_rounding_enabled INTEGER NOT NULL DEFAULT 0 CHECK (time_rounding_enabled IN (0, 1)),
  time_rounding_minutes INTEGER NOT NULL DEFAULT 1 CHECK (time_rounding_minutes >= 1 AND time_rounding_minutes <= 60),
  break_input_mode TEXT NOT NULL DEFAULT 'manual' CHECK (break_input_mode IN ('manual', 'select', 'both')),
  break_preset_minutes TEXT NOT NULL DEFAULT '0,15,30,45,60,90,120',
  overtime_enabled INTEGER NOT NULL DEFAULT 0 CHECK (overtime_enabled IN (0, 1)),
  suspended_reason TEXT,
  suspended_at INTEGER,
  delete_state TEXT CHECK (delete_state IS NULL OR delete_state IN ('deleting', 'delete_failed')),
  delete_claim_token TEXT,
  delete_claim_expires_at INTEGER,
  provisioned_by TEXT NOT NULL DEFAULT 'admin',
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_companies_generation_id ON companies(generation_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_companies_billing_email ON companies(billing_email) WHERE billing_email IS NOT NULL AND billing_email != '';
CREATE INDEX IF NOT EXISTS idx_companies_delete_claim ON companies(delete_state, delete_claim_expires_at);

CREATE TABLE IF NOT EXISTS company_generation_history (
  generation_id TEXT PRIMARY KEY,
  replacement_generation_id TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_company_generation_history_replacement ON company_generation_history(replacement_generation_id);

CREATE TABLE IF NOT EXISTS company_databases (
  company_id TEXT PRIMARY KEY REFERENCES companies(id) ON UPDATE CASCADE ON DELETE CASCADE,
  db_name TEXT NOT NULL,
  db_url TEXT NOT NULL,
  db_auth_token_sealed TEXT,
  token_expires_at INTEGER,
  token_rotation_last_attempt_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_company_databases_db_name ON company_databases(db_name);

CREATE TABLE IF NOT EXISTS company_database_cleanups (
  id TEXT PRIMARY KEY,
  company_id TEXT,
  company_generation_id TEXT,
  operation TEXT NOT NULL,
  db_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  claim_token TEXT,
  claim_expires_at INTEGER,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  completed_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_company_database_cleanups_operation_db_name ON company_database_cleanups(operation, db_name);
CREATE INDEX IF NOT EXISTS idx_company_database_cleanups_status ON company_database_cleanups(status, updated_at);
CREATE INDEX IF NOT EXISTS idx_company_database_cleanups_claim ON company_database_cleanups(status, claim_expires_at);
CREATE INDEX IF NOT EXISTS idx_company_database_cleanups_generation ON company_database_cleanups(company_generation_id, created_at);

CREATE TABLE IF NOT EXISTS hosts (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON UPDATE CASCADE ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  display_name_key TEXT NOT NULL,
  login_name TEXT NOT NULL,
  pin_hash TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX IF NOT EXISTS idx_hosts_company_id ON hosts(company_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_hosts_active_company_display_name_key ON hosts(company_id, display_name_key) WHERE is_active = 1;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON UPDATE CASCADE ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  display_name_key TEXT NOT NULL,
  login_name TEXT NOT NULL,
  pin_hash TEXT,
  pin_sealed TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_active_company_display_name_key ON users(company_id, display_name_key) WHERE is_active = 1;
CREATE INDEX IF NOT EXISTS idx_users_company_active ON users(company_id, is_active);

CREATE TABLE IF NOT EXISTS company_overtime_policies (
  company_id TEXT NOT NULL REFERENCES companies(id) ON UPDATE CASCADE ON DELETE CASCADE,
  effective_from TEXT NOT NULL CHECK (effective_from GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  overtime_enabled INTEGER NOT NULL DEFAULT 0 CHECK (overtime_enabled IN (0, 1)),
  overtime_start_time TEXT NOT NULL DEFAULT '22:00' CHECK (overtime_start_time GLOB '[0-9][0-9]:[0-9][0-9]'),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  PRIMARY KEY (company_id, effective_from)
);

CREATE TABLE IF NOT EXISTS overtime_reconciliation_jobs (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON UPDATE CASCADE ON DELETE CASCADE,
  company_generation_id TEXT NOT NULL,
  effective_from TEXT NOT NULL CHECK (effective_from GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  status TEXT NOT NULL CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  claim_token TEXT,
  claim_expires_at INTEGER,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  policy_revision INTEGER NOT NULL DEFAULT 1 CHECK (policy_revision >= 1),
  cursor_date TEXT CHECK (cursor_date IS NULL OR cursor_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  cursor_id TEXT,
  updated_record_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  completed_at INTEGER,
  UNIQUE(company_id, effective_from)
);
CREATE INDEX IF NOT EXISTS idx_overtime_reconciliation_jobs_status ON overtime_reconciliation_jobs(status, updated_at);
CREATE INDEX IF NOT EXISTS idx_overtime_reconciliation_jobs_claim ON overtime_reconciliation_jobs(status, claim_expires_at);

CREATE TABLE IF NOT EXISTS login_names (
  login_key TEXT PRIMARY KEY,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('host', 'user')),
  actor_id TEXT NOT NULL,
  company_id TEXT NOT NULL REFERENCES companies(id) ON UPDATE CASCADE ON DELETE CASCADE,
  UNIQUE(actor_type, actor_id)
);
CREATE INDEX IF NOT EXISTS idx_login_names_company_id ON login_names(company_id);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON UPDATE CASCADE ON DELETE CASCADE,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('host', 'user')),
  actor_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  csrf_token_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  reauthenticated_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  last_seen_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX IF NOT EXISTS idx_sessions_actor ON sessions(actor_type, actor_id);
CREATE INDEX IF NOT EXISTS idx_sessions_company_id ON sessions(company_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS login_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  attempt_count INTEGER NOT NULL,
  failure_count INTEGER NOT NULL DEFAULT 0,
  cooldown_until INTEGER,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_rate_limits_expires_at ON login_rate_limits(expires_at);

CREATE TABLE IF NOT EXISTS passkey_credentials (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON UPDATE CASCADE ON DELETE CASCADE,
  company_generation_id TEXT NOT NULL,
  host_id TEXT REFERENCES hosts(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  user_handle TEXT NOT NULL,
  public_key TEXT NOT NULL,
  counter INTEGER NOT NULL DEFAULT 0 CHECK (counter >= 0),
  created_at INTEGER NOT NULL,
  last_used_at INTEGER,
  CHECK ((host_id IS NULL) != (user_id IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_passkey_credentials_host ON passkey_credentials(host_id);
CREATE INDEX IF NOT EXISTS idx_passkey_credentials_user ON passkey_credentials(user_id);
CREATE INDEX IF NOT EXISTS idx_passkey_credentials_company ON passkey_credentials(company_id);

CREATE TABLE IF NOT EXISTS passkey_registration_grants (
  grant_hash TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON UPDATE CASCADE ON DELETE CASCADE,
  company_generation_id TEXT NOT NULL,
  host_id TEXT UNIQUE REFERENCES hosts(id) ON DELETE CASCADE,
  user_id TEXT UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  CHECK ((host_id IS NULL) != (user_id IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_passkey_registration_grants_expires ON passkey_registration_grants(expires_at);

CREATE TABLE IF NOT EXISTS passkey_consumed_challenges (
  challenge_hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_passkey_consumed_challenges_expires ON passkey_consumed_challenges(expires_at);

CREATE TABLE IF NOT EXISTS company_write_leases (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON UPDATE CASCADE ON DELETE CASCADE,
  actor_type TEXT CHECK (actor_type IN ('host', 'user')),
  actor_id TEXT,
  purpose TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX IF NOT EXISTS idx_company_write_leases_company ON company_write_leases(company_id, expires_at);

CREATE TABLE IF NOT EXISTS internal_api_logs (
  request_id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  company_id TEXT,
  company_generation_id TEXT,
  method TEXT,
  path TEXT,
  status TEXT NOT NULL CHECK (status IN ('processing', 'succeeded', 'failed', 'unknown')),
  request_hash TEXT NOT NULL,
  request_json TEXT,
  response_json TEXT,
  applied_at INTEGER,
  error_code TEXT,
  error_message TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX IF NOT EXISTS idx_internal_api_logs_company_id ON internal_api_logs(company_id);
CREATE INDEX IF NOT EXISTS idx_internal_api_logs_generation ON internal_api_logs(company_generation_id);
CREATE INDEX IF NOT EXISTS idx_internal_api_logs_created ON internal_api_logs(created_at);

CREATE TABLE IF NOT EXISTS security_events (
  id TEXT PRIMARY KEY,
  company_id TEXT,
  company_generation_id TEXT,
  actor_type TEXT,
  actor_id TEXT,
  action TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('success', 'failure', 'blocked', 'info')),
  details_json TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX IF NOT EXISTS idx_security_events_created ON security_events(created_at);
CREATE INDEX IF NOT EXISTS idx_security_events_generation ON security_events(company_generation_id);

CREATE TABLE IF NOT EXISTS event_delivery_outbox (
  id TEXT PRIMARY KEY,
  destination TEXT NOT NULL CHECK (destination IN ('admin_security', 'admin_audit')),
  company_id TEXT,
  company_generation_id TEXT,
  payload_json TEXT NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX IF NOT EXISTS idx_event_delivery_outbox_updated ON event_delivery_outbox(updated_at, created_at);
CREATE INDEX IF NOT EXISTS idx_event_delivery_outbox_generation ON event_delivery_outbox(company_generation_id);

CREATE TABLE IF NOT EXISTS maintenance_state (
  key TEXT PRIMARY KEY,
  value TEXT,
  updated_at INTEGER NOT NULL
);

DROP TRIGGER IF EXISTS trg_companies_internal_replace_generation;
