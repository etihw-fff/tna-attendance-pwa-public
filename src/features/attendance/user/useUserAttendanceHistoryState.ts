import { useMemo, useState } from 'react';
import type {
  NormalizedAttendanceRecord,
  NormalizedMonthlyLock,
} from '../../../client/api/types';
import {
  calcWorkMinutes,
  getAdjacentMonth,
  getAvailableRecordMonths,
  getInitialHistoryMonth,
  getPeriodRangeForMonth,
  getRecordPeriod,
  getRecordsForMonth,
  isRecordIncomplete,
} from '../../../utils/attendance';
import {
  formatClosingDayLabel,
  formatPeriodRangeFromLock,
  getCurrentPeriod,
} from '../../../utils/period';
import type { PeriodLockMap } from './types';

type UserAttendanceHistoryStateOptions = {
  records: NormalizedAttendanceRecord[];
  monthlyLocks: NormalizedMonthlyLock[];
  closingDay: number | null;
  date: string;
  roundingLabel: string;
  shouldShowRoundingLabel: boolean;
};

export function useUserAttendanceHistoryState({
  records,
  monthlyLocks,
  closingDay,
  date,
  roundingLabel,
  shouldShowRoundingLabel,
}: UserAttendanceHistoryStateOptions) {
  const periodLockMap = useMemo<PeriodLockMap>(
    () => Object.fromEntries(monthlyLocks.map((lock) => [lock.period, lock])),
    [monthlyLocks],
  );
  const [historyMonth, setHistoryMonth] = useState(() =>
    getInitialHistoryMonth(closingDay),
  );

  const historyMonths = useMemo(
    () =>
      getAvailableRecordMonths(
        records,
        closingDay,
        getCurrentPeriod(closingDay),
        periodLockMap,
      ),
    [records, closingDay, periodLockMap],
  );
  const effectiveHistoryMonth = historyMonths.includes(historyMonth)
    ? historyMonth
    : historyMonths[0] || getCurrentPeriod(closingDay);
  const selectedPeriod = getRecordPeriod(date, closingDay, periodLockMap);
  const selectedPeriodLock = periodLockMap[selectedPeriod] || null;
  const historyPeriodLock = periodLockMap[effectiveHistoryMonth] || null;
  const historyPeriodRange = getPeriodRangeForMonth(
    effectiveHistoryMonth,
    closingDay,
    periodLockMap,
  );

  const visibleHistory = useMemo(
    () =>
      getRecordsForMonth(
        records,
        effectiveHistoryMonth,
        closingDay,
        periodLockMap,
      ),
    [records, effectiveHistoryMonth, closingDay, periodLockMap],
  );
  const historySummary = useMemo(
    () => ({
      days: new Set(visibleHistory.map((record) => record.date)).size,
      minutes: visibleHistory.reduce(
        (sum, record) => sum + calcWorkMinutes(record),
        0,
      ),
      incompleteCount: visibleHistory.filter(isRecordIncomplete).length,
    }),
    [visibleHistory],
  );
  const currentHistoryMonthIndex = historyMonths.indexOf(effectiveHistoryMonth);
  const canMoveOlderMonth =
    currentHistoryMonthIndex >= 0 &&
    currentHistoryMonthIndex < historyMonths.length - 1;
  const canMoveNewerMonth = currentHistoryMonthIndex > 0;
  const historyMetaText = [
    formatClosingDayLabel(closingDay),
    formatPeriodRangeFromLock(
      historyPeriodRange,
      effectiveHistoryMonth,
      closingDay,
    ),
    ...(shouldShowRoundingLabel ? [roundingLabel] : []),
  ].join(' / ');

  const moveHistoryMonth = (direction: 'prev' | 'next') => {
    setHistoryMonth(
      getAdjacentMonth(historyMonths, effectiveHistoryMonth, direction),
    );
  };

  return {
    periodLockMap,
    historyMonths,
    effectiveHistoryMonth,
    setHistoryMonth,
    moveHistoryMonth,
    visibleHistory,
    historySummary,
    canMoveOlderMonth,
    canMoveNewerMonth,
    historyMetaText,
    isSelectedPeriodLocked: Boolean(selectedPeriodLock),
    isHistoryPeriodLocked: Boolean(historyPeriodLock),
  };
}
