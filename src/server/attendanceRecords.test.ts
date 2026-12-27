import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { readSchemaSql, runSqlScript } from './db/schema';
import { readCompanyPolicy } from './companyPolicy';
import type { CompanyPolicy } from './companyPolicy';
import { runCompanyDbWriteTransaction } from './companyDbTransaction';
import { withCompanyWriteLease } from './companyWriteLease';
import { createTestDbClient } from './db/testClient';
import { getEnsuredCompanyDb } from './db/company';
import {
  deleteAttendanceRecord,
  readAttendanceRecords,
  upsertAttendanceRecord,
} from './attendanceRecords';
import type { AttendanceRecordInput } from './attendance';
import type { SessionSnapshot } from './security/sessionSnapshot';

jest.mock('./companyPolicy', () => ({
  ...jest.requireActual('./companyPolicy'),
  readCompanyPolicy: jest.fn(),
}));
jest.mock('./db/company', () => ({
  getEnsuredCompanyDb: jest.fn(),
}));
jest.mock('./companyWriteLease', () => ({
  withCompanyWriteLease: jest.fn(),
}));
jest.mock('./companyDbTransaction', () => ({
  runCompanyDbWriteTransaction: jest.fn(),
}));

const company: CompanyPolicy = {
  id: 'company-1',
  name: 'Company',
  status: 'active',
  planCode: 'small',
  planLabel: 'Small',
  userLimit: 10,
  closingDayEnabled: false,
  closingDay: null,
  timeRoundingEnabled: false,
  timeRoundingMinutes: 1,
  breakInputMode: 'manual',
  breakPresetMinutes: [0, 60],
  overtimeFeatureEnabled: false,
  overtimeEnabled: false,
  overtimeStartTime: '22:00',
  overtimePolicies: [],
  suspendedReason: null,
  suspendedAt: null,
};

const session: SessionSnapshot = {
  id: 'session-1',
  company_id: 'company-1',
  company_generation_id: 'company_generation_1',
  actor_type: 'user',
  actor_id: 'user-1',
};

const record: AttendanceRecordInput = {
  companyId: 'company-1',
  userId: 'user-1',
  date: '2026-05-05',
  clockIn: '09:00',
  clockOut: '18:00',
  breakMinutes: 60,
};

const existingRow = {
  id: 'record-1',
  user_id: 'user-1',
  date: record.date,
  clock_in: '09:00',
  clock_out: '18:00',
  break_minutes: 60,
  overtime_work_minutes: 0,
  created_at: 100,
  updated_at: 200,
};

type SqlStatement = { sql: string; args?: unknown[] };

const setupWriter = ({
  existing = null,
  locked = false,
}: {
  existing?: typeof existingRow | null;
  locked?: boolean;
} = {}) => {
  jest.resetAllMocks();
  const execute = jest.fn(async ({ sql }: SqlStatement) => {
    if (sql.includes('FROM monthly_locks')) {
      return {
        rows: locked ? [{ locked: 1 }] : [],
        rowsAffected: 0,
      };
    }
    if (sql.startsWith('SELECT * FROM attendance_records')) {
      return { rows: existing ? [existing] : [], rowsAffected: 0 };
    }
    return { rows: [], rowsAffected: 1 };
  });
  const db = createTestDbClient({
    execute,
    commit: jest.fn(async () => undefined),
    rollback: jest.fn(async () => undefined),
    close: jest.fn(),
  });
  jest.mocked(readCompanyPolicy).mockResolvedValue(company);
  jest.mocked(getEnsuredCompanyDb).mockResolvedValue(db);
  jest
    .mocked(withCompanyWriteLease)
    .mockImplementation(async (_db, _options, action) => action());
  jest
    .mocked(runCompanyDbWriteTransaction)
    .mockImplementation(async (_db, _companyId, action) => action(db));

  const writes = () =>
    execute.mock.calls
      .map(([statement]) => statement.sql)
      .filter((sql) => /^(?:INSERT|UPDATE|DELETE) /u.test(sql.trim()));
  return { db, execute, writes };
};

describe('attendance server write boundaries', () => {
  test('a User cannot read another User’s attendance records', async () => {
    setupWriter();
    await expect(
      readAttendanceRecords(createTestDbClient({}), {
        companyId: 'company-1',
        requestedUserId: 'user-2',
        session,
      }),
    ).rejects.toMatchObject({ status: 403, code: 'record_user_forbidden' });
    expect(getEnsuredCompanyDb).not.toHaveBeenCalled();
  });

  test('cannot save another User account’s attendance', async () => {
    const { writes } = setupWriter();
    await expect(
      upsertAttendanceRecord(createTestDbClient({}), {
        record: { ...record, userId: 'user-2' },
        expectedUpdatedAt: null,
        session,
      }),
    ).rejects.toMatchObject({ status: 403, code: 'record_user_forbidden' });
    expect(writes()).toEqual([]);
  });

  test('rejects stale updates without writes or audit events', async () => {
    const { writes } = setupWriter({ existing: existingRow });
    await expect(
      upsertAttendanceRecord(createTestDbClient({}), {
        record,
        expectedUpdatedAt: 100,
        session,
      }),
    ).rejects.toMatchObject({ status: 409, code: 'record_write_conflict' });
    expect(writes()).toEqual([]);
  });

  test('updates a current record and records its audit entry', async () => {
    const { execute, writes } = setupWriter({ existing: existingRow });
    const result = await upsertAttendanceRecord(createTestDbClient({}), {
      record,
      expectedUpdatedAt: 200,
      session,
    });

    expect(result.created).toBe(false);
    expect(result.record.id).toBe('record-1');
    expect(writes()).toHaveLength(2);
    expect(writes()[0]).toContain('UPDATE attendance_records');
    const auditCall = execute.mock.calls.find(([statement]) =>
      statement.sql.includes('INSERT INTO attendance_edit_logs'),
    );
    expect(auditCall?.[0].args?.[3]).toBe('update');
  });

  test('rejects locked-period saves before writing', async () => {
    const { writes } = setupWriter({ locked: true });
    await expect(
      upsertAttendanceRecord(createTestDbClient({}), {
        record,
        expectedUpdatedAt: null,
        session,
      }),
    ).rejects.toMatchObject({ status: 423, code: 'period_locked' });
    expect(writes()).toEqual([]);
  });

  test('creates a record with its matching audit entry', async () => {
    const { execute, writes } = setupWriter();
    const result = await upsertAttendanceRecord(createTestDbClient({}), {
      record,
      expectedUpdatedAt: null,
      session,
    });

    expect(result.created).toBe(true);
    expect(result.record.userId).toBe('user-1');
    expect(result.record.date).toBe(record.date);
    expect(writes()).toHaveLength(2);
    const auditCall = execute.mock.calls.find(([statement]) =>
      statement.sql.includes('INSERT INTO attendance_edit_logs'),
    );
    expect(auditCall?.[0].sql).toContain('INSERT INTO attendance_edit_logs');
    expect(auditCall?.[0].args?.[3]).toBe('create');
  });

  test('cannot delete another User account’s attendance', async () => {
    const { writes } = setupWriter({
      existing: { ...existingRow, user_id: 'user-2' },
    });
    await expect(
      deleteAttendanceRecord(createTestDbClient({}), {
        companyId: 'company-1',
        recordId: 'record-1',
        expectedUpdatedAt: 200,
        session,
      }),
    ).rejects.toMatchObject({ status: 403, code: 'record_user_forbidden' });
    expect(writes()).toEqual([]);
  });

  test('rejects stale deletes without writes or audit events', async () => {
    const { writes } = setupWriter({ existing: existingRow });
    await expect(
      deleteAttendanceRecord(createTestDbClient({}), {
        companyId: 'company-1',
        recordId: 'record-1',
        expectedUpdatedAt: 100,
        session,
      }),
    ).rejects.toMatchObject({ status: 409, code: 'record_write_conflict' });
    expect(writes()).toEqual([]);
  });

  test('rejects deletion during a locked period', async () => {
    const { writes } = setupWriter({
      existing: existingRow,
      locked: true,
    });
    await expect(
      deleteAttendanceRecord(createTestDbClient({}), {
        companyId: 'company-1',
        recordId: 'record-1',
        expectedUpdatedAt: 200,
        session,
      }),
    ).rejects.toMatchObject({ status: 423, code: 'period_locked' });
    expect(writes()).toEqual([]);
  });

  test('deletes a current own record and logs the deletion', async () => {
    const { execute, writes } = setupWriter({ existing: existingRow });
    await expect(
      deleteAttendanceRecord(createTestDbClient({}), {
        companyId: 'company-1',
        recordId: 'record-1',
        expectedUpdatedAt: 200,
        session,
      }),
    ).resolves.toEqual({ deleted: true, recordId: 'record-1' });
    expect(writes()).toHaveLength(2);
    const auditCall = execute.mock.calls.find(([statement]) =>
      statement.sql.includes('INSERT INTO attendance_edit_logs'),
    );
    expect(auditCall?.[0].args?.[1]).toBe('record-1');
    expect(auditCall?.[0].args?.[2]).toBe('user-1');
  });
});

test('persists attendance and audit atomically in real SQLite', async () => {
  const dbPath = path.join(tmpdir(), 'tna-attendance-' + randomUUID());
  const managementFile = dbPath + '-management.db';
  const companyFile = dbPath + '-company.db';
  const managementDb = createClient({ url: 'file:' + managementFile });
  const companyDb = createClient({ url: 'file:' + companyFile });

  try {
    await runSqlScript(managementDb, await readSchemaSql('management.sql'));
    await runSqlScript(
      companyDb,
      await readSchemaSql('attendance-company.sql'),
    );
    await managementDb.execute({
      sql: "INSERT INTO companies (id, name) VALUES ('company-1', 'Company')",
      args: [],
    });
    await managementDb.execute({
      sql: `INSERT INTO users
            (id, company_id, display_name, display_name_key, login_name, pin_hash)
            VALUES ('user-1', 'company-1', 'User', 'user', 'user-1', 'hash')`,
      args: [],
    });
    await managementDb.execute({
      sql: `INSERT INTO sessions
            (id, company_id, actor_type, actor_id, token_hash,
             csrf_token_hash, expires_at)
            VALUES ('session-1', 'company-1', 'user', 'user-1',
                    'token-hash', 'csrf-hash', ?)`,
      args: [Date.now() + 60_000],
    });
    const generation = await managementDb.execute({
      sql: "SELECT generation_id FROM companies WHERE id = 'company-1'",
      args: [],
    });
    const liveSession = {
      ...session,
      company_generation_id: String(generation.rows[0]?.generation_id),
    };

    jest.resetAllMocks();
    jest.mocked(readCompanyPolicy).mockResolvedValue(company);
    const companyClient = createTestDbClient({
      execute: companyDb.execute.bind(companyDb),
      transaction: companyDb.transaction.bind(companyDb),
    });
    jest.mocked(getEnsuredCompanyDb).mockResolvedValue(companyClient);
    const actualLease: typeof withCompanyWriteLease = jest.requireActual(
      './companyWriteLease',
    ).withCompanyWriteLease;
    const actualTransaction: typeof runCompanyDbWriteTransaction =
      jest.requireActual('./companyDbTransaction').runCompanyDbWriteTransaction;
    jest.mocked(withCompanyWriteLease).mockImplementation(actualLease);
    jest
      .mocked(runCompanyDbWriteTransaction)
      .mockImplementation(actualTransaction);

    const management = createTestDbClient({
      execute: managementDb.execute.bind(managementDb),
      transaction: managementDb.transaction.bind(managementDb),
    });
    const created = await upsertAttendanceRecord(management, {
      record,
      expectedUpdatedAt: null,
      session: liveSession,
    });
    expect(created.created).toBe(true);
    const saved = await companyDb.execute({
      sql: 'SELECT * FROM attendance_records WHERE id = ?',
      args: [created.record.id],
    });
    expect(saved.rows).toHaveLength(1);
    expect(saved.rows[0]?.clock_out).toBe('18:00');

    const edited = { ...record, clockOut: '17:30' };
    // If the audit cannot be committed, the attendance edit must roll back.
    await companyDb.execute(
      "CREATE TRIGGER block_audit BEFORE INSERT ON attendance_edit_logs BEGIN SELECT RAISE(ABORT, 'audit_unavailable'); END",
    );
    await expect(
      upsertAttendanceRecord(management, {
        record: edited,
        expectedUpdatedAt: created.record.updatedAt,
        session: liveSession,
      }),
    ).rejects.toThrow(/audit_unavailable/u);
    await companyDb.execute('DROP TRIGGER block_audit');
    const afterFailedEdit = await companyDb.execute({
      sql: 'SELECT clock_out FROM attendance_records WHERE id = ?',
      args: [created.record.id],
    });
    expect(afterFailedEdit.rows[0]?.clock_out).toBe('18:00');
    expect(
      (await companyDb.execute('SELECT * FROM attendance_edit_logs')).rows,
    ).toHaveLength(1);

    const updated = await upsertAttendanceRecord(management, {
      record: edited,
      expectedUpdatedAt: created.record.updatedAt,
      session: liveSession,
    });
    expect(updated.created).toBe(false);
    expect(updated.record.id).toBe(created.record.id);
    const afterEdit = await companyDb.execute({
      sql: 'SELECT clock_out FROM attendance_records WHERE id = ?',
      args: [created.record.id],
    });
    expect(afterEdit.rows[0]?.clock_out).toBe('17:30');
    const ownHistory = await readAttendanceRecords(management, {
      companyId: record.companyId,
      period: '2026-05',
      session: liveSession,
    });
    expect(ownHistory.records).toHaveLength(1);
    expect(ownHistory.records[0]?.clockOut).toBe('17:30');

    await expect(
      deleteAttendanceRecord(management, {
        companyId: record.companyId,
        recordId: created.record.id,
        expectedUpdatedAt: updated.record.updatedAt,
        session: liveSession,
      }),
    ).resolves.toEqual({ deleted: true, recordId: created.record.id });

    expect(
      (await companyDb.execute('SELECT * FROM attendance_records')).rows,
    ).toHaveLength(0);
    const history = await companyDb.execute(
      'SELECT action, before_json, after_json FROM attendance_edit_logs ORDER BY rowid',
    );
    expect(history.rows.map((entry) => entry.action)).toEqual([
      'create',
      'update',
      'delete',
    ]);
    expect(JSON.parse(String(history.rows[0]?.after_json)).clock_out).toBe(
      '18:00',
    );
    expect(JSON.parse(String(history.rows[1]?.before_json)).clock_out).toBe(
      '18:00',
    );
    expect(JSON.parse(String(history.rows[1]?.after_json)).clock_out).toBe(
      '17:30',
    );
    expect(JSON.parse(String(history.rows[2]?.before_json)).clock_out).toBe(
      '17:30',
    );
    expect(history.rows[2]?.after_json).toBeNull();
    expect(
      (await managementDb.execute('SELECT * FROM company_write_leases')).rows,
    ).toHaveLength(0);
  } finally {
    companyDb.close();
    managementDb.close();
    await Promise.all(
      [managementFile, companyFile]
        .flatMap((file) => [file, file + '-shm', file + '-wal'])
        .map((file) => rm(file, { force: true })),
    );
  }
});
