import {
  assertCompanyGenerationCurrent,
  assertValidCompanyGenerationId,
  isSupersededCompanyGenerationErrorCode,
  readCompanyGenerationSnapshot,
} from './companyGeneration';
import { createTestDbClient } from './db/testClient';

const makeDb = (row: Record<string, unknown> | null) =>
  createTestDbClient({
    execute: async () => ({ rows: row ? [row] : [], rowsAffected: 0 }),
  });

const expectSyncErrorCode = (run: () => unknown, code: string) => {
  try {
    run();
    throw new Error(`Expected error code: ${code}`);
  } catch (error) {
    expect(error).toMatchObject({ code });
  }
};

describe('company generation snapshots', () => {
  test('validates generation identifiers explicitly', () => {
    expect(assertValidCompanyGenerationId('company_generation_abc-123')).toBe(
      'company_generation_abc-123',
    );
    expectSyncErrorCode(
      () => assertValidCompanyGenerationId(''),
      'company_generation_required',
    );
    expectSyncErrorCode(
      () => assertValidCompanyGenerationId('generation without prefix'),
      'invalid_company_generation_id',
    );
  });

  test('owns the superseded-generation error classification', () => {
    expect(isSupersededCompanyGenerationErrorCode('company_not_found')).toBe(
      true,
    );
    expect(
      isSupersededCompanyGenerationErrorCode('company_generation_mismatch'),
    ).toBe(true);
    expect(
      isSupersededCompanyGenerationErrorCode('company_delete_in_progress'),
    ).toBe(false);
    expect(isSupersededCompanyGenerationErrorCode(null)).toBe(false);
  });

  test('reads the current company generation and rejects destructive lifecycle states by default', async () => {
    const active = makeDb({
      id: 'company-1',
      generation_id: 'company_generation_current',
      status: 'active',
      delete_state: null,
    });
    await expect(
      readCompanyGenerationSnapshot(active, 'company-1'),
    ).resolves.toEqual({
      companyId: 'company-1',
      companyGenerationId: 'company_generation_current',
      status: 'active',
      deleteState: null,
    });

    const deleting = makeDb({
      id: 'company-1',
      generation_id: 'company_generation_current',
      status: 'inactive',
      delete_state: 'deleting',
    });
    await expect(
      readCompanyGenerationSnapshot(deleting, 'company-1'),
    ).rejects.toMatchObject({ code: 'company_delete_in_progress' });
  });

  test('rejects stale generation snapshots', async () => {
    const db = makeDb({
      id: 'company-1',
      generation_id: 'company_generation_new',
      status: 'active',
      delete_state: null,
    });
    await expect(
      assertCompanyGenerationCurrent(db, {
        companyId: 'company-1',
        expectedCompanyGenerationId: 'company_generation_old',
      }),
    ).rejects.toMatchObject({ code: 'company_generation_mismatch' });
  });
});
