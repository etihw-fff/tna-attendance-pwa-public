import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@libsql/client';
import test from 'node:test';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

for (const [schemaName, requiredTables] of [
  ['admin', ['admin_sessions', 'admin_mfa', 'security_events']],
  [
    'management',
    [
      'companies',
      'users',
      'hosts',
      'sessions',
      'internal_api_logs',
      'passkey_credentials',
      'passkey_registration_grants',
      'passkey_consumed_challenges',
    ],
  ],
  [
    'attendance-company',
    ['attendance_records', 'attendance_edit_logs', 'monthly_locks'],
  ],
]) {
  test(
    'TNA-T152: ' + schemaName + ' schema applies to a fresh SQLite database',
    async () => {
      const dir = mkdtempSync(join(tmpdir(), 'tna-schema-test-'));
      const db = createClient({ url: 'file:' + join(dir, 'test.db') });
      try {
        const sql = readFileSync(
          resolve(projectRoot, 'db/schema/' + schemaName + '.sql'),
          'utf8',
        );
        await db.executeMultiple(sql);
        const tables = await db.execute(
          "SELECT name FROM sqlite_master WHERE type='table'",
        );
        const names = new Set(tables.rows.map((row) => String(row.name)));
        for (const table of requiredTables) {
          assert.equal(
            names.has(table),
            true,
            'Missing ' + table + ' in ' + schemaName,
          );
        }
        const pragma = await db.execute('PRAGMA foreign_keys');
        assert.equal(Number(pragma.rows[0]?.foreign_keys), 1);
        if (schemaName === 'attendance-company') {
          await db.execute({
            sql: 'INSERT INTO attendance_records (id, user_id, date, clock_in) VALUES (?, ?, ?, ?)',
            args: ['r1', 'u1', '2026-11-18', '09:00'],
          });
          await assert.rejects(
            db.execute({
              sql: 'INSERT INTO attendance_records (id, user_id, date, clock_in) VALUES (?, ?, ?, ?)',
              args: ['r2', 'u1', '2026-11-18', '10:00'],
            }),
            /UNIQUE|constraint/i,
          );
          const rows = await db.execute(
            "SELECT id FROM attendance_records WHERE user_id = 'u1'",
          );
          assert.equal(
            rows.rows.length,
            1,
            'Duplicate same-day attendance must not persist',
          );
        }
      } finally {
        db.close();
        rmSync(dir, { recursive: true, force: true });
      }
    },
  );
}

test('passkey schema is additive and preserves existing Management DB rows', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tna-passkey-upgrade-'));
  const db = createClient({ url: 'file:' + join(dir, 'test.db') });
  try {
    const sql = readFileSync(
      resolve(projectRoot, 'db/schema/management.sql'),
      'utf8',
    );
    const prior = sql.replace(
      /\n\nCREATE TABLE IF NOT EXISTS passkey_credentials \([\s\S]*?CREATE INDEX IF NOT EXISTS idx_passkey_consumed_challenges_expires ON passkey_consumed_challenges\(expires_at\);/u,
      '',
    );
    assert.notEqual(prior, sql);
    await db.executeMultiple(prior);
    await db.execute(
      "INSERT INTO companies(id,generation_id,name) VALUES('c1','g1','Example')",
    );
    await db.execute(
      "INSERT INTO users(id,company_id,display_name,display_name_key,login_name) VALUES('u1','c1','Example User','example-user','user01')",
    );
    const before = await db.execute('SELECT * FROM users');
    await db.executeMultiple(sql);
    await db.executeMultiple(sql);
    assert.deepEqual(
      (await db.execute('SELECT * FROM users')).rows,
      before.rows,
    );
    const tables = await db.execute(
      "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'passkey_%'",
    );
    assert.equal(tables.rows.length, 3);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
