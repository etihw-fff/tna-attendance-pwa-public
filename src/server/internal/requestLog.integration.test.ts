/** @jest-environment node */

import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { createTestDbClient } from '../db/testClient';
import { readSchemaSql, runSqlScript } from '../db/schema';
import type { DbExecutor } from '../db/types';
import { runLoggedInternalOperation } from './requestLog';

const response = {
  ok: true,
  status: 'succeeded',
  company: {
    companyId: 'company-1',
    companyGenerationId: 'generation-1',
    companyName: 'Company One',
    appStatus: 'active',
    planCode: 'small',
    userLimit: 10,
    closingDayEnabled: false,
    closingDay: null,
    timeRoundingEnabled: false,
    timeRoundingMinutes: 1,
    overtimeEnabled: false,
    overtimeStartTime: '22:00',
  },
} as const;

const withManagementDatabase = async (
  action: (db: DbExecutor) => Promise<void>,
): Promise<void> => {
  const file = path.join(tmpdir(), 'tna-internal-' + randomUUID() + '.db');
  const sqlite = createClient({ url: 'file:' + file });
  try {
    await runSqlScript(sqlite, await readSchemaSql('management.sql'));
    const db = createTestDbClient({
      execute: sqlite.execute.bind(sqlite),
    });
    await action(db);
  } finally {
    sqlite.close();
    await Promise.all(
      [file, file + '-wal', file + '-shm'].map((name) =>
        rm(name, { force: true }),
      ),
    );
  }
};

const operation = (execute: () => Promise<typeof response>) => ({
  requestId: 'request-1',
  action: 'company.create',
  companyId: 'company-1',
  method: 'POST',
  path: '/api/internal/companies',
  requestHash: 'hash-1',
  requestJson: '{"companyId":"company-1","pin":"1234"}',
  execute,
});

describe('Internal API request log on real SQLite', () => {
  test('replays a completed request without executing the mutation twice', async () => {
    await withManagementDatabase(async (db) => {
      const execute = jest.fn(async () => response);
      const first = await runLoggedInternalOperation(db, operation(execute));
      const replay = await runLoggedInternalOperation(db, operation(execute));

      expect(first).toEqual({ alreadyProcessed: false, response });
      expect(replay).toEqual({ alreadyProcessed: true, response });
      expect(execute).toHaveBeenCalledTimes(1);
      const saved = await db.execute(
        "SELECT status, request_json FROM internal_api_logs WHERE request_id='request-1'",
      );
      expect(saved.rows[0]?.status).toBe('succeeded');
      expect(JSON.parse(String(saved.rows[0]?.request_json))).toEqual({
        companyId: 'company-1',
        pin: '[redacted]',
      });

      await expect(
        runLoggedInternalOperation(db, {
          ...operation(execute),
          requestHash: 'different-hash',
        }),
      ).rejects.toMatchObject({ code: 'request_id_conflict' });
      expect(execute).toHaveBeenCalledTimes(1);
    });
  });

  test('rejects concurrent requests sharing the same request ID', async () => {
    await withManagementDatabase(async (db) => {
      let markStarted: () => void = () => undefined;
      let finish: () => void = () => undefined;
      const started = new Promise<void>((resolve) => {
        markStarted = resolve;
      });
      const pending = new Promise<void>((resolve) => {
        finish = resolve;
      });
      const execute = jest.fn(async () => {
        markStarted();
        await pending;
        return response;
      });

      const first = runLoggedInternalOperation(db, operation(execute));
      await started;
      await expect(
        runLoggedInternalOperation(db, operation(execute)),
      ).rejects.toMatchObject({ code: 'request_already_processing' });
      finish();
      await expect(first).resolves.toMatchObject({
        alreadyProcessed: false,
      });
      expect(execute).toHaveBeenCalledTimes(1);
    });
  });

  test.each([null, 2])(
    'recovers a stale request only with an applied checkpoint (%s)',
    async (appliedAt) => {
      await withManagementDatabase(async (db) => {
        await db.execute({
          sql: [
            'INSERT INTO internal_api_logs',
            '(request_id, action, company_id, company_generation_id,',
            'method, path, status, request_hash, request_json,',
            'applied_at, created_at, updated_at)',
            'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          ].join(' '),
          args: [
            'request-1',
            'company.create',
            'company-1',
            'generation-1',
            'POST',
            '/api/internal/companies',
            'processing',
            'hash-1',
            '{}',
            appliedAt,
            1,
            1,
          ],
        });
        const execute = jest.fn(async () => response);
        const recover = jest.fn(async () => ({
          status: 'succeeded' as const,
          response,
        }));
        const attempt = runLoggedInternalOperation(db, {
          ...operation(execute),
          recover,
        });

        if (appliedAt === null) {
          await expect(attempt).rejects.toMatchObject({
            code: 'request_processing_state_unknown',
          });
          expect(recover).not.toHaveBeenCalled();
        } else {
          await expect(attempt).resolves.toEqual({
            alreadyProcessed: true,
            response,
          });
          expect(recover).toHaveBeenCalledTimes(1);
        }
        expect(execute).not.toHaveBeenCalled();
        const saved = await db.execute(
          "SELECT status FROM internal_api_logs WHERE request_id='request-1'",
        );
        expect(saved.rows[0]?.status).toBe(
          appliedAt === null ? 'unknown' : 'succeeded',
        );
      });
    },
  );
});
