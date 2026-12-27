import { createTestDbClient } from '../db/testClient';
import { assertSessionSnapshotCurrent } from './sessionSnapshot';
import type { SessionActorType } from './session';
import type { SessionSnapshot } from './sessionSnapshot';

const createSession = (actorType: SessionActorType): SessionSnapshot => ({
  id: 'session-1',
  company_id: 'company-1',
  actor_type: actorType,
  actor_id: `${actorType}-1`,
  company_generation_id: 'generation-1',
});

const makeDb = ({
  actorType,
  current,
}: {
  actorType: SessionActorType;
  current: boolean;
}) =>
  createTestDbClient({
    execute: async ({ sql, args }: { sql: string; args?: unknown[] }) => {
      const actorTable = actorType === 'host' ? 'hosts' : 'users';
      expect(sql).toContain(`INNER JOIN ${actorTable}`);
      expect(sql).toContain('AND s.revoked_at IS NULL');
      expect(sql).toContain('AND s.expires_at > ?');
      expect(sql).toContain('AND c.generation_id = ?');
      expect(sql).toContain("AND c.status = 'active'");
      expect(sql).toContain('AND c.delete_state IS NULL');
      expect(sql).toContain('AND a.is_active = 1');
      expect(args).toEqual(['session-1', 100, 'generation-1']);
      return { rows: current ? [{ id: 'session-1' }] : [], rowsAffected: 0 };
    },
  });

describe('session snapshot validation', () => {
  test.each(['host', 'user'] as const)(
    'accepts a current active %s session and company generation',
    async (actorType) => {
      const session = createSession(actorType);
      await expect(
        assertSessionSnapshotCurrent(
          makeDb({ actorType, current: true }),
          session,
          { now: 100 },
        ),
      ).resolves.toBe(session);
    },
  );

  test('rejects a stale session snapshot', async () => {
    const session = createSession('host');
    await expect(
      assertSessionSnapshotCurrent(
        makeDb({ actorType: 'host', current: false }),
        session,
        { now: 100 },
      ),
    ).rejects.toMatchObject({ code: 'session_state_changed' });
  });
});
