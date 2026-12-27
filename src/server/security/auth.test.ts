import { createTestDbClient } from '../db/testClient';
import { writeSecurityEventBestEffort } from './securityEvents';
import type { AuthSessionSnapshot } from './auth';
import { requireHostSession, requireSession, revokeSession } from './auth';
import { hashCsrfToken, SESSION_IDLE_TTL_MS } from './session';
import type { ApiRequest } from '../http';

jest.mock('./securityEvents', () => ({
  writeSecurityEventBestEffort: jest.fn(),
}));

const mockedWriteSecurityEventBestEffort = jest.mocked(
  writeSecurityEventBestEffort,
);

describe('session revocation', () => {
  beforeEach(() => {
    mockedWriteSecurityEventBestEffort.mockReset();
  });

  test('revokes and records the requested security event in one transaction', async () => {
    const execute = jest.fn().mockResolvedValue({ rows: [], rowsAffected: 1 });
    const commit = jest.fn().mockResolvedValue(undefined);
    const rollback = jest.fn().mockResolvedValue(undefined);
    const close = jest.fn();
    const tx = { execute, commit, rollback, close };
    const transaction = jest.fn().mockResolvedValue(tx);
    const db = createTestDbClient({ transaction });
    const session: AuthSessionSnapshot = {
      id: 'session-1',
      company_id: 'company-1',
      company_generation_id: 'generation-1',
      actor_type: 'user',
      actor_id: 'user-1',
      csrf_token_hash: 'csrf-hash',
      reauthenticated_at: null,
      last_seen_at: 100,
    };
    mockedWriteSecurityEventBestEffort.mockResolvedValue({
      stored: true,
      queued: false,
    });

    await expect(
      revokeSession(db, session, {
        action: 'auth.logout',
        outcome: 'success',
        now: 1234,
      }),
    ).resolves.toBe(true);

    expect(transaction).toHaveBeenCalledWith('write');
    expect(execute).toHaveBeenCalledWith({
      sql: 'UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL',
      args: [1234, 'session-1'],
    });
    expect(mockedWriteSecurityEventBestEffort).toHaveBeenCalledWith(tx, {
      companyId: 'company-1',
      companyGenerationId: 'generation-1',
      actorType: 'user',
      actorId: 'user-1',
      action: 'auth.logout',
      outcome: 'success',
    });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(rollback).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);
  });

  test('does not write a duplicate event when the session was already revoked', async () => {
    const execute = jest.fn().mockResolvedValue({ rows: [], rowsAffected: 0 });
    const commit = jest.fn().mockResolvedValue(undefined);
    const rollback = jest.fn().mockResolvedValue(undefined);
    const close = jest.fn();
    const tx = { execute, commit, rollback, close };
    const db = createTestDbClient({
      transaction: jest.fn().mockResolvedValue(tx),
    });
    const session: AuthSessionSnapshot = {
      id: 'session-1',
      company_id: 'company-1',
      company_generation_id: 'generation-1',
      actor_type: 'host',
      actor_id: 'host-1',
      csrf_token_hash: 'csrf-hash',
      reauthenticated_at: null,
      last_seen_at: 100,
    };

    await expect(
      revokeSession(db, session, {
        action: 'auth.session.idle_expired',
        now: 1234,
      }),
    ).resolves.toBe(false);

    expect(mockedWriteSecurityEventBestEffort).not.toHaveBeenCalled();
    expect(commit).toHaveBeenCalledTimes(1);
    expect(rollback).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe('session authorization boundaries', () => {
  const csrfToken = 'csrf-token';
  const createRequest = (
    method: 'GET' | 'POST',
    suppliedCsrf?: string,
  ): ApiRequest => ({
    method,
    query: {},
    body: null,
    headers: {
      cookie: 'tna_session=test-token',
      ...(suppliedCsrf ? { 'x-tna-csrf': suppliedCsrf } : {}),
    },
  });
  const createSessionDb = (actorType: 'host' | 'user' = 'host') => {
    const execute = jest.fn(async ({ sql }: { sql: string }) => ({
      rows: sql.includes('WHERE s.token_hash')
        ? [
            {
              id: 'session-1',
              company_id: 'company-1',
              actor_type: actorType,
              actor_id: actorType + '-1',
              csrf_token_hash: hashCsrfToken(csrfToken),
              reauthenticated_at: null,
              last_seen_at: Date.now(),
              company_generation_id: 'generation-1',
            },
          ]
        : [{ id: 'session-1' }],
      rowsAffected: 0,
    }));
    return { db: createTestDbClient({ execute }), execute };
  };

  test('a User session cannot enter Host-only actions', async () => {
    const { db } = createSessionDb('user');
    await expect(
      requireHostSession(db, createRequest('GET'), {
        companyId: 'company-1',
      }),
    ).rejects.toMatchObject({ status: 403, code: 'actor_type_forbidden' });
  });

  test('a Host session cannot access another company', async () => {
    const { db } = createSessionDb();
    await expect(
      requireHostSession(db, createRequest('GET'), {
        companyId: 'company-2',
      }),
    ).rejects.toMatchObject({ status: 403, code: 'company_forbidden' });
  });

  test.each([undefined, 'invalid-csrf'])(
    'rejects an unsafe request with missing or incorrect CSRF (%s)',
    async (csrf) => {
      const { db } = createSessionDb();
      await expect(
        requireSession(db, createRequest('POST', csrf), {
          companyId: 'company-1',
        }),
      ).rejects.toMatchObject({ status: 403, code: 'csrf_invalid' });
    },
  );

  test('accepts a current Host session with the correct company and CSRF', async () => {
    const { db } = createSessionDb();
    await expect(
      requireHostSession(db, createRequest('POST', csrfToken), {
        companyId: 'company-1',
      }),
    ).resolves.toMatchObject({
      id: 'session-1',
      company_id: 'company-1',
      actor_type: 'host',
    });
  });
});

describe('Host and User idle session boundaries', () => {
  const now = 2_000_000_000_000;
  const request: ApiRequest = {
    method: 'GET',
    query: {},
    headers: { cookie: 'tna_session=test-token' },
    body: undefined,
  };

  test.each(['host', 'user'] as const)(
    'revokes %s sessions at the exact seven-day idle threshold',
    async (actorType) => {
      const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
      mockedWriteSecurityEventBestEffort.mockReset();
      mockedWriteSecurityEventBestEffort.mockResolvedValue({
        stored: true,
        queued: false,
      });
      const execute = jest.fn().mockResolvedValue({
        rows: [
          {
            id: 'session-1',
            company_id: 'company-1',
            company_generation_id: 'generation-1',
            actor_type: actorType,
            actor_id: `${actorType}-1`,
            csrf_token_hash: 'csrf-hash',
            reauthenticated_at: null,
            last_seen_at: now - SESSION_IDLE_TTL_MS,
          },
        ],
        rowsAffected: 0,
      });
      const txExecute = jest.fn().mockResolvedValue({
        rows: [],
        rowsAffected: 1,
      });
      const tx = {
        execute: txExecute,
        commit: jest.fn().mockResolvedValue(undefined),
        rollback: jest.fn().mockResolvedValue(undefined),
        close: jest.fn(),
      };
      const transaction = jest.fn().mockResolvedValue(tx);
      const db = createTestDbClient({ execute, transaction });

      try {
        await expect(requireSession(db, request)).rejects.toMatchObject({
          status: 401,
          code: 'session_idle_expired',
        });
        expect(transaction).toHaveBeenCalledWith('write');
        expect(txExecute).toHaveBeenCalledWith({
          sql: 'UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL',
          args: [now, 'session-1'],
        });
        expect(mockedWriteSecurityEventBestEffort).toHaveBeenCalledWith(
          tx,
          expect.objectContaining({
            action: 'auth.session.idle_expired',
            actorType,
            actorId: `${actorType}-1`,
          }),
        );
        expect(tx.commit).toHaveBeenCalledTimes(1);
        expect(tx.rollback).not.toHaveBeenCalled();
        expect(tx.close).toHaveBeenCalledTimes(1);
      } finally {
        clock.mockRestore();
      }
    },
  );

  test('still accepts an active session one millisecond before the idle deadline', async () => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
    const execute = jest.fn(async ({ sql }: { sql: string }) => ({
      rows: sql.includes('WHERE s.token_hash')
        ? [
            {
              id: 'session-1',
              company_id: 'company-1',
              company_generation_id: 'generation-1',
              actor_type: 'host',
              actor_id: 'host-1',
              csrf_token_hash: 'csrf-hash',
              reauthenticated_at: null,
              last_seen_at: now - SESSION_IDLE_TTL_MS + 1,
            },
          ]
        : [{ id: 'session-1' }],
      rowsAffected: 1,
    }));
    const db = createTestDbClient({ execute });

    try {
      await expect(requireSession(db, request)).resolves.toMatchObject({
        actor_type: 'host',
        id: 'session-1',
      });
      expect(
        execute.mock.calls.some(([statement]) =>
          statement.sql.includes('SET revoked_at'),
        ),
      ).toBe(false);
    } finally {
      clock.mockRestore();
    }
  });
});
