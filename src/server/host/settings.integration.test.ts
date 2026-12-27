/** @jest-environment node */

jest.mock('../db/company', () => ({
  getEnsuredCompanyDb: jest.fn(),
}));

import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { readSchemaSql, runSqlScript } from '../db/schema';
import { createTestDbClient } from '../db/testClient';
import type { DbClient } from '../db/types';
import { getEnsuredCompanyDb } from '../db/company';
import type { AuthSessionSnapshot } from '../security/auth';
import { updateHostBreakSettings } from './breakSettings';
import {
  updateHostClosingDay,
  updateHostTimeRoundingMinutes,
} from './companyFeatureSettings';
import { setHostMonthlyLockState } from './monthlyLockOperations';

const generation = 'company_generation_host_settings';

const withHostDatabases = async (
  action: (
    management: DbClient,
    company: DbClient,
    session: AuthSessionSnapshot,
  ) => Promise<void>,
): Promise<void> => {
  const root = path.join(tmpdir(), 'tna-host-settings-' + randomUUID());
  const managementFile = root + '-management.db';
  const companyFile = root + '-company.db';
  const managementSqlite = createClient({ url: 'file:' + managementFile });
  const companySqlite = createClient({ url: 'file:' + companyFile });
  try {
    const managementSchema = await readSchemaSql('management.sql');
    await runSqlScript(managementSqlite, managementSchema);
    await runSqlScript(
      companySqlite,
      await readSchemaSql('attendance-company.sql'),
    );
    await managementSqlite.execute({
      sql: [
        'INSERT INTO companies(id, generation_id, name, closing_day,',
        'closing_day_enabled, time_rounding_enabled)',
        'VALUES(?, ?, ?, 25, 1, 1)',
      ].join(' '),
      args: ['company-1', generation, 'Company One'],
    });
    await managementSqlite.execute({
      sql: [
        'INSERT INTO hosts(id, company_id, display_name,',
        'display_name_key, login_name)',
        'VALUES(?, ?, ?, ?, ?)',
      ].join(' '),
      args: ['host-1', 'company-1', 'Host', 'host', 'host01'],
    });
    await managementSqlite.execute({
      sql: [
        'INSERT INTO sessions(id, company_id, actor_type, actor_id,',
        'token_hash, csrf_token_hash, expires_at)',
        "VALUES('session-1', 'company-1', 'host', 'host-1', ?, ?, ?)",
      ].join(' '),
      args: ['token-hash', 'csrf-hash', Date.now() + 60_000],
    });
    const management = createTestDbClient({
      execute: managementSqlite.execute.bind(managementSqlite),
      transaction: managementSqlite.transaction.bind(managementSqlite),
    });
    const company = createTestDbClient({
      execute: companySqlite.execute.bind(companySqlite),
      transaction: companySqlite.transaction.bind(companySqlite),
    });
    jest.mocked(getEnsuredCompanyDb).mockReset();
    jest.mocked(getEnsuredCompanyDb).mockResolvedValue(company);
    const session: AuthSessionSnapshot = {
      id: 'session-1',
      company_id: 'company-1',
      company_generation_id: generation,
      actor_type: 'host',
      actor_id: 'host-1',
      csrf_token_hash: 'csrf-hash',
      reauthenticated_at: null,
      last_seen_at: Date.now(),
    };
    await action(management, company, session);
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

describe('Host settings in real management SQLite', () => {
  test('saves closing day, rounding, and break presets together', async () => {
    await withHostDatabases(async (management, _company, session) => {
      await updateHostClosingDay(management, 'company-1', session, 20);
      await updateHostTimeRoundingMinutes(management, 'company-1', session, 15);
      const saved = await updateHostBreakSettings(
        management,
        'company-1',
        session,
        { breakInputMode: 'select', breakPresetMinutes: [30, 60] },
      );
      expect(saved).toEqual({
        breakInputMode: 'select',
        breakPresetMinutes: [0, 30, 60],
      });
      const company = await management.execute(
        'SELECT closing_day, time_rounding_minutes, break_input_mode, break_preset_minutes FROM companies WHERE id=?',
        ['company-1'],
      );
      expect(company.rows[0]).toMatchObject({
        closing_day: 20,
        time_rounding_minutes: 15,
        break_input_mode: 'select',
        break_preset_minutes: '0,30,60',
      });
    });
  });

  test('disabled settings and active write leases reject changes', async () => {
    await withHostDatabases(async (management, _company, session) => {
      await management.execute(
        "UPDATE companies SET closing_day_enabled=0, time_rounding_enabled=0 WHERE id='company-1'",
      );
      await expect(
        updateHostClosingDay(management, 'company-1', session, 15),
      ).rejects.toMatchObject({ code: 'closing_day_not_enabled' });
      await expect(
        updateHostTimeRoundingMinutes(management, 'company-1', session, 5),
      ).rejects.toMatchObject({ code: 'time_rounding_not_enabled' });

      await management.execute({
        sql: [
          'INSERT INTO company_write_leases(id, company_id, purpose, expires_at)',
          "VALUES('active-lease', 'company-1', 'other-write', ?)",
        ].join(' '),
        args: [Date.now() + 60_000],
      });
      await expect(
        updateHostBreakSettings(management, 'company-1', session, {
          breakInputMode: 'select',
          breakPresetMinutes: [30],
        }),
      ).rejects.toMatchObject({ code: 'company_write_in_progress' });
      const current = await management.execute(
        "SELECT closing_day, time_rounding_minutes, break_input_mode FROM companies WHERE id='company-1'",
      );
      expect(current.rows[0]).toMatchObject({
        closing_day: 25,
        time_rounding_minutes: 1,
        break_input_mode: 'manual',
      });
    });
  });
});

describe('Host monthly-lock operation across real SQLite databases', () => {
  test('locks, reuses, unlocks and frees leases', async () => {
    await withHostDatabases(async (management, company, session) => {
      const mutate = (locked: boolean) =>
        setHostMonthlyLockState(management, {
          companyId: 'company-1',
          period: '2020-05',
          locked,
          session,
        });
      const initial = await mutate(true);
      expect(initial?.lockedByHostId).toBe('host-1');
      const repeated = await mutate(true);
      expect(repeated).toEqual(initial);
      const locked = await company.execute('SELECT * FROM monthly_locks');
      expect(locked.rows).toHaveLength(1);
      await mutate(false);
      const unlocked = await company.execute('SELECT * FROM monthly_locks');
      expect(unlocked.rows).toHaveLength(0);
      const leases = await management.execute(
        'SELECT * FROM company_write_leases',
      );
      expect(leases.rows).toHaveLength(0);
    });
  });

  test('allows reopening but blocks closing during pending overtime work', async () => {
    await withHostDatabases(async (management, company, session) => {
      const mutate = (locked: boolean) =>
        setHostMonthlyLockState(management, {
          companyId: 'company-1',
          period: '2020-05',
          locked,
          session,
        });
      await mutate(true);
      await management.execute({
        sql: [
          'INSERT INTO overtime_reconciliation_jobs(id, company_id,',
          'company_generation_id, effective_from, status, policy_revision)',
          "VALUES('job-1', 'company-1', ?, '2020-01-01', 'pending', 1)",
        ].join(' '),
        args: [generation],
      });
      await mutate(false);
      await expect(mutate(true)).rejects.toMatchObject({
        code: 'overtime_reconciliation_in_progress',
      });
      const unlocked = await company.execute('SELECT * FROM monthly_locks');
      expect(unlocked.rows).toHaveLength(0);
      const leases = await management.execute(
        'SELECT * FROM company_write_leases',
      );
      expect(leases.rows).toHaveLength(0);
    });
  });
});
