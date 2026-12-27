import { consumeHostSensitiveVerification } from './hostSensitiveVerification';
import type { AuthSessionSnapshot } from './auth';

type ExecuteStatement = {
  sql: string;
  args: Array<string | number | null>;
};

const createSession = (
  reauthenticatedAt: number | null,
): AuthSessionSnapshot => ({
  id: 'session-1',
  company_id: 'company-1',
  actor_type: 'host',
  actor_id: 'host-1',
  csrf_token_hash: 'csrf',
  reauthenticated_at: reauthenticatedAt,
  last_seen_at: Date.now(),
  company_generation_id: 'generation-1',
});

describe('consumeHostSensitiveVerification', () => {
  test('atomically consumes a recent host verification', async () => {
    const now = Date.now();
    const execute = jest.fn(async (_statement: ExecuteStatement) => ({
      rowsAffected: 1,
    }));
    const db = { execute };
    const session = createSession(now);

    await expect(
      consumeHostSensitiveVerification(db, session, now),
    ).resolves.toBeUndefined();

    expect(execute).toHaveBeenCalledTimes(1);
    const statement = execute.mock.calls[0]?.[0];
    expect(statement).toMatchObject({ args: ['session-1', now] });
    expect(statement?.sql).toContain('UPDATE sessions');
    expect(statement?.sql).toContain('SET reauthenticated_at = NULL');
    expect(statement?.sql).toContain('WHERE id = ?');
    expect(statement?.sql).toContain('revoked_at IS NULL');
    expect(statement?.sql).toContain('reauthenticated_at = ?');
  });

  test('rejects when the atomic verification consume no longer matches', async () => {
    const now = Date.now();
    const execute = jest.fn(async () => ({ rowsAffected: 0 }));
    const db = { execute };
    const session = createSession(now);

    await expect(
      consumeHostSensitiveVerification(db, session, now),
    ).rejects.toMatchObject({ code: 'host_reauth_required', status: 403 });
    expect(execute).toHaveBeenCalledTimes(1);
  });

  test('rejects when the session has no recent host verification', async () => {
    const now = Date.now();
    const execute = jest.fn(async () => ({ rowsAffected: 1 }));
    const db = { execute };
    const session = createSession(null);

    await expect(
      consumeHostSensitiveVerification(db, session, now),
    ).rejects.toMatchObject({ code: 'host_reauth_required', status: 403 });
    expect(execute).not.toHaveBeenCalled();
  });

  test('rejects a verification at the exact 30-second expiry boundary', async () => {
    const now = Date.now();
    const execute = jest.fn(async () => ({ rowsAffected: 1 }));
    const db = { execute };
    const session = createSession(now - 30_000);

    await expect(
      consumeHostSensitiveVerification(db, session, now),
    ).rejects.toMatchObject({ code: 'host_reauth_required', status: 403 });
    expect(execute).not.toHaveBeenCalled();
  });

  test('rejects an expired verification before attempting consumption', async () => {
    const now = Date.now();
    const execute = jest.fn(async () => ({ rowsAffected: 1 }));
    const db = { execute };
    const session = createSession(now - 31_000);

    await expect(
      consumeHostSensitiveVerification(db, session, now),
    ).rejects.toMatchObject({ code: 'host_reauth_required', status: 403 });
    expect(execute).not.toHaveBeenCalled();
  });
});
