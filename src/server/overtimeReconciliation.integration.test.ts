/** @jest-environment node */

import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { readSchemaSql, runSqlScript } from './db/schema';
import { createTestDbClient } from './db/testClient';
import type { DbClient } from './db/types';
import {
  processOvertimeReconciliationJob,
  retryPendingOvertimeReconciliations,
} from './overtimeReconciliation';

const generation = 'company_generation_overtime_test';
const jobInput = {
  companyId: 'company-1',
  effectiveFrom: '2020-01-01',
  jobId: 'job-1',
  expectedCompanyGenerationId: generation,
};

const withOvertimeJob = async (
  action: (management: DbClient, company: DbClient) => Promise<void>,
): Promise<void> => {
  const root = path.join(tmpdir(), 'tna-overtime-' + randomUUID());
  const managementFile = root + '-management.db';
  const companyFile = root + '-company.db';
  const managementSqlite = createClient({ url: 'file:' + managementFile });
  const companySqlite = createClient({ url: 'file:' + companyFile });
  try {
    await runSqlScript(managementSqlite, await readSchemaSql('management.sql'));
    await runSqlScript(
      companySqlite,
      await readSchemaSql('attendance-company.sql'),
    );
    await managementSqlite.execute({
      sql: "INSERT INTO companies(id, generation_id, name) VALUES('company-1', ?, 'Company One')",
      args: [generation],
    });
    await managementSqlite.execute({
      sql: `INSERT INTO company_overtime_policies(company_id, effective_from,
              overtime_enabled, overtime_start_time, revision)
            VALUES('company-1', '2020-01-01', 1, '17:00', 1)`,
      args: [],
    });
    await managementSqlite.execute({
      sql: `INSERT INTO overtime_reconciliation_jobs(id, company_id,
              company_generation_id, effective_from, status, policy_revision)
            VALUES('job-1', 'company-1', ?, '2020-01-01', 'pending', 1)`,
      args: [generation],
    });
    for (const [id, date] of [
      ['record-1', '2020-01-02'],
      ['record-2', '2020-01-03'],
      ['record-3', '2020-01-04'],
    ]) {
      await companySqlite.execute({
        sql: `INSERT INTO attendance_records(id, user_id, date, clock_in,
                clock_out, break_minutes)
              VALUES(?, ?, ?, ?, ?, ?)`,
        args: [id, 'user-1', date, '09:00', '20:00', 0],
      });
    }
    await companySqlite.execute({
      sql: `INSERT INTO monthly_locks(month, start_date, end_exclusive)
            VALUES('2020-01', '2020-01-03', '2020-01-04')`,
      args: [],
    });
    const management = createTestDbClient({
      execute: managementSqlite.execute.bind(managementSqlite),
      transaction: managementSqlite.transaction.bind(managementSqlite),
    });
    const company = createTestDbClient({
      execute: companySqlite.execute.bind(companySqlite),
      transaction: companySqlite.transaction.bind(companySqlite),
    });
    await action(management, company);
  } finally {
    managementSqlite.close();
    companySqlite.close();
    await Promise.all(
      [managementFile, companyFile]
        .flatMap((file) => [file, file + '-wal', file + '-shm'])
        .map((file) => rm(file, { force: true })),
    );
  }
};

const readJob = async (db: DbClient) => {
  const rows = await db.execute(
    `SELECT status, cursor_date, updated_record_count
      FROM overtime_reconciliation_jobs WHERE id='job-1'`,
  );
  return rows.rows[0];
};

describe('overtime policy reconciliation in real SQLite', () => {
  test('resumes chunked updates and never rewrites a locked record', async () => {
    await withOvertimeJob(async (management, company) => {
      const getCompanyDb = jest.fn(async () => company);
      const run = () =>
        processOvertimeReconciliationJob(management, {
          ...jobInput,
          chunkSize: 1,
          getCompanyDb,
        });
      const first = await run();
      expect(first).toMatchObject({
        claimed: true,
        completed: false,
        updatedCount: 1,
      });
      expect((await readJob(management))?.cursor_date).toBe('2020-01-02');

      await run();
      await run();
      const final = await run();
      expect(final).toMatchObject({
        claimed: true,
        completed: true,
        updatedCount: 0,
      });
      expect((await readJob(management))?.status).toBe('completed');
      expect((await readJob(management))?.updated_record_count).toBe(2);

      const records = await company.execute(
        'SELECT date, overtime_work_minutes FROM attendance_records ORDER BY date',
      );
      expect(Number(records.rows[0]?.overtime_work_minutes)).toBeGreaterThan(0);
      expect(records.rows[1]?.overtime_work_minutes).toBe(0);
      expect(Number(records.rows[2]?.overtime_work_minutes)).toBeGreaterThan(0);
      const leases = await management.execute(
        'SELECT id FROM company_write_leases',
      );
      expect(leases.rows).toHaveLength(0);
    });
  });

  test('retains failed work and retries it without a stranded lease', async () => {
    await withOvertimeJob(async (management, company) => {
      const unavailable = jest.fn(async () => {
        throw new Error('company_database_unavailable');
      });
      await expect(
        processOvertimeReconciliationJob(management, {
          ...jobInput,
          getCompanyDb: unavailable,
        }),
      ).rejects.toThrow('company_database_unavailable');
      expect((await readJob(management))?.status).toBe('failed');
      expect(
        (await management.execute('SELECT id FROM company_write_leases')).rows,
      ).toHaveLength(0);

      const result = await retryPendingOvertimeReconciliations(management, {
        getCompanyDb: async () => company,
      });
      expect(result.failed).toBe(0);
      expect(result.pending).toBe(0);
      expect((await readJob(management))?.status).toBe('completed');
    });
  });

  test('refuses a job from a superseded company generation', async () => {
    await withOvertimeJob(async (management, company) => {
      await management.execute({
        sql: "UPDATE companies SET generation_id=? WHERE id='company-1'",
        args: ['company_generation_new'],
      });
      const getCompanyDb = jest.fn(async () => company);
      await expect(
        processOvertimeReconciliationJob(management, {
          ...jobInput,
          getCompanyDb,
        }),
      ).resolves.toMatchObject({ claimed: false, updatedCount: 0 });
      expect(getCompanyDb).not.toHaveBeenCalled();
      expect((await readJob(management))?.status).toBe('pending');
    });
  });
});
