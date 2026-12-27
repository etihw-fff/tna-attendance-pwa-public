import {
  deleteAdminAuditLogsForCompanyGenerations,
  deleteAdminSecurityEventsForCompanyGenerations,
  shouldDropAdminSecurityPayload,
  shouldDropCompanyAdminAuditPayload,
} from './auditGuards';
import { createTestDbClient } from '../db/testClient';

const createGenerationLookupDb = ({
  currentDeleteState = null,
  replacements = {},
}: {
  currentDeleteState?: string | null;
  replacements?: Record<string, string>;
} = {}) => {
  const execute = jest.fn(
    async (statement: string | { sql?: unknown; args?: unknown[] }) => {
      const sql =
        typeof statement === 'string' ? statement : String(statement.sql || '');
      const args = typeof statement === 'string' ? [] : statement.args || [];
      const generationId = String(args[0] || '');

      if (sql.includes('FROM companies')) {
        return {
          rows:
            generationId === 'company_generation_current'
              ? [{ delete_state: currentDeleteState }]
              : [],
          rowsAffected: 0,
        };
      }
      if (
        sql.includes('FROM company_generation_history') &&
        sql.includes('WHERE generation_id = ?')
      ) {
        const replacementGenerationId = replacements[generationId];
        return {
          rows: replacementGenerationId
            ? [{ replacement_generation_id: replacementGenerationId }]
            : [],
          rowsAffected: 0,
        };
      }
      throw new Error(`Unexpected generation guard SQL: ${sql}`);
    },
  );
  return createTestDbClient({ execute });
};

describe('Admin audit generation guards', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('uses the explicit company generation for Admin Security Event delivery', async () => {
    const db = createGenerationLookupDb();

    await expect(
      shouldDropAdminSecurityPayload(db, {
        companyGenerationId: 'company_generation_current',
      }),
    ).resolves.toBe(false);

    await expect(
      shouldDropAdminSecurityPayload(db, {
        companyGenerationId: 'company_generation_stale',
      }),
    ).resolves.toBe(true);
  });

  test('preserves queued audit delivery for a generation replaced under the same company id', async () => {
    const db = createGenerationLookupDb({
      replacements: {
        company_generation_old: 'company_generation_current',
      },
    });

    await expect(
      shouldDropCompanyAdminAuditPayload(db, {
        targetType: 'company',
        companyGenerationId: 'company_generation_old',
      }),
    ).resolves.toBe(false);

    await expect(
      shouldDropAdminSecurityPayload(db, {
        companyGenerationId: 'company_generation_old',
      }),
    ).resolves.toBe(false);
  });

  test('drops replaced-generation delivery once the current replacement is being deleted', async () => {
    const db = createGenerationLookupDb({
      currentDeleteState: 'deleting',
      replacements: {
        company_generation_old: 'company_generation_current',
      },
    });

    await expect(
      shouldDropCompanyAdminAuditPayload(db, {
        targetType: 'company',
        companyGenerationId: 'company_generation_old',
      }),
    ).resolves.toBe(true);
  });

  test('uses the explicit audit generation without inspecting snapshots', async () => {
    const db = createGenerationLookupDb();

    await expect(
      shouldDropCompanyAdminAuditPayload(db, {
        targetType: 'company',
        companyGenerationId: 'company_generation_stale',
      }),
    ).resolves.toBe(true);
  });

  test('rejects non-string generation ids instead of coercing persisted payloads', async () => {
    const db = createGenerationLookupDb();

    await expect(
      shouldDropAdminSecurityPayload(db, {
        companyGenerationId: 123,
      }),
    ).rejects.toThrow('Admin event companyGenerationId must be a string');

    await expect(
      shouldDropCompanyAdminAuditPayload(db, {
        targetType: 'company',
        companyGenerationId: true,
      }),
    ).rejects.toThrow('Admin event companyGenerationId must be a string');
  });

  test('deletes Admin audit and security rows directly by generation columns', async () => {
    const execute = jest.fn(async (_statement: string | { sql?: unknown }) => ({
      rows: [],
      rowsAffected: 2,
    }));
    const db = createTestDbClient({ execute });
    const generations = [
      {
        ownerGenerationId: 'company_generation_current',
      },
    ];

    await expect(
      deleteAdminAuditLogsForCompanyGenerations(db, generations),
    ).resolves.toBe(2);
    await expect(
      deleteAdminSecurityEventsForCompanyGenerations(db, generations),
    ).resolves.toBe(2);

    expect(execute).toHaveBeenCalledTimes(2);
    const auditStatement = execute.mock.calls[0]?.[0];
    const securityStatement = execute.mock.calls[1]?.[0];
    const auditSql =
      typeof auditStatement === 'string'
        ? auditStatement
        : String(auditStatement?.sql || '');
    const securitySql =
      typeof securityStatement === 'string'
        ? securityStatement
        : String(securityStatement?.sql || '');
    expect(auditSql).toContain('DELETE FROM admin_audit_logs');
    expect(auditSql).toContain('company_generation_id');
    expect(securitySql).toContain('DELETE FROM security_events');
    expect(securitySql).toContain('company_generation_id');
    expect(auditSql).not.toContain('json_extract');
    expect(securitySql).not.toContain('json_extract');
  });
});
