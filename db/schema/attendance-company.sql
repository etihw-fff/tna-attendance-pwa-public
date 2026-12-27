PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS attendance_records (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  date TEXT NOT NULL CHECK (date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  clock_in TEXT NOT NULL CHECK (clock_in GLOB '[0-9][0-9]:[0-9][0-9]'),
  clock_out TEXT CHECK (clock_out IS NULL OR clock_out = '' OR clock_out GLOB '[0-9][0-9]:[0-9][0-9]'),
  break_minutes INTEGER NOT NULL DEFAULT 0 CHECK (break_minutes >= 0),
  overtime_work_minutes INTEGER NOT NULL DEFAULT 0 CHECK (overtime_work_minutes >= 0),
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  UNIQUE (user_id, date)
);

CREATE INDEX IF NOT EXISTS idx_attendance_records_date ON attendance_records(date);

CREATE TABLE IF NOT EXISTS attendance_edit_logs (
  id TEXT PRIMARY KEY,
  record_id TEXT,
  user_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete')),
  before_json TEXT,
  after_json TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);

CREATE TABLE IF NOT EXISTS export_logs (
  id TEXT PRIMARY KEY,
  month TEXT NOT NULL CHECK (month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  export_type TEXT NOT NULL CHECK (export_type IN ('records', 'summary')),
  actor_id TEXT,
  target_user_id TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  CHECK (
    (export_type = 'records' AND target_user_id IS NOT NULL AND length(target_user_id) > 0) OR
    (export_type = 'summary' AND target_user_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_export_logs_created ON export_logs(created_at);

CREATE TABLE IF NOT EXISTS monthly_locks (
  month TEXT PRIMARY KEY CHECK (month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  start_date TEXT NOT NULL CHECK (start_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  end_exclusive TEXT NOT NULL CHECK (end_exclusive GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  locked_by_host_id TEXT,
  locked_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);

CREATE INDEX IF NOT EXISTS idx_monthly_locks_range ON monthly_locks(start_date, end_exclusive);
