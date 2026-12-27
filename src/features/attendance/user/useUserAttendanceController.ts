import { useEffect, useState } from 'react';
import { useWatch } from 'react-hook-form';
import type {
  NormalizedAttendanceRecord,
  NormalizedMonthlyLock,
} from '../../../client/api/types';
import {
  calcWorkMinutes,
  findLockForDate,
  getRecordPeriod,
  isFutureDate,
  validateAttendanceRecord,
} from '../../../utils/attendance';
import {
  shouldAllowManualBreakInput,
  shouldAllowPresetBreakInput,
  validateBreakMinutesForSettings,
  type BreakInputMode,
} from '../../../utils/breakSettings';
import { businessTimeHM } from '../../../utils/japanTime';
import { todayISO } from '../../../utils/dateTime';
import type { OvertimePolicyLike } from '../../../utils/overtimeSettings';
import {
  formatTimeRoundingLabel,
  roundClockTimeDown,
  roundRecordTimesDown,
} from '../../../utils/timeRounding';
import type {
  UserAttendanceEditorModel,
  UserAttendanceHistoryModel,
  UserProfile,
} from './types';
import { useUserAttendanceFormState } from './useUserAttendanceFormState';
import { useUserAttendanceHistoryState } from './useUserAttendanceHistoryState';

export type UserRecordDraft = {
  date: string;
  clockIn: string;
  clockOut: string;
  breakMinutes: number;
  expectedUpdatedAt: number | null;
};

type UserAttendanceControllerOptions = {
  user: UserProfile;
  closingDay: number | null;
  timeRoundingMinutes: number;
  breakInputMode: BreakInputMode;
  breakPresetMinutes: number[];
  overtimeFeatureEnabled: boolean;
  overtimeEnabled: boolean;
  overtimeStartTime: string;
  overtimePolicies: OvertimePolicyLike[];
  records: NormalizedAttendanceRecord[];
  monthlyLocks: NormalizedMonthlyLock[];
  recordsLoaded: boolean;
  recordsError: string;
  upsertRecord: (
    userId: string,
    payload: UserRecordDraft,
  ) => Promise<NormalizedAttendanceRecord>;
  deleteRecord: (
    recordId: string,
    expectedUpdatedAt: number,
  ) => void | Promise<unknown>;
  onSaveSuccess?: () => void;
};

export const useUserAttendanceController = ({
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
  onSaveSuccess,
}: UserAttendanceControllerOptions): {
  editorModel: UserAttendanceEditorModel;
  historyModel: UserAttendanceHistoryModel;
  onCreateRecord: () => void;
} => {
  const timeStepSeconds = timeRoundingMinutes * 60;
  const roundingLabel = formatTimeRoundingLabel(timeRoundingMinutes);
  const shouldShowRoundingLabel = timeRoundingMinutes > 1;
  const canSelectBreakMinutes = shouldAllowPresetBreakInput(breakInputMode);
  const canTypeBreakMinutes = shouldAllowManualBreakInput(breakInputMode);

  const { formRef, form } = useUserAttendanceFormState(records);
  const [date, clockIn, clockOut, breakMinutes] = useWatch({
    control: form.control,
    name: ['date', 'clockIn', 'clockOut', 'breakMinutes'] as const,
  });
  const history = useUserAttendanceHistoryState({
    records,
    monthlyLocks,
    closingDay,
    date,
    roundingLabel,
    shouldShowRoundingLabel,
  });
  const selected = records.find((record) => record.date === date);
  const draftFieldsDirty = Boolean(
    form.formState.dirtyFields.clockIn ||
    form.formState.dirtyFields.clockOut ||
    form.formState.dirtyFields.breakMinutes,
  );
  const [draftExpectedUpdatedAt, setDraftExpectedUpdatedAt] = useState<
    number | null
  >(selected?.updatedAt ?? null);
  const [saved, setSaved] = useState(false);
  const [editorError, setEditorError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [editFocusToken, setEditFocusToken] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [pendingRecordId, setPendingRecordId] = useState<string | null>(null);

  useEffect(() => {
    if (!saved) return undefined;
    const timer = window.setTimeout(() => setSaved(false), 1200);
    return () => window.clearTimeout(timer);
  }, [saved]);

  const overtimePolicyFallback = {
    overtimeFeatureEnabled,
    overtimeEnabled,
    overtimeStartTime,
  };
  const inputMetaText = shouldShowRoundingLabel
    ? `勤務日と時間を入力 / ${roundingLabel}`
    : '勤務日と時間を入力';
  const activeDeleteTargetId =
    deleteTargetId && records.some((record) => record.id === deleteTargetId)
      ? deleteTargetId
      : null;

  const roundedPreview = roundRecordTimesDown(
    {
      clockIn,
      clockOut,
      breakMinutes: Number(breakMinutes || 0),
    },
    timeRoundingMinutes,
  );
  const roundedClockIn = roundedPreview.clockIn;
  const roundedClockOut = roundedPreview.clockOut;
  const workMinutes = calcWorkMinutes({ date, ...roundedPreview });

  const setDraftValue = (
    field: 'clockIn' | 'clockOut' | 'breakMinutes',
    value: string,
  ) => {
    if (!draftFieldsDirty) {
      setDraftExpectedUpdatedAt(selected?.updatedAt ?? null);
    }
    setEditorError('');
    setSaved(false);
    form.setValue(field, value, { shouldDirty: true });
  };

  const handleDateChange = (value: string) => {
    if (isFutureDate(value)) {
      setEditorError('未来の日付は登録できません');
      return;
    }
    setDraftExpectedUpdatedAt(
      records.find((record) => record.date === value)?.updatedAt ?? null,
    );
    form.setValue('date', value, { shouldDirty: true });
    setDeleteTargetId(null);
    setSaved(false);
    setEditorError('');
    setHistoryError('');
  };

  const getCurrentClockTime = () =>
    roundClockTimeDown(businessTimeHM(), timeRoundingMinutes);

  const setCurrentClockIn = () =>
    setDraftValue('clockIn', getCurrentClockTime());
  const setCurrentClockOut = () =>
    setDraftValue('clockOut', getCurrentClockTime());
  const setBreakPresetMinutes = (minutes: number) =>
    setDraftValue('breakMinutes', String(minutes));

  const handleBreakMinutesBlur = () => {
    if (breakMinutes.trim() === '') {
      setDraftValue('breakMinutes', '0');
    }
  };

  const clearClockOut = () => {
    setDraftValue('clockOut', '');
  };

  const selectHistoryForEdit = (recordDate: string) => {
    const target = records.find((record) => record.date === recordDate);
    setDraftExpectedUpdatedAt(target?.updatedAt ?? null);
    form.reset({
      date: recordDate,
      clockIn: target?.clockIn || '09:00',
      clockOut: target?.clockOut || '',
      breakMinutes: String(target?.breakMinutes ?? 0),
    });
    history.setHistoryMonth(
      getRecordPeriod(recordDate, closingDay, history.periodLockMap),
    );
    setDeleteTargetId(null);
    setSaved(false);
    setEditorError('');
    setHistoryError('');
    setEditFocusToken((count) => count + 1);
  };

  const onCreateRecord = () => {
    const newDate = todayISO();
    const target = records.find((record) => record.date === newDate);
    setDraftExpectedUpdatedAt(target?.updatedAt ?? null);
    form.reset({
      date: newDate,
      clockIn: target?.clockIn || '09:00',
      clockOut: target?.clockOut || '',
      breakMinutes: String(target?.breakMinutes ?? 0),
    });
    setDeleteTargetId(null);
    setSaved(false);
    setEditorError('');
    setHistoryError('');
  };

  const save = form.handleSubmit(
    async ({
      date: formDate,
      clockIn: formClockIn,
      clockOut: formClockOut,
      breakMinutes: formBreakMinutes,
    }) => {
      if (isSaving) return;
      if (!recordsLoaded) {
        setSaved(false);
        setEditorError(
          recordsError || '勤怠記録を取得できるまで保存できません',
        );
        return;
      }
      if (history.isSelectedPeriodLocked) {
        setEditorError(
          'この締め期間はロックされています。記録の追加・更新はできません',
        );
        return;
      }

      const rawPayload = {
        date: formDate,
        clockIn: formClockIn,
        clockOut: formClockOut,
        breakMinutes: Number(formBreakMinutes || 0),
      };
      const breakValidationError = validateBreakMinutesForSettings(
        rawPayload.breakMinutes,
        { breakInputMode, breakPresetMinutes },
      );
      if (breakValidationError) {
        setSaved(false);
        setEditorError(breakValidationError);
        return;
      }
      const rawValidationError = validateAttendanceRecord(rawPayload);
      if (rawValidationError) {
        setSaved(false);
        setEditorError(rawValidationError);
        return;
      }

      const payload: UserRecordDraft = {
        ...roundRecordTimesDown(rawPayload, timeRoundingMinutes),
        expectedUpdatedAt: draftFieldsDirty
          ? draftExpectedUpdatedAt
          : (records.find((record) => record.date === formDate)?.updatedAt ??
            null),
      };
      const validationError = validateAttendanceRecord(payload);
      if (validationError) {
        setSaved(false);
        setEditorError(validationError);
        return;
      }

      setEditorError('');
      setIsSaving(true);
      setPendingRecordId('form');
      try {
        const savedRecord = await upsertRecord(user.id, payload);
        setDraftExpectedUpdatedAt(savedRecord.updatedAt);
        form.reset({
          date: payload.date,
          clockIn: payload.clockIn,
          clockOut: payload.clockOut,
          breakMinutes: String(payload.breakMinutes),
        });
        history.setHistoryMonth(
          getRecordPeriod(payload.date, closingDay, history.periodLockMap),
        );
        setSaved(true);
        onSaveSuccess?.();
      } catch (requestError) {
        setSaved(false);
        setEditorError(
          requestError instanceof Error
            ? requestError.message
            : '記録を保存できませんでした',
        );
      } finally {
        setIsSaving(false);
        setPendingRecordId(null);
      }
    },
  );

  const removeHistory = async (recordId: string) => {
    if (isSaving) return;
    const target = records.find((record) => record.id === recordId);
    if (!target) return;
    if (findLockForDate(target.date, history.periodLockMap)) {
      setHistoryError(
        'この締め期間はロックされています。記録の削除はできません',
      );
      return;
    }

    setHistoryError('');
    setIsSaving(true);
    setPendingRecordId(recordId);
    try {
      await deleteRecord(recordId, target.updatedAt);
      if (target.date === date) {
        setDraftExpectedUpdatedAt(null);
        form.reset({
          date,
          clockIn: '09:00',
          clockOut: '',
          breakMinutes: '0',
        });
        setEditorError('');
      }
      setDeleteTargetId(null);
      setSaved(false);
      setHistoryError('');
    } catch (requestError) {
      setHistoryError(
        requestError instanceof Error
          ? requestError.message
          : '記録を削除できませんでした',
      );
    } finally {
      setIsSaving(false);
      setPendingRecordId(null);
    }
  };

  const editorModel: UserAttendanceEditorModel = {
    formRef,
    editFocusToken,
    selected,
    date,
    inputMetaText,
    timeStepSeconds,
    clockIn,
    clockOut,
    breakMinutes,
    canSelectBreakMinutes,
    canTypeBreakMinutes,
    normalizedBreakPresetMinutes: breakPresetMinutes,
    workMinutes,
    shouldShowRoundingLabel,
    roundingLabel,
    roundedClockIn,
    roundedClockOut,
    isSelectedPeriodLocked: history.isSelectedPeriodLocked,
    recordsLoaded,
    recordsError,
    error: editorError,
    isSaving,
    pendingRecordId,
    saved,
    onDateChange: handleDateChange,
    onClockInChange: (value) => setDraftValue('clockIn', value),
    onClockOutChange: (value) => setDraftValue('clockOut', value),
    onCurrentClockIn: setCurrentClockIn,
    onCurrentClockOut: setCurrentClockOut,
    onClearClockOut: clearClockOut,
    onBreakPreset: setBreakPresetMinutes,
    onBreakMinutesChange: (value) => setDraftValue('breakMinutes', value),
    onBreakMinutesBlur: handleBreakMinutesBlur,
    onSave: () => save(),
  };

  const historyModel: UserAttendanceHistoryModel = {
    historyMonth: history.effectiveHistoryMonth,
    historyMonths: history.historyMonths,
    canMoveOlderMonth: history.canMoveOlderMonth,
    canMoveNewerMonth: history.canMoveNewerMonth,
    visibleHistory: history.visibleHistory,
    historySummary: history.historySummary,
    recordsLoaded,
    recordsError,
    historyError,
    historyMetaText: history.historyMetaText,
    isHistoryPeriodLocked: history.isHistoryPeriodLocked,
    closingDay,
    periodLockMap: history.periodLockMap,
    date,
    deleteTargetId: activeDeleteTargetId,
    isSaving,
    pendingRecordId,
    overtimePolicies,
    overtimePolicyFallback,
    onMoveHistoryMonth: (direction) => {
      history.moveHistoryMonth(direction);
      setDeleteTargetId(null);
      setHistoryError('');
    },
    onHistoryMonthChange: (value) => {
      history.setHistoryMonth(value);
      setDeleteTargetId(null);
      setHistoryError('');
    },
    onSelectHistoryForEdit: selectHistoryForEdit,
    onToggleDelete: (recordId) => {
      setDeleteTargetId((current) => (current === recordId ? null : recordId));
      setHistoryError('');
    },
    onCancelDelete: () => {
      setDeleteTargetId(null);
      setHistoryError('');
    },
    onDelete: removeHistory,
  };

  return { editorModel, historyModel, onCreateRecord };
};
