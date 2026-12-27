import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  NormalizedAttendanceRecord,
  NormalizedUser,
} from '../../../client/api/types';

type UseHostUserRecordPanelInput = {
  historicalUsers: NormalizedUser[];
  monthRecordsByUserId: Map<string, NormalizedAttendanceRecord[]>;
};

export function useHostUserRecordPanel({
  historicalUsers,
  monthRecordsByUserId,
}: UseHostUserRecordPanelInput) {
  const [selectedUserRecordId, setSelectedUserRecordId] = useState<
    string | null
  >(null);
  const [renderedUserRecordId, setRenderedUserRecordId] = useState<
    string | null
  >(null);
  const [isUserRecordContentVisible, setIsUserRecordContentVisible] =
    useState(false);
  const userRecordContentTimerRef = useRef<number | null>(null);

  const clearUserRecordContentTimer = useCallback(() => {
    if (userRecordContentTimerRef.current !== null) {
      window.clearTimeout(userRecordContentTimerRef.current);
      userRecordContentTimerRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      clearUserRecordContentTimer();
    },
    [clearUserRecordContentTimer],
  );

  const selectedUserRecordUser = useMemo(
    () =>
      historicalUsers.find((user) => user.id === selectedUserRecordId) || null,
    [historicalUsers, selectedUserRecordId],
  );
  const renderedUserRecordUser = useMemo(
    () =>
      historicalUsers.find((user) => user.id === renderedUserRecordId) || null,
    [historicalUsers, renderedUserRecordId],
  );
  const renderedUserMonthRecords = renderedUserRecordId
    ? monthRecordsByUserId.get(renderedUserRecordId) || []
    : [];

  const closeUserRecordPanel = useCallback(() => {
    clearUserRecordContentTimer();
    setIsUserRecordContentVisible(false);
    setSelectedUserRecordId(null);
  }, [clearUserRecordContentTimer]);

  const selectUserRecords = useCallback(
    (userId: string) => {
      const nextUserRecordId = selectedUserRecordId === userId ? null : userId;
      clearUserRecordContentTimer();
      setIsUserRecordContentVisible(false);
      if (nextUserRecordId) {
        setRenderedUserRecordId(nextUserRecordId);
        userRecordContentTimerRef.current = window.setTimeout(() => {
          setIsUserRecordContentVisible(true);
          userRecordContentTimerRef.current = null;
        }, 110);
      }
      setSelectedUserRecordId(nextUserRecordId);
    },
    [clearUserRecordContentTimer, selectedUserRecordId],
  );

  return {
    selectedUserRecordId: selectedUserRecordUser ? selectedUserRecordId : null,
    renderedUserRecordId: renderedUserRecordUser ? renderedUserRecordId : null,
    renderedUserRecordUser,
    renderedUserMonthRecords,
    isUserRecordPanelOpen: Boolean(selectedUserRecordUser),
    isUserRecordContentVisible,
    selectUserRecords,
    closeUserRecordPanel,
    handleTransitionClosed: () => setRenderedUserRecordId(null),
    showContent: () => setIsUserRecordContentVisible(true),
  };
}
