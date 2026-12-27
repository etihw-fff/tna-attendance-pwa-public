import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ClientApiError } from '../../client/api/core';
import type {
  AppSession,
  HostSession,
  NormalizedAttendanceRecord,
  NormalizedCompanyPolicy,
  NormalizedOvertimePolicy,
  SessionPayload,
} from '../../client/api/types';
import {
  deleteRecordById,
  fetchCurrentSession,
  logoutSession,
  saveRecord,
} from '../../utils/apiClient';
import {
  userRecordsQueryKey,
  userRecordsQueryOptions,
  userRecordsQueryRootKey,
} from '../attendance/user/userRecordsQuery';
import {
  hostDashboardCompanyQueryKey,
  hostDashboardQueryRootKey,
} from '../host/dashboard/hostDashboardQuery';

type ActiveUser = {
  id: string;
  companyId: string;
  name: string;
};

export type UserRecordInput = {
  date: string;
  clockIn: string;
  clockOut: string;
  breakMinutes: number;
  expectedUpdatedAt: number | null;
};

type SessionUpdatePatch = Partial<HostSession>;

const samePolicyEntryValue = (
  left: NormalizedOvertimePolicy | null | undefined,
  right: NormalizedOvertimePolicy | null | undefined,
): boolean => {
  if (left === right) return true;
  if (!left || !right) return false;
  return (
    left.effectiveFrom === right.effectiveFrom &&
    left.overtimeEnabled === right.overtimeEnabled &&
    left.overtimeStartTime === right.overtimeStartTime
  );
};

const sameArrayValue = (
  left: NormalizedOvertimePolicy[],
  right: NormalizedOvertimePolicy[],
): boolean =>
  left.length === right.length &&
  left.every(
    (value, index) =>
      value === right[index] || samePolicyEntryValue(value, right[index]),
  );

const applyCompanyPolicyToUserSession = (
  current: AppSession | null,
  company: NormalizedCompanyPolicy,
): AppSession | null => {
  if (!current || current.role !== 'user' || current.companyId !== company.id)
    return current;

  const changed =
    current.companyName !== company.name ||
    current.companyClosingDayEnabled !== company.closingDayEnabled ||
    current.companyClosingDay !== company.closingDay ||
    current.companyTimeRoundingEnabled !== company.timeRoundingEnabled ||
    current.companyTimeRoundingMinutes !== company.timeRoundingMinutes ||
    current.companyBreakInputMode !== company.breakInputMode ||
    JSON.stringify(current.companyBreakPresetMinutes) !==
      JSON.stringify(company.breakPresetMinutes) ||
    current.companyOvertimeFeatureEnabled !== company.overtimeFeatureEnabled ||
    current.companyOvertimeEnabled !== company.overtimeEnabled ||
    current.companyOvertimeStartTime !== company.overtimeStartTime ||
    !sameArrayValue(current.companyOvertimePolicies, company.overtimePolicies);

  if (!changed) return current;

  return {
    ...current,
    companyName: company.name,
    companyClosingDayEnabled: company.closingDayEnabled,
    companyClosingDay: company.closingDay,
    companyTimeRoundingEnabled: company.timeRoundingEnabled,
    companyTimeRoundingMinutes: company.timeRoundingMinutes,
    companyBreakInputMode: company.breakInputMode,
    companyBreakPresetMinutes: company.breakPresetMinutes,
    companyOvertimeFeatureEnabled: company.overtimeFeatureEnabled,
    companyOvertimeEnabled: company.overtimeEnabled,
    companyOvertimeStartTime: company.overtimeStartTime,
    companyOvertimePolicies: company.overtimePolicies,
  };
};

export function useAttendanceAppController() {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<AppSession | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [loginScreenKey, setLoginScreenKey] = useState(0);
  const [loginNotice, setLoginNotice] = useState('');
  const [sessionCheckError, setSessionCheckError] = useState('');
  const [logoutError, setLogoutError] = useState('');
  const sessionCheckGenerationRef = useRef(0);

  const userCompanyId = session?.role === 'user' ? session.companyId : '';
  const userId = session?.role === 'user' ? session.userId : '';
  const userRecordsQuery = useQuery({
    ...userRecordsQueryOptions(userCompanyId, userId),
    enabled: Boolean(userCompanyId && userId),
  });
  // Preserve the last confirmed snapshot when a background refresh fails.
  // Record mutations remain disabled until the latest fetch succeeds.
  const userRecordsState = userRecordsQuery.data || null;
  const userRecords: NormalizedAttendanceRecord[] =
    userRecordsState?.records || [];
  const userMonthlyLocks = userRecordsState?.locks || [];
  const userRecordsLoaded =
    Boolean(userCompanyId && userId) && userRecordsQuery.isSuccess;
  const userRecordsError =
    userRecordsQuery.error instanceof Error
      ? userRecordsQuery.error.message
      : userRecordsQuery.error
        ? '記録を取得できませんでした'
        : '';

  const activeUser: ActiveUser | null =
    session?.role === 'user'
      ? {
          id: session.userId,
          companyId: session.companyId,
          name: session.displayName,
        }
      : null;

  const clearAuthenticatedQueries = useCallback(() => {
    queryClient.removeQueries({ queryKey: userRecordsQueryRootKey });
    queryClient.removeQueries({ queryKey: hostDashboardQueryRootKey });
  }, [queryClient]);

  const invalidateSessionCheckRequests = useCallback(() => {
    sessionCheckGenerationRef.current += 1;
  }, []);

  const handleLogin = useCallback(
    (nextSession: SessionPayload) => {
      invalidateSessionCheckRequests();
      clearAuthenticatedQueries();
      setLoginNotice('');
      setSessionCheckError('');
      setLogoutError('');
      setSession(nextSession);
      setSessionChecked(true);
    },
    [clearAuthenticatedQueries, invalidateSessionCheckRequests],
  );

  const handleSessionUpdate = useCallback((patch: SessionUpdatePatch = {}) => {
    setSession((current) => {
      if (!current || current.role !== 'host') return current;
      return { ...current, ...patch, role: 'host' };
    });
  }, []);

  const clearLocalSession = useCallback(() => {
    invalidateSessionCheckRequests();
    clearAuthenticatedQueries();
    setLoginScreenKey((current) => current + 1);
    setSession(null);
    setLoginNotice('');
    setLogoutError('');
  }, [clearAuthenticatedQueries, invalidateSessionCheckRequests]);

  const handleLogout = useCallback(async (): Promise<boolean> => {
    setLogoutError('');
    if (!session) {
      clearLocalSession();
      return true;
    }
    try {
      await logoutSession();
      clearLocalSession();
      return true;
    } catch (error) {
      setLogoutError(
        error instanceof ClientApiError && error.code === 'network_error'
          ? 'ログアウト要求を送信できませんでした。接続を確認してもう一度実行してください。'
          : 'ログアウトが完了したか確認できませんでした。接続を確認してもう一度実行してください。',
      );
      return false;
    }
  }, [clearLocalSession, session]);

  const checkCurrentSession = useCallback(async () => {
    const generation = sessionCheckGenerationRef.current + 1;
    sessionCheckGenerationRef.current = generation;
    setSessionChecked(false);
    setSessionCheckError('');
    try {
      const result = await fetchCurrentSession();
      if (sessionCheckGenerationRef.current !== generation) return;
      setSession(result?.session || null);
    } catch (error) {
      if (sessionCheckGenerationRef.current !== generation) return;
      setSessionCheckError(
        error instanceof Error
          ? error.message
          : '現在のログイン状態を確認できませんでした',
      );
    } finally {
      if (sessionCheckGenerationRef.current === generation)
        setSessionChecked(true);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void checkCurrentSession();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      invalidateSessionCheckRequests();
    };
  }, [checkCurrentSession, invalidateSessionCheckRequests]);

  useEffect(() => {
    const handleCompanySuspended = (
      event: WindowEventMap['tna-company-suspended'],
    ) => {
      setLoginNotice(event.detail.message);
      invalidateSessionCheckRequests();
      clearAuthenticatedQueries();
      setLoginScreenKey((current) => current + 1);
      setSession(null);
    };
    window.addEventListener('tna-company-suspended', handleCompanySuspended);
    return () =>
      window.removeEventListener(
        'tna-company-suspended',
        handleCompanySuspended,
      );
  }, [clearAuthenticatedQueries, invalidateSessionCheckRequests]);

  useEffect(() => {
    const resetToLogin = (message: string) => {
      setLoginNotice(message);
      invalidateSessionCheckRequests();
      clearAuthenticatedQueries();
      setLoginScreenKey((current) => current + 1);
      setSession(null);
    };
    const handleSessionInvalid = (
      event: WindowEventMap['tna-session-invalid'],
    ) => {
      resetToLogin(event.detail.message);
    };
    const handleCompanyPolicySync = (
      event: WindowEventMap['tna-company-policy-sync'],
    ) => {
      const { company } = event.detail;
      setSession((current) =>
        applyCompanyPolicyToUserSession(current, company),
      );
    };
    window.addEventListener('tna-session-invalid', handleSessionInvalid);
    window.addEventListener('tna-company-policy-sync', handleCompanyPolicySync);
    return () => {
      window.removeEventListener('tna-session-invalid', handleSessionInvalid);
      window.removeEventListener(
        'tna-company-policy-sync',
        handleCompanyPolicySync,
      );
    };
  }, [clearAuthenticatedQueries, invalidateSessionCheckRequests]);

  const sessionRole = session?.role;
  const sessionCompanyId = session?.companyId || '';

  useEffect(() => {
    if (!sessionRole || !sessionCompanyId) return;

    // One real background-to-foreground transition should trigger one refresh,
    // even if iOS emits visibilitychange, focus and pageshow together.
    // A focus event alone (e.g. dismissing the native date picker) is not a
    // background transition and must not cause extra network requests.
    let wasBackgrounded = document.visibilityState === 'hidden';
    let pageHidePending = false;
    const markBackgrounded = () => {
      wasBackgrounded = true;
    };
    const refreshIfResumed = () => {
      if (!wasBackgrounded || document.visibilityState !== 'visible') return;
      wasBackgrounded = false;

      // The active period/user query stays rendered while being refreshed.
      // Server-side period-lock checks remain authoritative for mutations.
      const queryKey =
        sessionRole === 'host'
          ? hostDashboardCompanyQueryKey(sessionCompanyId)
          : userRecordsQueryKey(sessionCompanyId, userId);
      void queryClient.refetchQueries(
        { queryKey, type: 'active' },
        { cancelRefetch: false },
      );
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') markBackgrounded();
      else refreshIfResumed();
    };
    const handlePageHide = () => {
      pageHidePending = true;
      markBackgrounded();
    };
    const handlePageShow = (event: PageTransitionEvent) => {
      // A persisted pageshow can follow visibilitychange for the SAME resume.
      // Do not start another fetch if that pagehide was already consumed.
      if (event.persisted && !pageHidePending) markBackgrounded();
      pageHidePending = false;
      refreshIfResumed();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('focus', refreshIfResumed);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('focus', refreshIfResumed);
    };
  }, [queryClient, sessionRole, sessionCompanyId, userId]);

  const upsertUserRecord = useCallback(
    async (
      targetUserId: string,
      payload: UserRecordInput,
      companyId: string,
    ): Promise<NormalizedAttendanceRecord> => {
      const saved = await saveRecord({
        companyId,
        userId: targetUserId,
        date: payload.date,
        clockIn: payload.clockIn,
        clockOut: payload.clockOut,
        breakMinutes: payload.breakMinutes,
        expectedUpdatedAt: payload.expectedUpdatedAt,
      });
      await queryClient.invalidateQueries({
        queryKey: userRecordsQueryKey(companyId, targetUserId),
      });
      return saved;
    },
    [queryClient],
  );

  const deleteUserRecord = useCallback(
    async (recordId: string, expectedUpdatedAt: number): Promise<void> => {
      if (session?.role !== 'user') return;
      await deleteRecordById({
        companyId: session.companyId,
        recordId,
        expectedUpdatedAt,
      });
      await queryClient.invalidateQueries({
        queryKey: userRecordsQueryKey(session.companyId, session.userId),
      });
    },
    [queryClient, session],
  );

  return {
    session,
    sessionChecked,
    activeUser,
    userRecords,
    userMonthlyLocks,
    userRecordsLoaded,
    userRecordsError,
    refreshUserRecords: () =>
      userRecordsQuery.refetch({ cancelRefetch: false }),
    loginScreenKey,
    loginNotice,
    sessionCheckError,
    logoutError,
    handleLogin,
    handleSessionUpdate,
    handleLogout,
    checkCurrentSession,
    upsertUserRecord,
    deleteUserRecord,
  };
}
