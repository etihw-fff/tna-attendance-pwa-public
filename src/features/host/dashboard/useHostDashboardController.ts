import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  calcOvertimeWorkMinutes,
  calcRegularWorkMinutes,
  calcWorkMinutes,
  getRecordsForMonth,
  isRecordIncomplete,
} from '../../../utils/attendance';
import { formatDurationHM } from '../../../utils/dateTime';
import { formatTimeRoundingLabel } from '../../../utils/timeRounding';
import { shouldShowHistoricalOvertimeForRecords } from '../../../utils/overtimeSettings';
import {
  formatPeriodRangeFromLock,
  getCurrentPeriod,
  isValidPeriod,
  shiftPeriod,
} from '../../../utils/period';
import {
  lockMonthlyPeriod,
  unlockMonthlyPeriod,
} from '../../../utils/apiClient';
import {
  hostDashboardCompanyQueryKey,
  hostDashboardQueryKey,
  hostDashboardQueryOptions,
} from './hostDashboardQuery';
import type {
  HostDashboard,
  HostSession,
  NormalizedAttendanceRecord,
} from '../../../client/api/types';
import type { HostCompanyPolicySetter, HostCompanyPolicyState } from '../types';
import type { HostMonthlySummaryItem, PeriodLockAction } from './types';

const EMPTY_HISTORICAL_USERS: HostDashboard['historicalUsers'] = [];
const EMPTY_RECORDS: HostDashboard['records'] = [];

export function useHostDashboardController(host: HostSession) {
  const queryClient = useQueryClient();
  const companyId = host.companyId;
  const initialCompanyPolicy: HostCompanyPolicyState = {
    closingDayEnabled: host.companyClosingDayEnabled,
    closingDay: host.companyClosingDay,
    planCode: host.companyPlanCode,
    planLabel: host.companyPlanLabel,
    timeRoundingEnabled: host.companyTimeRoundingEnabled,
    timeRoundingMinutes: host.companyTimeRoundingMinutes,
    breakInputMode: host.companyBreakInputMode,
    breakPresetMinutes: host.companyBreakPresetMinutes,
    overtimeFeatureEnabled: host.companyOvertimeFeatureEnabled,
    overtimeEnabled: host.companyOvertimeEnabled,
    overtimeStartTime: host.companyOvertimeStartTime,
    overtimePolicies: host.companyOvertimePolicies,
  };
  const [month, setMonth] = useState(() =>
    getCurrentPeriod(host.companyClosingDay),
  );
  const [draftMonth, setDraftMonth] = useState(month);
  const selectedMonthRef = useRef(month);
  const [lastKnownSelectablePeriod, setLastKnownSelectablePeriod] = useState(
    () => getCurrentPeriod(host.companyClosingDay),
  );
  const [followCurrentPeriod, setFollowCurrentPeriod] = useState(true);
  const [periodLockActionError, setPeriodLockActionError] = useState('');
  const [periodLockPhase, setPeriodLockPhase] = useState<
    'idle' | 'saving' | 'refreshing'
  >('idle');
  const periodLockPendingRef = useRef(false);

  const dashboardQuery = useQuery({
    ...hostDashboardQueryOptions(companyId, month),
    enabled: Boolean(companyId && month),
  });
  const dashboard = dashboardQuery.data;
  const companyName = dashboard?.company.name || host.companyName;
  const companyPolicy: HostCompanyPolicyState =
    dashboard?.company || initialCompanyPolicy;
  const closingDay = companyPolicy.closingDay;
  const roundingLabel = formatTimeRoundingLabel(
    companyPolicy.timeRoundingMinutes,
  );
  const managedUsers = dashboard?.users || [];
  const historicalUsers = dashboard?.historicalUsers ?? EMPTY_HISTORICAL_USERS;
  const userLimit = dashboard?.company.userLimit ?? null;
  const records = dashboard?.records ?? EMPTY_RECORDS;
  const periodLock = dashboard?.lock || null;
  const periodRange = dashboard?.periodRange || null;
  const dashboardLoaded = Boolean(dashboard);
  const dashboardError = dashboardQuery.error
    ? dashboardQuery.error instanceof Error
      ? dashboardQuery.error.message
      : dashboardLoaded
        ? '情報を再取得できませんでした'
        : '情報を取得できませんでした'
    : '';
  const isDashboardRefreshing = dashboardQuery.isRefetching;
  const refetchDashboard = dashboardQuery.refetch;

  const cancelDashboardRequests = () => {
    void queryClient.cancelQueries({
      queryKey: hostDashboardCompanyQueryKey(companyId),
    });
  };

  const updateDashboard = (
    updater: (current: HostDashboard) => HostDashboard,
  ) => {
    queryClient.setQueryData<HostDashboard>(
      hostDashboardQueryKey(companyId, month),
      (current) => (current ? updater(current) : current),
    );
  };

  const updateCompanyPolicy: HostCompanyPolicySetter = (nextPolicy) => {
    updateDashboard((current) => {
      const next =
        typeof nextPolicy === 'function'
          ? nextPolicy(current.company)
          : nextPolicy;
      return {
        ...current,
        company: { ...current.company, ...next },
      };
    });
  };

  const refreshDashboard = async () => {
    // Do not cancel the lock operation's authoritative refetch.
    if (periodLockPendingRef.current) return;
    setPeriodLockActionError('');
    await refetchDashboard({ cancelRefetch: true });
  };

  const companyUserIds = useMemo(
    () => new Set(historicalUsers.map((user) => user.id)),
    [historicalUsers],
  );
  const usersById = useMemo(
    () => Object.fromEntries(historicalUsers.map((user) => [user.id, user])),
    [historicalUsers],
  );
  const companyRecords = useMemo(
    () =>
      records.filter(
        (record) =>
          record.companyId === companyId && companyUserIds.has(record.userId),
      ),
    [companyId, companyUserIds, records],
  );
  const monthRecords = useMemo(
    () =>
      getRecordsForMonth(companyRecords, month, closingDay, periodRange).sort(
        (left, right) =>
          left.date.localeCompare(right.date) ||
          (usersById[left.userId]?.displayName || '').localeCompare(
            usersById[right.userId]?.displayName || '',
          ),
      ),
    [closingDay, companyRecords, month, periodRange, usersById],
  );
  const monthRecordsByUserId = useMemo(() => {
    const grouped = new Map<string, NormalizedAttendanceRecord[]>();
    monthRecords.forEach((record) => {
      const userRecords = grouped.get(record.userId);
      if (userRecords) userRecords.push(record);
      else grouped.set(record.userId, [record]);
    });
    return grouped;
  }, [monthRecords]);
  const incompleteMonthRecords = useMemo(
    () => monthRecords.filter(isRecordIncomplete),
    [monthRecords],
  );
  // Keep the server's upper limit stable while switching between month queries.
  const currentSelectablePeriod =
    dashboard?.currentPeriod || lastKnownSelectablePeriod;

  useEffect(() => {
    const current = dashboard?.currentPeriod;
    if (!current || current === lastKnownSelectablePeriod) return undefined;
    const frame = window.requestAnimationFrame(() => {
      setLastKnownSelectablePeriod(current);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [dashboard?.currentPeriod, lastKnownSelectablePeriod]);
  const selectedPeriodRangeLabel = formatPeriodRangeFromLock(
    periodRange,
    month,
    closingDay,
  );

  useEffect(() => {
    const serverCurrentPeriod = dashboard?.currentPeriod || '';
    if (
      periodLockPhase !== 'idle' ||
      !followCurrentPeriod ||
      !serverCurrentPeriod ||
      serverCurrentPeriod === month
    )
      return undefined;
    const frame = window.requestAnimationFrame(() => {
      if (periodLockPendingRef.current) return;
      selectedMonthRef.current = serverCurrentPeriod;
      setMonth(serverCurrentPeriod);
      setDraftMonth(serverCurrentPeriod);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [dashboard?.currentPeriod, followCurrentPeriod, month, periodLockPhase]);

  const overtimePolicyFallback = {
    overtimeFeatureEnabled: companyPolicy.overtimeFeatureEnabled,
    overtimeEnabled: companyPolicy.overtimeEnabled,
    overtimeStartTime: companyPolicy.overtimeStartTime,
  };
  const showMonthOvertimeColumns = useMemo(
    () =>
      shouldShowHistoricalOvertimeForRecords(
        monthRecords,
        companyPolicy.overtimePolicies,
        {
          overtimeFeatureEnabled: companyPolicy.overtimeFeatureEnabled,
          overtimeEnabled: companyPolicy.overtimeEnabled,
          overtimeStartTime: companyPolicy.overtimeStartTime,
        },
      ),
    [
      companyPolicy.overtimeEnabled,
      companyPolicy.overtimeFeatureEnabled,
      companyPolicy.overtimePolicies,
      companyPolicy.overtimeStartTime,
      monthRecords,
    ],
  );
  const summary = useMemo<HostMonthlySummaryItem[]>(
    () =>
      historicalUsers
        .filter((user) => user.isActive || monthRecordsByUserId.has(user.id))
        .map((user) => {
          const userRecords = monthRecordsByUserId.get(user.id) || [];
          const completeRecords = userRecords.filter(
            (record) => !isRecordIncomplete(record),
          );
          const totalMinutes = completeRecords.reduce(
            (sum, record) => sum + calcWorkMinutes(record),
            0,
          );
          const regularMinutes = completeRecords.reduce(
            (sum, record) => sum + calcRegularWorkMinutes(record),
            0,
          );
          const overtimeMinutes = completeRecords.reduce(
            (sum, record) => sum + calcOvertimeWorkMinutes(record),
            0,
          );
          return {
            user,
            days: new Set(userRecords.map((record) => record.date)).size,
            hours: formatDurationHM(totalMinutes),
            regularHours: formatDurationHM(regularMinutes),
            overtimeHours: formatDurationHM(overtimeMinutes),
            incompleteCount: userRecords.filter(isRecordIncomplete).length,
          };
        }),
    [historicalUsers, monthRecordsByUserId],
  );

  useEffect(() => {
    selectedMonthRef.current = month;
  }, [month]);

  const commitDraftMonth = (value: string) => {
    if (periodLockPendingRef.current) return false;
    if (
      !isValidPeriod(value) ||
      value < '0001-01' ||
      value > currentSelectablePeriod ||
      value === selectedMonthRef.current
    ) {
      setDraftMonth(selectedMonthRef.current);
      return false;
    }
    // Update synchronously: rapid taps must advance from the last requested
    // period, not from the React render that created this callback.
    selectedMonthRef.current = value;
    setFollowCurrentPeriod(false);
    setMonth(value);
    setDraftMonth(value);
    setPeriodLockActionError('');
    return true;
  };

  const changeDraftMonth = (value: string) => {
    if (periodLockPendingRef.current) return;
    setDraftMonth(value);
  };

  const shiftSelectedMonth = (direction: -1 | 1) => {
    if (periodLockPendingRef.current) return false;
    const nextPeriod = shiftPeriod(selectedMonthRef.current, direction);
    return commitDraftMonth(nextPeriod);
  };

  const changePeriodLock = async (action: PeriodLockAction) => {
    // A pointer can finish twice before React re-renders. Reserve the request
    // synchronously, and always write results to the period being changed.
    if (periodLockPendingRef.current) return;
    periodLockPendingRef.current = true;
    const requestedPeriod = selectedMonthRef.current;
    setPeriodLockPhase('saving');
    setPeriodLockActionError('');
    let lockSaved = false;
    try {
      const state =
        action === 'lock'
          ? await lockMonthlyPeriod({ companyId, period: requestedPeriod })
          : await unlockMonthlyPeriod({ companyId, period: requestedPeriod });
      lockSaved = true;
      if (selectedMonthRef.current === requestedPeriod) {
        // Wait for any earlier dashboard fetch to stop writing stale lock data.
        await queryClient.cancelQueries({
          queryKey: hostDashboardQueryKey(companyId, requestedPeriod),
          exact: true,
        });
        queryClient.setQueryData<HostDashboard>(
          hostDashboardQueryKey(companyId, requestedPeriod),
          (current) => (current ? { ...current, lock: state.lock } : current),
        );
        setPeriodLockPhase('refreshing');
        // Keep the swipe disabled until its automatic data refresh finishes.
        // A failed refresh must not undo a successfully saved lock.
        const refreshed = await refetchDashboard({ cancelRefetch: true });
        if (refreshed.isError && selectedMonthRef.current === requestedPeriod) {
          setPeriodLockActionError(
            '締め状態は保存されましたが、情報を再取得できませんでした。再読み込みしてください。',
          );
        }
      }
    } catch (error) {
      if (selectedMonthRef.current === requestedPeriod) {
        setPeriodLockActionError(
          lockSaved
            ? '締め状態は保存されましたが、情報を再取得できませんでした。再読み込みしてください。'
            : error instanceof Error
              ? error.message
              : '締め状態を変更できませんでした',
        );
      }
    } finally {
      periodLockPendingRef.current = false;
      setPeriodLockPhase('idle');
    }
  };

  const refreshAfterClosingDayChange = () => {
    setPeriodLockActionError('');
    setFollowCurrentPeriod(true);
    void refreshDashboard();
  };

  return {
    companyId,
    companyName,
    companyPolicy,
    closingDay,
    roundingLabel,
    month,
    draftMonth,
    setDraftMonth: changeDraftMonth,
    managedUsers,
    historicalUsers,
    userLimit,
    monthRecordsByUserId,
    incompleteMonthRecords,
    currentSelectablePeriod,
    periodLock,
    periodRange,
    selectedPeriodRangeLabel,
    dashboardLoaded,
    dashboardError,
    recordsLoaded: dashboardLoaded,
    managedUsersLoaded: dashboardLoaded,
    periodLockLoaded: dashboardLoaded,
    recordsError: dashboardError,
    managedUsersError: dashboardError,
    periodLockError: periodLockActionError || dashboardError,
    isDashboardRefreshing,
    isPeriodLockPending: periodLockPhase !== 'idle',
    isPeriodLockRefreshing: periodLockPhase === 'refreshing',
    overtimePolicyFallback,
    showMonthOvertimeColumns,
    summary,
    cancelDashboardRequests,
    updateDashboard,
    updateCompanyPolicy,
    refreshDashboard,
    refreshAfterClosingDayChange,
    commitDraftMonth,
    shiftSelectedMonth,
    changePeriodLock,
  };
}
