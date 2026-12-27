import { useState } from 'react';
import type {
  NormalizedAttendanceRecord,
  NormalizedMonthlyLock,
  NormalizedOvertimePolicy,
} from '../client/api/types';
import { AppShell } from '../components/AppShell';
import { PasskeyEnrollment } from '../features/auth/PasskeyEnrollment';
import { HostBottomSheet } from '../components/HostBottomSheet';
import { FloatingSheetTrigger } from '../components/FloatingSheetTrigger';
import { Header } from '../components/Header';
import { mobileScrollableMainClass } from '../components/layoutClassNames';
import { UserAttendanceEditor } from '../features/attendance/user/UserAttendanceEditor';
import { UserAttendanceHistory } from '../features/attendance/user/UserAttendanceHistory';
import {
  useUserAttendanceController,
  type UserRecordDraft,
} from '../features/attendance/user/useUserAttendanceController';
import type { UserProfile } from '../features/attendance/user/types';
import type { BreakInputMode } from '../utils/breakSettings';

export type UserHomeProps = {
  user: UserProfile;
  companyName: string;
  closingDay: number | null;
  timeRoundingMinutes: number;
  breakInputMode: BreakInputMode;
  breakPresetMinutes: number[];
  overtimeFeatureEnabled: boolean;
  overtimeEnabled: boolean;
  overtimeStartTime: string;
  overtimePolicies: NormalizedOvertimePolicy[];
  records: NormalizedAttendanceRecord[];
  monthlyLocks: NormalizedMonthlyLock[];
  recordsLoaded: boolean;
  recordsError: string;
  onRefreshRecords?: () => void | Promise<unknown>;
  upsertRecord: (
    userId: string,
    payload: UserRecordDraft,
  ) => Promise<NormalizedAttendanceRecord>;
  deleteRecord: (
    recordId: string,
    expectedUpdatedAt: number,
  ) => void | Promise<unknown>;
  onLogout: () => void | Promise<void>;
};

export function UserHome({
  user,
  companyName,
  closingDay,
  timeRoundingMinutes,
  breakInputMode,
  breakPresetMinutes,
  overtimeFeatureEnabled,
  overtimeEnabled,
  overtimeStartTime,
  overtimePolicies,
  records,
  monthlyLocks,
  recordsLoaded,
  recordsError,
  onRefreshRecords,
  upsertRecord,
  deleteRecord,
  onLogout,
}: UserHomeProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const { editorModel, historyModel, onCreateRecord } =
    useUserAttendanceController({
      user,
      closingDay,
      timeRoundingMinutes,
      breakInputMode,
      breakPresetMinutes,
      overtimeFeatureEnabled,
      overtimeEnabled,
      overtimeStartTime,
      overtimePolicies,
      records,
      monthlyLocks,
      recordsLoaded,
      recordsError,
      upsertRecord,
      deleteRecord,
      onSaveSuccess: () => setSheetOpen(false),
    });

  const openNewRecord = () => {
    if (!recordsLoaded || editorModel.isSaving) return;
    onCreateRecord();
    setSheetOpen(true);
  };
  const openRecordForEdit = (recordDate: string) => {
    if (editorModel.isSaving) return;
    historyModel.onSelectHistoryForEdit(recordDate);
    setSheetOpen(true);
  };
  const closeSheet = () => {
    if (!editorModel.isSaving) setSheetOpen(false);
  };

  return (
    <AppShell>
      <Header
        title={user.name}
        subtitle={companyName}
        onLogout={onLogout}
        icon="user"
      />
      <main className={mobileScrollableMainClass} inert={sheetOpen}>
        <UserAttendanceHistory
          onRetry={onRefreshRecords}
          model={{
            ...historyModel,
            onSelectHistoryForEdit: openRecordForEdit,
          }}
        />
        <PasskeyEnrollment approver="Host" />
      </main>
      <FloatingSheetTrigger
        role="user"
        expanded={sheetOpen}
        disabled={!recordsLoaded || editorModel.isSaving || sheetOpen}
        onClick={openNewRecord}
      />
      <HostBottomSheet
        open={sheetOpen}
        title={editorModel.selected ? '勤怠記録を編集' : '勤怠を入力'}
        onClose={closeSheet}
        dismissDisabled={editorModel.isSaving}
        initialHeight={620}
      >
        <UserAttendanceEditor model={editorModel} />
      </HostBottomSheet>
    </AppShell>
  );
}
