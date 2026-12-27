/** @jest-environment node */

import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { readSchemaSql, runSqlScript } from './db/schema';
import {
  assertDateUnlocked,
  deleteMonthlyLock,
  readMonthlyLock,
  readMonthlyLocks,
  readMonthlyRangeForPeriod,
  upsertMonthlyLock,
} from './monthlyLocks';

const withCompanyDatabase = async (
  action: (db: ReturnType<typeof createClient>) => Promise<void>,
): Promise<void> => {
  const file = path.join(tmpdir(), 'tna-period-' + randomUUID() + '.db');
  const db = createClient({ url: 'file:' + file });
  try {
    await runSqlScript(db, await readSchemaSql('attendance-company.sql'));
    await action(db);
  } finally {
    db.close();
    await Promise.all(
      [file, file + '-wal', file + '-shm'].map((name) =>
        rm(name, { force: true }),
      ),
    );
  }
};

describe('monthly lock persistence in real SQLite', () => {
  test('keeps the stored range after closing-day changes', async () => {
    await withCompanyDatabase(async (db) => {
      const initial = await upsertMonthlyLock(db, {
        companyId: 'company-1',
        period: '2020-05',
        closingDay: 25,
        lockedByHostId: 'host-1',
      });
      const duplicate = await upsertMonthlyLock(db, {
        companyId: 'company-1',
        period: '2020-05',
        closingDay: 15,
        lockedByHostId: 'host-2',
      });

      expect(duplicate).toEqual(initial);
      const range = await readMonthlyRangeForPeriod(db, {
        companyId: 'company-1',
        period: '2020-05',
        closingDay: 15,
      });
      expect(range.start).toBe(initial.start);
      expect(range.endExclusive).toBe(initial.endExclusive);
      const following = await readMonthlyRangeForPeriod(db, {
        companyId: 'company-1',
        period: '2020-06',
        closingDay: 15,
      });
      expect(following.start).toBe(initial.endExclusive);
      await expect(
        assertDateUnlocked(db, { date: initial.start }),
      ).rejects.toMatchObject({ code: 'period_locked' });
      const locks = await readMonthlyLocks(db, { companyId: 'company-1' });
      expect(locks).toHaveLength(1);
    });
  });

  test('releases a persisted lock and refuses a future lock', async () => {
    await withCompanyDatabase(async (db) => {
      await upsertMonthlyLock(db, {
        companyId: 'company-1',
        period: '2020-05',
        closingDay: null,
        lockedByHostId: 'host-1',
      });
      await deleteMonthlyLock(db, { period: '2020-05' });
      const lock = await readMonthlyLock(db, {
        companyId: 'company-1',
        period: '2020-05',
      });
      expect(lock).toBeNull();
      await expect(
        upsertMonthlyLock(db, {
          companyId: 'company-1',
          period: '9999-12',
          closingDay: null,
          lockedByHostId: 'host-1',
        }),
      ).rejects.toMatchObject({ code: 'future_period_not_allowed' });
      const locks = await readMonthlyLocks(db, { companyId: 'company-1' });
      expect(locks).toEqual([]);
    });
  });
});
