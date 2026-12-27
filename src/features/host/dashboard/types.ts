import type { ReactNode } from 'react';
import type {
  NormalizedAttendanceRecord,
  NormalizedOvertimePolicy,
  NormalizedUser,
} from '../../../client/api/types';
import type { OvertimeSettingsLike } from '../../../utils/overtimeSettings';

export type PeriodLockAction = 'lock' | 'unlock';

export type HostMonthlyManagementModel = {
  roundingLabel: string;
  draftMonth: string;
  currentSelectablePeriod: string;
  closingDay: number | null;
  periodValue: string;
  selectedPeriodRangeLabel: string;
  isCurrentPeriodLocked: boolean;
  periodLockLoaded: boolean;
  isPeriodLockPending: boolean;
  isPeriodLockRefreshing: boolean;
  periodLockError: string;
  recordsLoaded: boolean;
  incompleteMonthRecords: NormalizedAttendanceRecord[];
  onDraftMonthChange: (value: string) => void;
  onCommitDraftMonth: (value: string) => void;
  onChangePeriodLock: (action: PeriodLockAction) => void | Promise<void>;
};

export type HostMonthlySummaryItem = {
  user: NormalizedUser;
  days: number;
  hours: string;
  regularHours: string;
  overtimeHours: string;
  incompleteCount: number;
};

export type HostMonthlySummaryModel = {
  periodLabel?: string;
  periodValue?: string;
  currentSelectablePeriod?: string;
  onShiftMonth?: (direction: -1 | 1) => void;
  periodControl?: ReactNode;
  recordsLoaded: boolean;
  recordsError: string;
  isDashboardRefreshing?: boolean;
  isPeriodLockPending?: boolean;
  onRefreshDashboard?: () => void | Promise<void>;
  summary: HostMonthlySummaryItem[];
  selectedUserRecordId: string | null;
  showMonthOvertimeColumns: boolean;
  onSelectUserRecords: (userId: string) => void;
  renderUserRecordPanel?: (item: HostMonthlySummaryItem) => ReactNode;
  onExportSummary: () => void;
};

export type HostUserRecordPanelModel = {
  isOpen: boolean;
  selectedUserRecordId: string | null;
  renderedUserRecordId: string | null;
  renderedUserRecordUser: NormalizedUser | null;
  renderedUserMonthRecords: NormalizedAttendanceRecord[];
  isContentVisible: boolean;
  selectedPeriodRangeLabel: string;
  recordsLoaded: boolean;
  recordsError: string;
  isDashboardRefreshing?: boolean;
  overtimePolicies: NormalizedOvertimePolicy[];
  overtimePolicyFallback: OvertimeSettingsLike;
  onTransitionClosed: () => void;
  onShowContent: () => void;
  onExport: () => void;
};
