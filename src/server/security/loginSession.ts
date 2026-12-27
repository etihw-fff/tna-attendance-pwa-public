import { runBestEffort } from '../bestEffort';
import { ApiError } from '../http';
import { createLoginKey, readLoginNameOwner } from '../loginNames';
import {
  hashPin,
  isLegacyPinHash,
  verifyPin,
  verifyPinWithDummyHash,
} from './pin';
import { assertSessionSnapshotCurrent } from './sessionSnapshot';
import type { SessionSnapshot } from './sessionSnapshot';
import { readCompanyPolicyAfterSchemaReady } from '../companyPolicy';
import {
  readCompanyDeleteState,
  readCompanyStatus,
} from '../companyGeneration';
import type { CompanyDeleteState, CompanyStatus } from '../companyGeneration';
import { assertManagementSchemaReady } from '../db/managementSchema';
import {
  readRequiredDbBoolean,
  readRequiredDbEnum,
  readRequiredDbNonEmptyString,
} from '../db/rowValues';
import { writeSecurityEventBestEffort } from './securityEvents';
import { createSessionRecord } from './session';
import { consumePasskeyAuthentication } from './passkeyStore';
import type { PasskeyCredential } from './passkeyStore';
import { runManagementCompanyWriteTransaction } from '../companyWriteTransaction';
import {
  assertHostLoginRateLimit,
  clearHostLoginFailures,
  recordHostLoginFailure,
} from './loginRateLimit';
import type { DbClient, DbExecutor } from '../db/types';
import type { SessionActorType } from './session';
import { SESSION_ACTOR_TYPES } from '../../utils/runtimeContracts';

export const invalidLoginCredentials = () =>
  new ApiError(401, 'user名またはPINが違います', 'invalid_credentials');
const loginCompanySuspended = () =>
  new ApiError(
    403,
    'この会社は現在利用できません。契約状況は購入サイトで確認してください。',
    'company_suspended',
  );

export type LoginActor = {
  id: string;
  company_id: string;
  display_name: string;
  login_name: string;
  actor_type: SessionActorType;
};

export type CurrentLoginActor = LoginActor & {
  pin_hash: string;
  is_active: boolean;
  company_status: CompanyStatus;
  company_delete_state: CompanyDeleteState | null;
  company_generation_id: string;
};

const parseCurrentLoginActor = (
  row: Record<string, unknown> | undefined,
  actorType: SessionActorType,
): CurrentLoginActor | null => {
  if (!row) return null;
  return {
    id: readRequiredDbNonEmptyString(row.id, 'login_actor.id'),
    company_id: readRequiredDbNonEmptyString(
      row.company_id,
      'login_actor.company_id',
    ),
    display_name: readRequiredDbNonEmptyString(
      row.display_name,
      'login_actor.display_name',
    ),
    login_name: readRequiredDbNonEmptyString(
      row.login_name,
      'login_actor.login_name',
    ),
    actor_type: actorType,
    pin_hash: readRequiredDbNonEmptyString(
      row.pin_hash,
      'login_actor.pin_hash',
    ),
    is_active: readRequiredDbBoolean(row.is_active, 'login_actor.is_active'),
    company_status: readCompanyStatus(row.company_status),
    company_delete_state: readCompanyDeleteState(row.company_delete_state),
    company_generation_id: readRequiredDbNonEmptyString(
      row.company_generation_id,
      'companies.generation_id',
    ),
  };
};

const createSessionActorPayload = async (db: DbExecutor, actor: LoginActor) => {
  const companyPolicy = await readCompanyPolicyAfterSchemaReady(
    db,
    actor.company_id,
  );
  const shared = {
    companyId: actor.company_id,
    companyName: companyPolicy.name,
    companyClosingDayEnabled: companyPolicy.closingDayEnabled,
    companyClosingDay: companyPolicy.closingDay,
    companyPlanCode: companyPolicy.planCode,
    companyPlanLabel: companyPolicy.planLabel,
    companyTimeRoundingEnabled: companyPolicy.timeRoundingEnabled,
    companyTimeRoundingMinutes: companyPolicy.timeRoundingMinutes,
    companyBreakInputMode: companyPolicy.breakInputMode,
    companyBreakPresetMinutes: companyPolicy.breakPresetMinutes,
    companyOvertimeFeatureEnabled: companyPolicy.overtimeFeatureEnabled,
    companyOvertimeEnabled: companyPolicy.overtimeEnabled,
    companyOvertimeStartTime: companyPolicy.overtimeStartTime,
    companyOvertimePolicies: companyPolicy.overtimePolicies,
  };
  return actor.actor_type === 'host'
    ? {
        role: 'host' as const,
        hostId: actor.id,
        displayName: actor.display_name,
        loginName: actor.login_name,
        ...shared,
      }
    : {
        role: 'user' as const,
        userId: actor.id,
        displayName: actor.display_name,
        ...shared,
      };
};

const persistLoginSession = async (
  tx: DbExecutor,
  actor: LoginActor,
  companyGenerationId: string,
  action: string,
) => {
  const session = createSessionRecord({
    companyId: actor.company_id,
    actorType: actor.actor_type,
    actorId: actor.id,
  });
  const payload = await createSessionActorPayload(tx, actor);
  await tx.execute({
    sql: `INSERT INTO sessions (id, company_id, actor_type, actor_id, token_hash, csrf_token_hash, expires_at, revoked_at, reauthenticated_at, created_at, last_seen_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`,
    args: [
      session.id,
      session.companyId,
      session.actorType,
      session.actorId,
      session.tokenHash,
      session.csrfTokenHash,
      session.expiresAt,
      session.createdAt,
      session.createdAt,
    ],
  });
  await writeSecurityEventBestEffort(tx, {
    companyId: actor.company_id,
    companyGenerationId: companyGenerationId,
    actorType: actor.actor_type,
    actorId: actor.id,
    action,
    outcome: 'success',
  });
  return { session, payload };
};

const createAtomicLoginSession = async (
  db: DbClient,
  {
    actor,
    expectedPinHash,
    loginKey,
  }: {
    actor: LoginActor;
    expectedPinHash: string;
    loginKey: string;
  },
) => {
  await assertManagementSchemaReady(db);
  const tx = await db.transaction('write');
  let committed = false;
  try {
    const currentLogin = await readLoginNameOwner(tx, loginKey);
    if (!currentLogin) throw invalidLoginCredentials();

    if (
      currentLogin.actorType !== actor.actor_type ||
      currentLogin.actorId !== actor.id ||
      currentLogin.companyId !== actor.company_id
    ) {
      throw invalidLoginCredentials();
    }

    const table = actor.actor_type === 'host' ? 'hosts' : 'users';
    const result = await tx.execute({
      sql: `SELECT a.id, a.company_id, a.display_name, a.login_name, a.pin_hash, a.is_active,
                   c.status AS company_status, c.delete_state AS company_delete_state, c.generation_id AS company_generation_id
            FROM ${table} a INNER JOIN companies c ON c.id=a.company_id
            WHERE a.id=? AND a.company_id=? LIMIT 1`,
      args: [actor.id, actor.company_id],
    });
    const current = parseCurrentLoginActor(result.rows[0], actor.actor_type);
    if (!current || !current.is_active || current.pin_hash !== expectedPinHash)
      throw invalidLoginCredentials();
    if (
      current.company_status !== 'active' ||
      current.company_delete_state !== null
    )
      throw loginCompanySuspended();
    const { session, payload } = await persistLoginSession(
      tx,
      current,
      current.company_generation_id,
      'auth.login',
    );
    if (current.actor_type === 'host') {
      await clearHostLoginFailures(tx, current);
    }
    await tx.commit();
    committed = true;
    return { session, payload };
  } finally {
    if (!committed) {
      await runBestEffort('transaction_rollback_failed', () => tx.rollback(), {
        source: 'src/server/security/loginSession.ts',
      });
    }
    tx.close();
  }
};

type LoginLookupRow = {
  actor_type: SessionActorType;
  actor_id: string;
  company_id: string;
  company_generation_id: string;
};
type LoginFailureContext = {
  companyId: string;
  companyGenerationId: string;
  actorType: SessionActorType;
  actorId: string;
};

const parseLoginLookupRow = (
  row: Record<string, unknown> | undefined,
): LoginLookupRow | null => {
  if (!row) return null;
  return {
    actor_type: readRequiredDbEnum(
      row.actor_type,
      'login_names.actor_type',
      SESSION_ACTOR_TYPES,
    ),
    actor_id: readRequiredDbNonEmptyString(
      row.actor_id,
      'login_names.actor_id',
    ),
    company_id: readRequiredDbNonEmptyString(
      row.company_id,
      'login_names.company_id',
    ),
    company_generation_id: readRequiredDbNonEmptyString(
      row.company_generation_id,
      'companies.generation_id',
    ),
  };
};

const writeLoginFailureEvent = async (
  db: DbExecutor,
  context: LoginFailureContext | null,
  details: unknown = {},
): Promise<void> => {
  await writeSecurityEventBestEffort(db, {
    ...(context
      ? {
          companyId: context.companyId,
          companyGenerationId: context.companyGenerationId,
          actorType: context.actorType,
          actorId: context.actorId,
        }
      : {}),
    action: 'auth.login',
    outcome: 'failure',
    details,
  });
};

export const authenticateLogin = async (
  db: DbClient,
  { loginName, pin }: { loginName: string; pin: string },
) => {
  await assertManagementSchemaReady(db);
  const loginKey = createLoginKey(loginName);
  const loginResult = await db.execute({
    sql: `SELECT ln.actor_type, ln.actor_id, ln.company_id,
                 c.generation_id AS company_generation_id
          FROM login_names ln
          INNER JOIN companies c ON c.id = ln.company_id
          WHERE ln.login_key=?
          LIMIT 1`,
    args: [loginKey],
  });
  const login = parseLoginLookupRow(loginResult.rows[0]);
  if (!login) {
    await verifyPinWithDummyHash(pin);
    await writeLoginFailureEvent(db, null, {
      reason: 'invalid_credentials',
    });
    throw invalidLoginCredentials();
  }
  const lookupFailureContext: LoginFailureContext = {
    companyId: login.company_id,
    companyGenerationId: login.company_generation_id,
    actorType: login.actor_type,
    actorId: login.actor_id,
  };
  const table = login.actor_type === 'host' ? 'hosts' : 'users';
  const actorResult = await db.execute({
    sql: `SELECT a.id,a.company_id,a.display_name,a.login_name,a.pin_hash,a.is_active,
                 c.status AS company_status,c.delete_state AS company_delete_state,
                 c.generation_id AS company_generation_id
          FROM ${table} a
          INNER JOIN companies c ON c.id=a.company_id
          WHERE a.id=? AND a.company_id=? LIMIT 1`,
    args: [login.actor_id, login.company_id],
  });
  const actor = parseCurrentLoginActor(actorResult.rows[0], login.actor_type);
  if (!actor || !actor.is_active) {
    await verifyPinWithDummyHash(pin);
    await writeLoginFailureEvent(db, lookupFailureContext, {
      reason: 'invalid_credentials',
    });
    throw invalidLoginCredentials();
  }
  const actorFailureContext: LoginFailureContext = {
    companyId: actor.company_id,
    companyGenerationId: actor.company_generation_id,
    actorType: actor.actor_type,
    actorId: actor.id,
  };
  if (actor.actor_type === 'host') {
    await assertHostLoginRateLimit(db, actor);
  }
  if (!(await verifyPin(pin, actor.pin_hash))) {
    if (actor.actor_type === 'host') await recordHostLoginFailure(db, actor);
    await writeLoginFailureEvent(db, actorFailureContext, {
      reason: 'invalid_credentials',
    });
    throw invalidLoginCredentials();
  }
  if (isLegacyPinHash(actor.pin_hash)) {
    const upgradedPinHash = await hashPin(pin);
    const upgraded = await db.execute({
      sql: `UPDATE ${table} SET pin_hash=? WHERE id=? AND company_id=? AND pin_hash=?`,
      args: [upgradedPinHash, actor.id, actor.company_id, actor.pin_hash],
    });
    if (upgraded.rowsAffected === 1) {
      actor.pin_hash = upgradedPinHash;
    }
  }
  if (
    actor.company_status !== 'active' ||
    actor.company_delete_state !== null
  ) {
    await writeLoginFailureEvent(db, actorFailureContext, {
      reason: 'company_suspended',
    });
    throw loginCompanySuspended();
  }
  try {
    return await createAtomicLoginSession(db, {
      actor,
      expectedPinHash: actor.pin_hash,
      loginKey,
    });
  } catch (error: unknown) {
    if (error instanceof ApiError && error.code === 'invalid_credentials') {
      await writeLoginFailureEvent(db, actorFailureContext, {
        reason: 'transaction_state_changed',
      });
    } else if (
      error instanceof ApiError &&
      error.code === 'company_suspended'
    ) {
      await writeLoginFailureEvent(db, actorFailureContext, {
        reason: 'company_suspended',
      });
    }
    throw error;
  }
};

export const readCurrentSessionPayload = async (
  db: DbExecutor,
  session: SessionSnapshot,
) => {
  const table = session.actor_type === 'host' ? 'hosts' : 'users';
  const actor = (
    await db.execute({
      sql: `SELECT display_name,login_name FROM ${table}
            WHERE id=? AND company_id=? AND is_active=1 LIMIT 1`,
      args: [session.actor_id, session.company_id],
    })
  ).rows[0];
  if (!actor) {
    throw new ApiError(
      401,
      'ログインの有効期限が切れています。再ログインしてください',
      'session_actor_inactive',
    );
  }
  const payload = await createSessionActorPayload(db, {
    id: session.actor_id,
    company_id: session.company_id,
    display_name: readRequiredDbNonEmptyString(
      actor.display_name,
      `${table}.display_name`,
    ),
    login_name: readRequiredDbNonEmptyString(
      actor.login_name,
      `${table}.login_name`,
    ),
    actor_type: session.actor_type,
  });
  await assertSessionSnapshotCurrent(db, session);
  return payload;
};

export const createVerifiedPasskeySession = async (
  db: DbClient,
  credential: PasskeyCredential,
  challenge: { challenge: string; expiresAt: number },
  newCounter: number,
) =>
  runManagementCompanyWriteTransaction(
    db,
    credential.companyId,
    async (tx) => {
      await consumePasskeyAuthentication(tx, credential, challenge, newCounter);
      const table = credential.actorType === 'host' ? 'hosts' : 'users';
      const row = (
        await tx.execute({
          sql: `SELECT display_name,login_name FROM ${table} WHERE id=? AND company_id=? AND is_active=1`,
          args: [credential.actorId, credential.companyId],
        })
      ).rows[0];
      if (!row) throw invalidLoginCredentials();
      return persistLoginSession(
        tx,
        {
          id: credential.actorId,
          company_id: credential.companyId,
          actor_type: credential.actorType,
          display_name: readRequiredDbNonEmptyString(
            row.display_name,
            'actor.display_name',
          ),
          login_name: readRequiredDbNonEmptyString(
            row.login_name,
            'actor.login_name',
          ),
        },
        credential.companyGenerationId,
        'auth.passkey.login',
      );
    },
    { expectedCompanyGenerationId: credential.companyGenerationId },
  );
