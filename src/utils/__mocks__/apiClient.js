import { todayISO } from '../dateTime';
import { getCurrentPeriod, getPeriodRange } from '../period';
import {
  demoUser,
  inactiveUser,
  demoRecord,
  incompleteRecord,
  demoHostPolicy,
} from '../../storybook/fixtures';

// Storybook-only ESM mock. Never allow API calls from the visual catalog.
// Simulated errors and an unresolved request let users inspect real form error/pending UI.
// They never access an API, and exist only inside the Storybook Vite replacement.
const guardSettingsScenario = async (companyId) => {
  if (companyId === 'storybook-error') {
    throw new Error('Storybookデモ：保存に失敗しました。');
  }
  if (companyId === 'storybook-pending') {
    await new Promise(() => {});
  }
};
// Keep each mounted Story's simulated persisted settings independent.
const savedHostIdentity = new Map();
export const seedStorybookHostIdentity = (companyId, identity) => {
  savedHostIdentity.set(companyId, { ...identity });
};
const savedBreakPresets = new Map();
const savedOvertimePolicies = new Map();
export const seedStorybookBreakPresets = (companyId, presetMinutes) => {
  savedBreakPresets.set(companyId, [...presetMinutes]);
};
export const seedStorybookOvertimePolicies = (companyId, policies) => {
  savedOvertimePolicies.set(
    companyId,
    policies.map((policy) => ({ ...policy })),
  );
};
const forbidden = async () => {
  throw new Error('Storybook: 実APIへの接続は禁止されています');
};

const storybookDashboardCompanyId = 'storybook-dashboard';
let activeDashboardCompanyId = storybookDashboardCompanyId;
let dashboardPolicy = null;
let dashboardScenario = 'normal';
let dashboardUsers = [];
let dashboardHistoricalUsers = [];
let dashboardRecords = [];
let dashboardLocks = new Map();
let storybookUserPins = new Map();

const ensureDashboard = (companyId) => {
  if (companyId !== activeDashboardCompanyId) {
    throw new Error('Storybook: Dashboard mockは専用会社でのみ利用可能です');
  }
};

export const seedStorybookDashboard = (scenario = 'normal') => {
  dashboardScenario = scenario;
  activeDashboardCompanyId = storybookDashboardCompanyId;
  dashboardPolicy = {
    ...demoHostPolicy,
    id: activeDashboardCompanyId,
    name: 'サンプル株式会社',
    userLimit: 30,
    overtimePolicies: demoHostPolicy.overtimePolicies.map((item) => ({
      ...item,
      companyId: activeDashboardCompanyId,
    })),
  };
  dashboardUsers = [{ ...demoUser, companyId: storybookDashboardCompanyId }];
  dashboardHistoricalUsers = [
    ...dashboardUsers,
    { ...inactiveUser, companyId: storybookDashboardCompanyId },
  ];
  dashboardRecords = [demoRecord, incompleteRecord].map((record) => ({
    ...record,
    companyId: storybookDashboardCompanyId,
  }));
  dashboardRecords.push({
    ...demoRecord,
    id: 'inactive-history-record',
    companyId: storybookDashboardCompanyId,
    userId: inactiveUser.id,
    date: '2026-11-08',
  });
  dashboardLocks = new Map();
  storybookUserPins = new Map([[demoUser.id, '1234']]);
};

export const getStorybookCsvScenario = () => dashboardScenario;

const localDashboard = ({ companyId, period }) => {
  ensureDashboard(companyId);
  if (dashboardScenario === 'error') {
    throw new Error('Storybookデモ：ダッシュボードの取得に失敗しました');
  }
  const lock = dashboardLocks.get(period) || null;
  const range = lock || getPeriodRange(period, dashboardPolicy.closingDay);
  return {
    users: [...dashboardUsers],
    historicalUsers: [...dashboardHistoricalUsers],
    company: { ...dashboardPolicy },
    records: [...dashboardRecords],
    lock,
    periodRange: {
      companyId,
      period,
      start: range.start,
      endInclusive: range.endInclusive,
      endExclusive: range.endExclusive,
    },
    currentPeriod: getCurrentPeriod(dashboardPolicy.closingDay),
  };
};

export const fetchCurrentSession = forbidden;
export const loginWithPin = forbidden;
export const logoutSession = forbidden;
export const reauthenticateHost = async ({ pin }) => {
  if (pin === '0000') throw new Error('PINが一致しません');
  if (pin === '8888') await new Promise(() => {});
  return { ok: true };
};
export const createHostUser = async (data) => {
  ensureDashboard(data.companyId);
  const now = Date.now();
  const created = {
    id: 'storybook-user-' + now,
    companyId: data.companyId,
    displayName: data.displayName,
    loginName: data.loginName,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };
  dashboardUsers = [...dashboardUsers, created];
  dashboardHistoricalUsers = [...dashboardHistoricalUsers, created];
  storybookUserPins.set(created.id, data.pin);
  return created;
};
export const deactivateHostUser = async ({ userId }) => {
  dashboardUsers = dashboardUsers.filter((user) => user.id !== userId);
  dashboardHistoricalUsers = dashboardHistoricalUsers.map((user) =>
    user.id === userId ? { ...user, isActive: false } : user,
  );
  return { ok: true };
};
export const fetchHostDashboard = async (input) => localDashboard(input);
export const revealHostUserPin = async ({ userId }) => ({
  pin: storybookUserPins.get(userId) || '1234',
});
export const updateHostUser = async (data) => {
  const user = dashboardUsers.find((item) => item.id === data.userId);
  if (!user) throw new Error('Storybookデモ：ユーザーが見つかりません');
  const updated = {
    ...user,
    displayName: data.displayName,
    loginName: data.loginName,
    updatedAt: Date.now(),
  };
  dashboardUsers = dashboardUsers.map((item) =>
    item.id === data.userId ? updated : item,
  );
  dashboardHistoricalUsers = dashboardHistoricalUsers.map((item) =>
    item.id === data.userId ? updated : item,
  );
  if (data.pin) storybookUserPins.set(data.userId, data.pin);
  return updated;
};
export const updateHostSettings = async ({ currentCompanyId, ...values }) => {
  await guardSettingsScenario(currentCompanyId);
  const previous = savedHostIdentity.get(currentCompanyId) || {
    companyName: 'サンプル株式会社',
    displayName: '管理担当',
    loginName: 'host01',
  };
  const session = {
    role: 'host',
    hostId: 'host-01',
    companyId: values.companyId ?? currentCompanyId,
    companyName: values.companyName ?? previous.companyName,
    displayName: values.hostDisplayName ?? previous.displayName,
    loginName: values.hostLoginId ?? previous.loginName,
  };
  savedHostIdentity.set(session.companyId, {
    companyName: session.companyName,
    displayName: session.displayName,
    loginName: session.loginName,
  });
  if (currentCompanyId === activeDashboardCompanyId) {
    if (session.companyId !== activeDashboardCompanyId) {
      activeDashboardCompanyId = session.companyId;
      dashboardUsers = dashboardUsers.map((user) => ({
        ...user,
        companyId: session.companyId,
      }));
      dashboardHistoricalUsers = dashboardHistoricalUsers.map((user) => ({
        ...user,
        companyId: session.companyId,
      }));
      dashboardRecords = dashboardRecords.map((record) => ({
        ...record,
        companyId: session.companyId,
      }));
      dashboardLocks = new Map(
        [...dashboardLocks].map(([period, lock]) => [
          period,
          { ...lock, companyId: session.companyId },
        ]),
      );
    }
    dashboardPolicy = {
      ...dashboardPolicy,
      id: session.companyId,
      name: session.companyName,
      overtimePolicies: dashboardPolicy.overtimePolicies.map((item) => ({
        ...item,
        companyId: session.companyId,
      })),
    };
  }
  return { session };
};
export const updateHostBreakSettings = async ({
  companyId,
  breakInputMode,
  breakPresetMinutes,
}) => {
  await guardSettingsScenario(companyId);
  const savedPresets = savedBreakPresets.get(companyId) || [0, 15, 30, 45, 60];
  const nextPresets =
    breakPresetMinutes === undefined
      ? savedPresets
      : breakPresetMinutes.split(',').map(Number);
  savedBreakPresets.set(companyId, [...nextPresets]);
  if (companyId === activeDashboardCompanyId) {
    dashboardPolicy = {
      ...dashboardPolicy,
      breakInputMode,
      breakPresetMinutes: [...nextPresets],
    };
  }
  return {
    ok: true,
    breakInputMode,
    breakPresetMinutes: [...nextPresets],
  };
};
export const updateHostClosingDaySettings = async ({
  companyId,
  closingDay,
}) => {
  await guardSettingsScenario(companyId);
  const nextClosingDay = closingDay === '' ? null : Number(closingDay);
  if (companyId === activeDashboardCompanyId) {
    dashboardPolicy = { ...dashboardPolicy, closingDay: nextClosingDay };
  }
  return { closingDay: nextClosingDay };
};
export const updateHostTimeRoundingSettings = async ({
  companyId,
  timeRoundingMinutes,
}) => {
  await guardSettingsScenario(companyId);
  if (companyId === activeDashboardCompanyId) {
    dashboardPolicy = { ...dashboardPolicy, timeRoundingMinutes };
  }
  return { timeRoundingMinutes };
};
export const updateHostOvertimeSettings = async ({
  companyId,
  overtimeStartTime,
  effectiveFrom,
}) => {
  await guardSettingsScenario(companyId);
  const previousPolicies = savedOvertimePolicies.get(companyId) || [];
  const previousRevision = previousPolicies.find(
    (item) => item.effectiveFrom === effectiveFrom,
  )?.revision;
  const revision = (previousRevision || 0) + 1;
  const policy = {
    companyId,
    effectiveFrom,
    overtimeEnabled: true,
    overtimeStartTime,
    revision,
  };
  const overtimePolicies = [
    ...previousPolicies.filter((item) => item.effectiveFrom !== effectiveFrom),
    policy,
  ].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  savedOvertimePolicies.set(companyId, overtimePolicies);
  if (companyId === activeDashboardCompanyId) {
    dashboardPolicy = {
      ...dashboardPolicy,
      overtimeEnabled: true,
      overtimeStartTime,
      overtimePolicies,
    };
  }
  let reconciliationStatus =
    effectiveFrom > todayISO() ? 'scheduled' : 'completed';
  if (companyId === 'storybook-overtime-reconcile-failed') {
    reconciliationStatus = 'failed';
  }
  if (companyId === 'storybook-overtime-scheduled') {
    reconciliationStatus = 'scheduled';
  }
  return {
    ok: true,
    overtimeStartTime,
    overtimePolicies,
    reconciliation: {
      status: reconciliationStatus,
      policyHistoryReadError:
        companyId === 'storybook-overtime-history-warning',
    },
  };
};
export const deleteRecordById = forbidden;
export const fetchRecords = forbidden;
export const logExport = async () => {
  if (dashboardScenario === 'csv-warning') {
    throw new Error('Storybookデモ：監査ログの保存に失敗しました');
  }
  return { ok: true };
};
export const saveRecord = forbidden;
export const lockMonthlyPeriod = async ({ companyId, period }) => {
  ensureDashboard(companyId);
  const range = getPeriodRange(period, dashboardPolicy.closingDay);
  const lock = {
    companyId,
    period,
    start: range.start,
    endInclusive: range.endInclusive,
    endExclusive: range.endExclusive,
    lockedByHostId: 'host-01',
    lockedAt: Date.now(),
  };
  dashboardLocks.set(period, lock);
  return { lock };
};
export const unlockMonthlyPeriod = async ({ companyId, period }) => {
  ensureDashboard(companyId);
  dashboardLocks.delete(period);
  return { lock: null };
};
