import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// SQL-level contract checks. These do not replace route/server integration tests.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const initialVersion = 1_700_000_000_000;

const sqlFromSource = (path, prefix) => {
  const source = readFileSync(resolve(root, path), 'utf8');
  const matches = source.matchAll(/\bsql:\s*(?:`([\s\S]*?)`|'([^'\n]*)')/g);
  for (const match of matches) {
    const sql = (match[1] ?? match[2]).replace(/\s+/g, ' ').trim();
    if (sql.startsWith(prefix)) return sql;
  }
  throw new Error(`Could not find production SQL: ${path} (${prefix})`);
};

const cases = [
  {
    name: 'Host user edit',
    path: 'src/server/host/userMutations.ts',
    prefix:
      'UPDATE users SET display_name=?,display_name_key=?,login_name=?,updated_at=MAX(',
    schema: [
      'CREATE TABLE users (id TEXT PRIMARY KEY, company_id TEXT, is_active INTEGER, display_name TEXT, display_name_key TEXT, login_name TEXT, pin_hash TEXT, pin_sealed TEXT, updated_at INTEGER NOT NULL)',
      "INSERT INTO users VALUES ('u1', 'c1', 1, 'Original', 'original', 'original', 'hash', 'sealed', 1700000000000)",
    ],
    args: (name, nextVersion, expectedVersion) => [
      name,
      name.toLowerCase(),
      name.toLowerCase(),
      nextVersion,
      'u1',
      'c1',
      expectedVersion,
    ],
    read: "SELECT display_name AS value, updated_at AS version FROM users WHERE id='u1'",
  },
  {
    name: 'Host user PIN edit',
    path: 'src/server/host/userMutations.ts',
    prefix:
      'UPDATE users SET display_name=?,display_name_key=?,login_name=?,pin_hash=?,pin_sealed=?,updated_at=MAX(',
    schema: [
      'CREATE TABLE users (id TEXT PRIMARY KEY, company_id TEXT, is_active INTEGER, display_name TEXT, display_name_key TEXT, login_name TEXT, pin_hash TEXT, pin_sealed TEXT, updated_at INTEGER NOT NULL)',
      "INSERT INTO users VALUES ('u1', 'c1', 1, 'Original', 'original', 'original', 'hash', 'sealed', 1700000000000)",
    ],
    args: (name, nextVersion, expectedVersion) => [
      name,
      name.toLowerCase(),
      name.toLowerCase(),
      'new-hash',
      'new-sealed',
      nextVersion,
      'u1',
      'c1',
      expectedVersion,
    ],
    read: "SELECT display_name AS value, updated_at AS version FROM users WHERE id='u1'",
  },
  {
    name: 'Admin company settings edit',
    path: 'src/server/admin/companySettingsMutations.ts',
    prefix: 'UPDATE companies SET name = ?, plan_code = ?',
    schema: [
      'CREATE TABLE companies (id TEXT PRIMARY KEY, name TEXT, plan_code TEXT, closing_day_enabled INTEGER, closing_day INTEGER, time_rounding_enabled INTEGER, time_rounding_minutes INTEGER, overtime_enabled INTEGER, updated_at INTEGER NOT NULL)',
      'CREATE TABLE users (id TEXT PRIMARY KEY, company_id TEXT, is_active INTEGER)',
      "INSERT INTO companies VALUES ('c1', 'Original', 'small', 1, 28, 0, 1, 0, 1700000000000)",
    ],
    args: (name, nextVersion, expectedVersion) => [
      name,
      'small',
      1,
      28,
      0,
      1,
      0,
      nextVersion,
      'c1',
      expectedVersion,
      expectedVersion,
      null,
      null,
    ],
    read: "SELECT name AS value, updated_at AS version FROM companies WHERE id='c1'",
  },
  {
    name: 'Attendance record edit',
    path: 'src/server/attendanceRecords.ts',
    prefix: 'UPDATE attendance_records SET clock_in = ?, clock_out = ?',
    schema: [
      'CREATE TABLE attendance_records (id TEXT PRIMARY KEY, clock_in TEXT, clock_out TEXT, break_minutes INTEGER, overtime_work_minutes INTEGER, updated_at INTEGER NOT NULL)',
      "INSERT INTO attendance_records VALUES ('r1', '09:00', '17:00', 60, 0, 1700000000000)",
    ],
    args: (name, nextVersion, expectedVersion) => [
      name,
      '17:00',
      60,
      0,
      nextVersion,
      'r1',
      expectedVersion,
    ],
    read: "SELECT clock_in AS value, updated_at AS version FROM attendance_records WHERE id='r1'",
  },
];

for (const scenario of cases) {
  for (const [label, nextVersion] of [
    ['different-millisecond version', initialVersion + 1],
    ['same-millisecond version', initialVersion],
  ]) {
    test(`${scenario.name}: stale edit rejected after ${label}`, () => {
      const db = new DatabaseSync(':memory:');
      try {
        for (const statement of scenario.schema) db.exec(statement);
        const sql = sqlFromSource(scenario.path, scenario.prefix);
        const prepared = db.prepare(sql);
        const first = prepared.run(
          ...scenario.args('First', nextVersion, initialVersion),
        );
        assert.equal(first.changes, 1, 'First edit must succeed');
        const stale = prepared.run(
          ...scenario.args('Stale', nextVersion, initialVersion),
        );
        assert.equal(
          stale.changes,
          0,
          'Stale edit must be rejected, not overwrite the first edit',
        );
        const saved = db.prepare(scenario.read).get();
        assert.equal(saved.value, 'First');
        assert.equal(saved.version, Math.max(nextVersion, initialVersion + 1));
        const refreshed = prepared.run(
          ...scenario.args('Fresh', nextVersion, saved.version),
        );
        assert.equal(refreshed.changes, 1, 'Fresh edit must succeed');
        const current = db.prepare(scenario.read).get();
        assert.equal(current.value, 'Fresh');
        assert.equal(current.version, Math.max(nextVersion, saved.version + 1));
      } finally {
        db.close();
      }
    });
  }
}
