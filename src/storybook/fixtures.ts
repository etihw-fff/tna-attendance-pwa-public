import { createRef } from 'react';
import {
  calculateWorkMinuteBreakdown,
  selectOvertimePolicyForDate,
} from '../utils/overtimeSettings';
import type {
  NormalizedAttendanceRecord,
  NormalizedCompanyPolicy,
  NormalizedMonthlyLock,
  NormalizedUser,
} from '../client/api/types';
import type {
  AdminCompanyDetail,
  AdminCompanyListResponse,
} from '../admin/companyContracts';
import type {
  AdminSecurityEvent,
  AdminSecuritySession,
} from '../admin/securityContracts';
import type {
  UserAttendanceEditorModel,
  UserAttendanceHistoryModel,
} from '../features/attendance/user/types';
import type {
  HostMonthlyManagementModel,
  HostMonthlySummaryModel,
  HostUserRecordPanelModel,
} from '../features/host/dashboard/types';
import type { HostUserManagementModel } from '../features/host/users/HostUserManagementSection';
import type { HostCompanyPolicyState } from '../features/host/types';
import type { OperationsHealth } from '../features/admin/queries/adminOperationsQuery';

export const longName =
  'とても長い会社名と事業所名を持つ架空のサンプル株式会社 東京本社営業部';
export const demoUser: NormalizedUser = {
  id: 'user-001-ABCDEFGHIJ',
  companyId: 'demo',
  displayName: '山田 太郎',
  loginName: 'yamada',
  isActive: true,
  createdAt: 1794300000000,
  updatedAt: 1794300000000,
};
export const inactiveUser: NormalizedUser = {
  ...demoUser,
  id: 'user-002-ZYXWVUTSRQ',
  displayName: '山田 太郎',
  loginName: 'former-yamada',
  isActive: false,
};
export const demoRecord: NormalizedAttendanceRecord = {
  id: 'record-001',
  companyId: 'demo',
  userId: demoUser.id,
  date: '2026-11-10',
  clockIn: '09:00',
  clockOut: '18:00',
  breakMinutes: 60,
  workMinutes: 480,
  regularWorkMinutes: 420,
  overtimeWorkMinutes: 60,
  isIncomplete: false,
  createdAt: 1794300000000,
  updatedAt: 1794300000000,
};
export const incompleteRecord: NormalizedAttendanceRecord = {
  ...demoRecord,
  id: 'record-002',
  date: '2026-11-09',
  clockOut: '',
  workMinutes: 0,
  regularWorkMinutes: 0,
  overtimeWorkMinutes: 0,
  isIncomplete: true,
};
export const overtimePolicy = {
  companyId: 'demo',
  effectiveFrom: '2026-11-01',
  overtimeEnabled: true,
  overtimeStartTime: '17:00',
  revision: 1,
} as const;
const demoCompanyPolicy: NormalizedCompanyPolicy = {
  id: 'demo',
  name: 'サンプル株式会社',
  planCode: 'standard',
  planLabel: 'user数30人まで',
  userLimit: 30,
  closingDayEnabled: true,
  closingDay: null,
  timeRoundingEnabled: true,
  timeRoundingMinutes: 15,
  breakInputMode: 'both',
  breakPresetMinutes: [0, 15, 30, 45, 60],
  overtimeFeatureEnabled: true,
  overtimeEnabled: true,
  overtimeStartTime: '17:00',
  overtimePolicies: [overtimePolicy],
};
const {
  id: _id,
  name: _name,
  userLimit: _userLimit,
  ...hostPolicy
} = demoCompanyPolicy;
void _id;
void _name;
void _userLimit;
export const demoHostPolicy: HostCompanyPolicyState = hostPolicy;
/** Build realistic records for all Storybook attendance save previews. */
export const makeStorybookSavedRecord = ({
  draft,
  previous,
  companyId = demoUser.companyId,
  userId = demoUser.id,
}: {
  draft: Pick<
    NormalizedAttendanceRecord,
    'date' | 'clockIn' | 'clockOut' | 'breakMinutes'
  >;
  previous?: NormalizedAttendanceRecord;
  companyId?: string;
  userId?: string;
}): NormalizedAttendanceRecord => {
  const overtimePolicy =
    selectOvertimePolicyForDate(demoHostPolicy.overtimePolicies, draft.date) ??
    demoHostPolicy;
  const { totalWorkMinutes, regularWorkMinutes, overtimeWorkMinutes } =
    calculateWorkMinuteBreakdown(draft, overtimePolicy);
  const now = Date.now();
  return {
    id: previous?.id ?? `storybook-record-${draft.date}`,
    companyId,
    userId,
    date: draft.date,
    clockIn: draft.clockIn,
    clockOut: draft.clockOut,
    breakMinutes: draft.breakMinutes,
    workMinutes: totalWorkMinutes,
    regularWorkMinutes,
    overtimeWorkMinutes,
    isIncomplete: !draft.clockOut,
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
  };
};

export const demoLock: NormalizedMonthlyLock = {
  companyId: 'demo',
  period: '2026-11',
  start: '2026-11-01',
  endInclusive: '2026-11-30',
  endExclusive: '2026-12-01',
  lockedByHostId: 'host-1',
  lockedAt: 1794300000000,
};

export const adminCompany: AdminCompanyDetail = {
  id: 'demo',
  name: 'サンプル株式会社',
  status: 'active',
  activeUserCount: 7,
  userLimit: 30,
  planCode: 'standard',
  closingDayEnabled: true,
  timeRoundingEnabled: true,
  overtimeFeatureEnabled: true,
  provisionedBy: 'admin',
  suspendedReason: null,
  generationId: 'generation-01',
  suspendedAt: null,
  updatedAt: 1794300000000,
  createdAt: 1794200000000,
  hosts: [
    {
      id: 'host-01',
      displayName: '管理担当',
      loginName: 'host01',
      isActive: true,
    },
  ],
  internalApiLogs: [],
};
export const adminListCompany: AdminCompanyListResponse['companies'][number] = {
  ...adminCompany,
  dbName: 'demo-db',
};
export const adminSession: AdminSecuritySession = {
  id: 'session-1',
  current: true,
  createdAt: 1794200000000,
  lastSeenAt: 1794300000000,
  expiresAt: 1794500000000,
};
export const securityEvent: AdminSecurityEvent = {
  id: 'event-1',
  source: 'admin',
  action: 'admin.login',
  outcome: 'success',
  created_at: 1794300000000,
};
export const recoveryCodes = [
  'DEMO-RECOVERY-0001',
  'DEMO-RECOVERY-0002',
  'DEMO-RECOVERY-0003',
  'DEMO-RECOVERY-0004',
];

export const operations: OperationsHealth = {
  companyDatabaseCleanups: [
    {
      id: 'cleanup-1',
      company_id: 'demo',
      operation: 'delete',
      status: 'pending',
      last_error: 'サンプルのエラー',
      updated_at: 1794300000000,
    },
  ],
  overtimeReconciliations: [
    {
      id: 'overtime-1',
      company_id: 'demo',
      effective_from: '2026-11-01',
      status: 'processing',
      last_error: null,
      updated_at: 1794300000000,
    },
  ],
  unknownInternalOperations: [
    {
      request_id: 'request-1',
      action: 'company.update',
      company_id: 'demo',
      error_code: 'timeout',
      error_message: '結果を確認できませんでした',
      updated_at: 1794300000000,
    },
  ],
  eventDeliveryOutbox: [
    {
      id: 'outbox-1',
      destination: 'admin_security',
      attempt_count: 2,
      last_error: '送信失敗',
      updated_at: 1794300000000,
    },
  ],
  activeWriteLeases: [
    {
      id: 'lease-1',
      company_id: 'demo',
      actor_type: 'host',
      actor_id: 'host-01',
      purpose: 'update',
      expires_at: 1794500000000,
    },
  ],
  maintenanceState: [
    { key: 'last_run', value: 'success', updated_at: 1794300000000 },
  ],
};

const nop = () => {};
const noopAsync = async () => {};
export const editorModel: UserAttendanceEditorModel = {
  formRef: createRef<HTMLDivElement>(),
  editFocusToken: 0,
  selected: undefined,
  date: '2026-11-10',
  inputMetaText: '2026年11月10日',
  timeStepSeconds: 60,
  clockIn: '09:00',
  clockOut: '18:00',
  breakMinutes: '60',
  canSelectBreakMinutes: true,
  canTypeBreakMinutes: true,
  normalizedBreakPresetMinutes: [0, 15, 30, 45, 60],
  workMinutes: 480,
  shouldShowRoundingLabel: true,
  roundingLabel: '15分刻み',
  roundedClockIn: '09:00',
  roundedClockOut: '18:00',
  isSelectedPeriodLocked: false,
  recordsLoaded: true,
  recordsError: '',
  error: '',
  isSaving: false,
  pendingRecordId: null,
  saved: false,
  onDateChange: nop,
  onClockInChange: nop,
  onClockOutChange: nop,
  onCurrentClockIn: nop,
  onCurrentClockOut: nop,
  onClearClockOut: nop,
  onBreakPreset: nop,
  onBreakMinutesChange: nop,
  onBreakMinutesBlur: nop,
  onSave: noopAsync,
};
export const historyModel: UserAttendanceHistoryModel = {
  historyMonth: '2026-11',
  historyMonths: ['2026-11', '2026-10'],
  canMoveOlderMonth: true,
  canMoveNewerMonth: false,
  visibleHistory: [demoRecord, incompleteRecord],
  historySummary: { days: 2, minutes: 480, incompleteCount: 1 },
  recordsLoaded: true,
  recordsError: '',
  historyError: '',
  historyMetaText: '月末締め / 2026/11/01 - 2026/11/30 / 15分刻み',
  isHistoryPeriodLocked: false,
  closingDay: null,
  periodLockMap: {},
  date: '2026-11-10',
  deleteTargetId: null,
  isSaving: false,
  pendingRecordId: null,
  overtimePolicies: [overtimePolicy],
  overtimePolicyFallback: {},
  onMoveHistoryMonth: nop,
  onHistoryMonthChange: nop,
  onSelectHistoryForEdit: nop,
  onToggleDelete: nop,
  onCancelDelete: nop,
  onDelete: noopAsync,
};
export const monthlyModel: HostMonthlyManagementModel = {
  roundingLabel: '15分刻み',
  draftMonth: '2026-11',
  currentSelectablePeriod: '2026-11',
  closingDay: null,
  periodValue: '2026-11',
  selectedPeriodRangeLabel: '2026年11月1日〜11月30日',
  isCurrentPeriodLocked: false,
  periodLockLoaded: true,
  isPeriodLockPending: false,
  isPeriodLockRefreshing: false,
  periodLockError: '',
  recordsLoaded: true,
  incompleteMonthRecords: [incompleteRecord],
  onDraftMonthChange: nop,
  onCommitDraftMonth: nop,
  onChangePeriodLock: noopAsync,
};
export const summaryModel: HostMonthlySummaryModel = {
  periodLabel: '2026年11月',
  periodValue: '2026-11',
  currentSelectablePeriod: '2026-11',
  onShiftMonth: nop,
  recordsLoaded: true,
  recordsError: '',
  isDashboardRefreshing: false,
  isPeriodLockPending: false,
  onRefreshDashboard: noopAsync,
  summary: [
    {
      user: demoUser,
      days: 12,
      hours: '96h',
      regularHours: '90h',
      overtimeHours: '6h',
      incompleteCount: 1,
    },
    {
      user: inactiveUser,
      days: 3,
      hours: '24h',
      regularHours: '23h',
      overtimeHours: '1h',
      incompleteCount: 0,
    },
  ],
  selectedUserRecordId: null,
  showMonthOvertimeColumns: true,
  onSelectUserRecords: nop,
  onExportSummary: nop,
};
export const recordPanelModel: HostUserRecordPanelModel = {
  isOpen: true,
  selectedUserRecordId: demoUser.id,
  renderedUserRecordId: demoUser.id,
  renderedUserRecordUser: demoUser,
  renderedUserMonthRecords: [demoRecord, incompleteRecord],
  isContentVisible: true,
  selectedPeriodRangeLabel: '2026年11月1日〜11月30日',
  recordsLoaded: true,
  recordsError: '',
  isDashboardRefreshing: false,
  overtimePolicies: [overtimePolicy],
  overtimePolicyFallback: {},
  onTransitionClosed: nop,
  onShowContent: nop,
  onExport: nop,
};
export const userManagementModel: HostUserManagementModel = {
  userListRef: createRef<HTMLDivElement>(),
  userLimitLabel: '1 / 30',
  displayName: '',
  loginName: '',
  pin: '',
  showCreatePin: false,
  isUserRequestPending: false,
  isUserLimitReached: false,
  error: '',
  userRequestTargetId: null,
  userRequestLabel: '',
  validateCreateForVerification: () => true,
  managedUsersError: '',
  managedUsersLoaded: true,
  onRetryManagedUsers: noopAsync,
  companyUsers: [demoUser],
  deactivationTargetUserId: null,
  editingUserId: null,
  revealedPins: {},
  managedUserErrors: {},
  editDisplayName: '',
  editLoginName: '',
  editPin: '',
  showEditPin: false,
  editError: '',
  isEditPinReadyForVerification: () => false,
  onDisplayNameChange: nop,
  onLoginNameChange: nop,
  onPinChange: nop,
  onToggleCreatePin: nop,
  onCreateUser: noopAsync,
  onRevealUserPin: noopAsync,
  onHideRevealedUserPin: nop,
  onStartEditUser: nop,
  onToggleUserDeactivation: nop,
  onEditDisplayNameChange: nop,
  onEditLoginNameChange: nop,
  onEditPinChange: nop,
  onToggleEditPin: nop,
  onCancelEdit: nop,
  onSaveEditUser: noopAsync,
  onCancelUserDeactivation: nop,
  onDeactivateUser: noopAsync,
};
