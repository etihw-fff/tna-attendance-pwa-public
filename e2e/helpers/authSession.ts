import {
  authSessionResponseSchema,
  type HostSessionWire,
  type SessionPayloadWire,
} from '../../src/client/api/schemas';

type UserSessionWire = Extract<SessionPayloadWire, { role: 'user' }>;

const companySessionDefaults = {
  companyId: 'company-1',
  companyName: 'Test Company',
  companyClosingDayEnabled: false,
  companyClosingDay: null,
  companyPlanCode: 'small' as const,
  companyPlanLabel: 'user数10人以下',
  companyTimeRoundingEnabled: false,
  companyTimeRoundingMinutes: 1,
  companyBreakInputMode: 'manual' as const,
  companyBreakPresetMinutes: [0, 60],
  companyOvertimeFeatureEnabled: false,
  companyOvertimeEnabled: false,
  companyOvertimeStartTime: '18:00',
  companyOvertimePolicies: [],
};

export const createHostSession = (
  overrides: Partial<HostSessionWire> = {},
): HostSessionWire => {
  const parsed = authSessionResponseSchema.parse({
    ok: true,
    session: {
      role: 'host',
      hostId: 'host-1',
      displayName: 'Host One',
      loginName: 'host01',
      ...companySessionDefaults,
      ...overrides,
    },
  }).session;
  if (parsed.role !== 'host') throw new Error('Expected Host session fixture');
  return parsed;
};

export const createUserSession = (
  overrides: Partial<UserSessionWire> = {},
): UserSessionWire => {
  const parsed = authSessionResponseSchema.parse({
    ok: true,
    session: {
      role: 'user',
      userId: 'user-1',
      displayName: 'User One',
      ...companySessionDefaults,
      ...overrides,
    },
  }).session;
  if (parsed.role !== 'user') throw new Error('Expected User session fixture');
  return parsed;
};

export const createAuthSessionResponse = (session: SessionPayloadWire) =>
  authSessionResponseSchema.parse({ ok: true, session });
