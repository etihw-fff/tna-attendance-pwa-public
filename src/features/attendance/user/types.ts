import type { RefObject } from 'react';
import type {
  NormalizedAttendanceRecord,
  NormalizedMonthlyLock,
} from '../../../client/api/types';
import type {
  OvertimePolicyLike,
  OvertimeSettingsLike,
} from '../../../utils/overtimeSettings';

export type UserProfile = {
  id: string;
  companyId: string;
  name: string;
};

export type PeriodLockMap = Partial<Record<string, NormalizedMonthlyLock>>;

export type UserAttendanceEditorModel = {
  formRef: RefObject<HTMLDivElement | null>;
  editFocusToken: number;
  selected: NormalizedAttendanceRecord | undefined;
  date: string;
  inputMetaText: string;
  timeStepSeconds: number;
  clockIn: string;
  clockOut: string;
  breakMinutes: string;
  canSelectBreakMinutes: boolean;
  canTypeBreakMinutes: boolean;
  normalizedBreakPresetMinutes: number[];
  workMinutes: number;
  shouldShowRoundingLabel: boolean;
  roundingLabel: string;
  roundedClockIn: string;
  roundedClockOut: string;
  isSelectedPeriodLocked: boolean;
  recordsLoaded: boolean;
  recordsError: string;
  error: string;
  isSaving: boolean;
  pendingRecordId: string | null;
  saved: boolean;
  onDateChange: (value: string) => void;
  onClockInChange: (value: string) => void;
  onClockOutChange: (value: string) => void;
  onCurrentClockIn: () => void;
  onCurrentClockOut: () => void;
  onClearClockOut: () => void;
  onBreakPreset: (minutes: number) => void;
  onBreakMinutesChange: (value: string) => void;
  onBreakMinutesBlur: () => void;
  onSave: () => void | Promise<void>;
};

type UserHistorySummary = {
  days: number;
  minutes: number;
  incompleteCount: number;
};

export type UserAttendanceHistoryModel = {
  historyMonth: string;
  historyMonths: string[];
  canMoveOlderMonth: boolean;
  canMoveNewerMonth: boolean;
  visibleHistory: NormalizedAttendanceRecord[];
  historySummary: UserHistorySummary;
  recordsLoaded: boolean;
  recordsError: string;
  historyError: string;
  historyMetaText: string;
  isHistoryPeriodLocked: boolean;
  closingDay: number | null;
  periodLockMap: PeriodLockMap;
  date: string;
  deleteTargetId: string | null;
  isSaving: boolean;
  pendingRecordId: string | null;
  overtimePolicies: OvertimePolicyLike[];
  overtimePolicyFallback: OvertimeSettingsLike;
  onMoveHistoryMonth: (direction: 'prev' | 'next') => void;
  onHistoryMonthChange: (value: string) => void;
  onSelectHistoryForEdit: (recordDate: string) => void;
  onToggleDelete: (recordId: string) => void;
  onCancelDelete: () => void;
  onDelete: (recordId: string) => void | Promise<void>;
};
