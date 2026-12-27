/** @jest-environment node */

import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { readSchemaSql, runSqlScript } from '../db/schema';
import { createTestDbClient } from '../db/testClient';
import type { DbClient } from '../db/types';
import { ApiError } from '../http';
import {
  deleteCompanyDatabaseWithCleanupRecord,
  ensureCompanyDatabaseCleanupRecord,
  retryPendingCompanyDatabaseCleanups,
} from './companyDatabaseCleanup';
import { recoverStaleCompanyDeletesGenerationBound } from './staleCompanyDeleteRecovery';

const generation = 'company_generation_recovery_test';

const withManagementDb = async (
  action: (db: DbClient) => Promise<void>,
): Promise<void> => {
  const file = path.join(tmpdir(), 'tna-recovery-' + randomUUID() + '.db');
  const sqlite = createClient({ url: 'file:' + file });
  try {
    await runSqlScript(sqlite, await readSchemaSql('management.sql'));
    await sqlite.execute({
      sql: 'INSERT INTO companies(id, generation_id, name) VALUES(?, ?, ?)',
      args: ['company-1', generation, 'Company One'],
    });
    const db = createTestDbClient({
      execute: sqlite.execute.bind(sqlite),
      transaction: sqlite.transaction.bind(sqlite),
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

describe('Physical company database cleanup with real SQLite', () => {
  test('retries failed deletion only until completed', async () => {
    await withManagementDb(async (db) => {
      let attempts = 0;
      const deleteDatabase = jest.fn(async (name: unknown) => {
        attempts += 1;
        if (attempts === 1) throw new Error('provider_unavailable');
        return { dbName: String(name), notFound: false };
      });
      const options = {
        companyId: 'company-1',
        companyGenerationId: generation,
        operation: 'company.replace.old_database',
        dbName: 'orphan-db',
        deleteDatabase,
      };
      const failed = await deleteCompanyDatabaseWithCleanupRecord(db, options);
      expect(failed).toMatchObject({ claimed: true, pending: true });
      const retry = await retryPendingCompanyDatabaseCleanups(db, {
        deleteDatabase,
      });
      expect(retry).toMatchObject({
        attempted: 1,
        completed: 1,
        failed: 0,
        pending: 0,
      });
      const history = await db.execute(
        'SELECT status, attempt_count FROM company_database_cleanups',
      );
      expect(history.rows[0]?.status).toBe('completed');
      expect(history.rows[0]?.attempt_count).toBe(2);
      const again = await retryPendingCompanyDatabaseCleanups(db, {
        deleteDatabase,
      });
      expect(again.attempted).toBe(0);
      expect(deleteDatabase).toHaveBeenCalledTimes(2);
    });
  });

  test('maintenance skips an active provisioning claim', async () => {
    await withManagementDb(async (db) => {
      const options = {
        companyId: 'company-1',
        companyGenerationId: generation,
        operation: 'company.create.rollback',
        dbName: 'provisioning-db',
      };
      await ensureCompanyDatabaseCleanupRecord(db, options);
      const deleteDatabase = jest.fn(async (name: unknown) => ({
        dbName: String(name),
        notFound: false,
      }));
      const maintenance = await retryPendingCompanyDatabaseCleanups(db, {
        deleteDatabase,
      });
      expect(maintenance).toMatchObject({ selected: 0, pending: 1 });
      expect(deleteDatabase).not.toHaveBeenCalled();
      const rollback = await deleteCompanyDatabaseWithCleanupRecord(db, {
        ...options,
        deleteDatabase,
      });
      expect(rollback).toMatchObject({ claimed: true, pending: false });
      expect(deleteDatabase).toHaveBeenCalledTimes(1);
    });
  });
});

describe('Stale company deletion recovery with real SQLite', () => {
  test('reclaims only expired company deletion claims', async () => {
    await withManagementDb(async (db) => {
      const now = Date.now();
      await db.execute({
        sql: [
          "UPDATE companies SET status='inactive', delete_state='deleting',",
          'delete_claim_token=?, delete_claim_expires_at=? WHERE id=?',
        ].join(' '),
        args: ['expired-claim', now - 1_000, 'company-1'],
      });
      await db.execute({
        sql: [
          'INSERT INTO companies(id, generation_id, name, status,',
          'delete_state, delete_claim_token, delete_claim_expires_at)',
          "VALUES('company-2', ?, 'Other', 'inactive', 'deleting', ?, ?)",
        ].join(' '),
        args: ['company_generation_other', 'active-claim', now + 60_000],
      });
      const recovered = await recoverStaleCompanyDeletesGenerationBound(db, {
        now,
      });
      expect(recovered).toMatchObject({
        selected: 1,
        recovered: 1,
        failed: 0,
      });
      const remaining = await db.execute('SELECT id FROM companies');
      expect(remaining.rows).toHaveLength(1);
      expect(remaining.rows[0]?.id).toBe('company-2');
    });
  });

  test('treats a superseded generation as non-fatal', async () => {
    await withManagementDb(async (db) => {
      await db.execute({
        sql: [
          "UPDATE companies SET status='inactive', delete_state='deleting',",
          'delete_claim_token=?, delete_claim_expires_at=? WHERE id=?',
        ].join(' '),
        args: ['expired-claim', Date.now() - 1_000, 'company-1'],
      });
      const deleteCompany = jest.fn(async () => {
        throw new ApiError(
          409,
          'generation changed',
          'company_generation_mismatch',
        );
      });
      const result = await recoverStaleCompanyDeletesGenerationBound(db, {
        deleteCompany,
      });
      expect(result).toMatchObject({
        selected: 1,
        recovered: 0,
        superseded: 1,
        failed: 0,
      });
      expect(deleteCompany).toHaveBeenCalledTimes(1);
      const remaining = await db.execute('SELECT id FROM companies');
      expect(remaining.rows).toHaveLength(1);
    });
  });
});
