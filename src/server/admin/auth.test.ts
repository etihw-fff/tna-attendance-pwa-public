import { createTestDbClient } from '../db/testClient';
import { ApiError } from '../http';
import type { ApiRequest } from '../http';
import { writeAdminSecurityEventBestEffort } from '../security/securityEvents';
import {
  ADMIN_SESSION_IDLE_TTL_MS,
  requireAdminSession,
  revokeAdminSession,
  revokeAllAdminSessions,
} from './auth';

jest.mock('../db/adminSchema', () => ({
  assertAdminSchemaReady: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../security/securityEvents', () => ({
  writeAdminSecurityEventBestEffort: jest.fn(),
}));

const mockedWriteAdminSecurityEventBestEffort = jest.mocked(
  writeAdminSecurityEventBestEffort,
);

describe('admin session revocation', () => {
  beforeEach(() => {
    mockedWriteAdminSecurityEventBestEffort.mockReset();
  });

  test('keeps the session revoked when security event delivery is unavailable', async () => {
    const execute = jest.fn().mockResolvedValue({ rows: [], rowsAffected: 1 });
    const db = createTestDbClient({ execute });
    mockedWriteAdminSecurityEventBestEffort.mockResolvedValue({
      stored: false,
      queued: false,
      error: 'delivery unavailable',
    });

    await expect(
      revokeAdminSession(db, {
        sessionId: 'admin-session-1',
        action: 'admin.logout',
        now: 1234,
      }),
    ).resolves.toBe(true);

    expect(execute).toHaveBeenCalledWith({
      sql: 'UPDATE admin_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL',
      args: [1234, 'admin-session-1'],
    });
    expect(mockedWriteAdminSecurityEventBestEffort).toHaveBeenCalledWith(db, {
      sessionId: 'admin-session-1',
      action: 'admin.logout',
      outcome: 'info',
    });
  });

  test('revokes all admin sessions through the shared owner', async () => {
    const execute = jest.fn().mockResolvedValue({ rows: [], rowsAffected: 3 });
    const db = createTestDbClient({ execute });

    await expect(revokeAllAdminSessions(db, { now: 4321 })).resolves.toBe(3);

    expect(execute).toHaveBeenCalledWith({
      sql: 'UPDATE admin_sessions SET revoked_at=? WHERE revoked_at IS NULL',
      args: [4321],
    });
  });
});

describe('admin idle session boundary', () => {
  test('expires the session at the exact 30-minute idle threshold', async () => {
    const now = 2_000_000_000_000;
    const dateNow = jest.spyOn(Date, 'now').mockReturnValue(now);
    const execute = jest
      .fn()
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'admin-session-1',
            csrf_token_hash: 'csrf-hash',
            last_seen_at: now - ADMIN_SESSION_IDLE_TTL_MS,
          },
        ],
        rowsAffected: 0,
      })
      .mockResolvedValueOnce({ rows: [], rowsAffected: 1 });
    const db = createTestDbClient({ execute });
    const req: ApiRequest = {
      method: 'GET',
      query: {},
      headers: { cookie: 'tna_admin_session=session-token' },
      body: undefined,
    };
    mockedWriteAdminSecurityEventBestEffort.mockResolvedValue({
      stored: true,
      queued: false,
    });

    try {
      await expect(requireAdminSession(db, req)).rejects.toMatchObject<
        Partial<ApiError>
      >({
        status: 401,
        code: 'admin_session_idle_expired',
      });
      expect(execute).toHaveBeenNthCalledWith(2, {
        sql: 'UPDATE admin_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL',
        args: [now, 'admin-session-1'],
      });
    } finally {
      dateNow.mockRestore();
    }
  });
});
