import { useEffect, useRef, useState } from 'react';
import { useWatch } from 'react-hook-form';
import {
  scrollElementIntoView,
  scrollFocusedControlIntoView,
} from '../../../utils/document';
import {
  createHostUser,
  deactivateHostUser,
  revealHostUserPin,
  updateHostUser,
} from '../../../utils/apiClient';
import { useHostUserForms } from './useHostUserForms';
import {
  isHostUserEditPinReadyForVerification,
  type HostUserCreateFormValues,
  type HostUserEditFormValues,
} from './hostUserForms';
import type { HostDashboard, NormalizedUser } from '../../../client/api/types';

type UseHostUserManagementInput = {
  companyId: string;
  companyUsers: NormalizedUser[];
  userLimit: number | null;
  managedUsersLoaded: boolean;
  managedUsersError: string;
  cancelDashboardRequests: () => void;
  updateDashboard: (updater: (current: HostDashboard) => HostDashboard) => void;
  refreshDashboard: () => Promise<void>;
  closeUserRecordPanel: () => void;
  onCreateSuccess?: () => void;
};

function useKeyboardPanelErrorScroll(error: string, panelSelector: string) {
  useEffect(() => {
    if (!error) return;
    const target = document.activeElement;
    if (!target?.closest?.(panelSelector)) return;
    requestAnimationFrame(() => scrollFocusedControlIntoView(target));
    const timer = window.setTimeout(
      () => scrollFocusedControlIntoView(target),
      180,
    );
    return () => window.clearTimeout(timer);
  }, [error, panelSelector]);
}

const upsertUser = (users: NormalizedUser[], nextUser: NormalizedUser) => [
  ...users.filter((user) => user.id !== nextUser.id),
  nextUser,
];

const updateUser = (users: NormalizedUser[], nextUser: NormalizedUser) =>
  users.map((user) =>
    user.id === nextUser.id ? { ...user, ...nextUser } : user,
  );

export function useHostUserManagement({
  companyId,
  companyUsers,
  userLimit,
  managedUsersLoaded,
  managedUsersError,
  cancelDashboardRequests,
  updateDashboard,
  refreshDashboard,
  closeUserRecordPanel,
  onCreateSuccess,
}: UseHostUserManagementInput) {
  const { create: createForm, edit: editForm } = useHostUserForms();
  const [displayName, loginName, pin] = useWatch({
    control: createForm.control,
    name: ['displayName', 'loginName', 'pin'] as const,
  });
  const [editDisplayName, editLoginName, editPin] = useWatch({
    control: editForm.control,
    name: ['displayName', 'loginName', 'pin'] as const,
  });
  const [showCreatePin, setShowCreatePin] = useState(false);
  const [showEditPin, setShowEditPin] = useState(false);
  const [revealedPins, setRevealedPins] = useState<Record<string, string>>({});
  const [createError, setCreateError] = useState('');
  const [managedUserErrors, setManagedUserErrors] = useState<
    Record<string, string>
  >({});
  const [deactivationTargetUserId, setDeactivationTargetUserId] = useState<
    string | null
  >(null);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editingUserExpectedUpdatedAt, setEditingUserExpectedUpdatedAt] =
    useState<number | null>(null);
  const [editError, setEditError] = useState('');
  const [isUserRequestPending, setIsUserRequestPending] = useState(false);
  const [userRequestLabel, setUserRequestLabel] = useState('');
  const [userRequestTargetId, setUserRequestTargetId] = useState<string | null>(
    null,
  );
  const userListRef = useRef<HTMLDivElement | null>(null);
  const managedUserScrollTimerRef = useRef<number | null>(null);
  const pinRevealGenerationRef = useRef(0);

  useEffect(
    () => () => {
      if (managedUserScrollTimerRef.current !== null) {
        window.clearTimeout(managedUserScrollTimerRef.current);
        managedUserScrollTimerRef.current = null;
      }
    },
    [],
  );

  useEffect(() => {
    // A revealed User PIN must not remain displayed when the host PWA is
    // backgrounded. Also discard any reveal response that arrives afterwards.
    const concealSensitivePins = () => {
      pinRevealGenerationRef.current += 1;
      setRevealedPins({});
      setShowCreatePin(false);
      setShowEditPin(false);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') concealSensitivePins();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', concealSensitivePins);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', concealSensitivePins);
    };
  }, []);

  const userLimitLabel =
    userLimit === null
      ? `${companyUsers.length} / ∞`
      : `${companyUsers.length} / ${userLimit}`;
  const isUserLimitReached =
    userLimit !== null && companyUsers.length >= userLimit;
  const activeDeactivationTargetUserId =
    deactivationTargetUserId &&
    companyUsers.some((user) => user.id === deactivationTargetUserId)
      ? deactivationTargetUserId
      : null;
  const activeEditingUserId =
    editingUserId && companyUsers.some((user) => user.id === editingUserId)
      ? editingUserId
      : null;
  const createUserFormError =
    createForm.formState.errors.displayName?.message ||
    createForm.formState.errors.loginName?.message ||
    createForm.formState.errors.pin?.message ||
    createError;
  const editUserFormError =
    editForm.formState.errors.displayName?.message ||
    editForm.formState.errors.loginName?.message ||
    editForm.formState.errors.pin?.message ||
    editError;

  useKeyboardPanelErrorScroll(
    createUserFormError,
    '[data-tna-keyboard-panel="host-user-create"]',
  );
  useKeyboardPanelErrorScroll(
    editUserFormError,
    '[data-tna-keyboard-panel="host-user-edit"]',
  );

  const setManagedUserError = (userId: string, message: string) => {
    setManagedUserErrors((current) => {
      if (!message) {
        if (!current[userId]) return current;
        const next = { ...current };
        delete next[userId];
        return next;
      }
      if (current[userId] === message) return current;
      return { ...current, [userId]: message };
    });
  };

  const invalidateSensitivePinDisplays = () => {
    pinRevealGenerationRef.current += 1;
    setRevealedPins({});
  };

  const scrollToManagedUser = (
    userId: string,
    { delay = 120 }: { delay?: number } = {},
  ) => {
    if (!userId) return;
    if (managedUserScrollTimerRef.current !== null) {
      window.clearTimeout(managedUserScrollTimerRef.current);
    }
    managedUserScrollTimerRef.current = window.setTimeout(() => {
      managedUserScrollTimerRef.current = null;
      const card = userListRef.current?.querySelector?.(
        `[data-tna-host-user-id="${CSS.escape(userId)}"]`,
      );
      scrollElementIntoView(card, {
        gap: 20,
        topGap: 16,
        behavior: 'smooth',
        delay: 0,
      });
    }, delay);
  };

  const revealUserPin = async (user: NormalizedUser) => {
    setManagedUserError(user.id, '');
    const revealGeneration = pinRevealGenerationRef.current;
    try {
      const result = await revealHostUserPin({ userId: user.id });
      if (pinRevealGenerationRef.current !== revealGeneration) return;
      setRevealedPins((current) => ({
        ...current,
        [user.id]: result.pin,
      }));
    } catch (requestError) {
      if (pinRevealGenerationRef.current !== revealGeneration) return;
      setManagedUserError(
        user.id,
        requestError instanceof Error
          ? requestError.message
          : 'PINを表示できませんでした',
      );
    }
  };

  const hideRevealedUserPin = (userId: string) => {
    pinRevealGenerationRef.current += 1;
    setRevealedPins((current) => {
      if (!current[userId]) return current;
      const next = { ...current };
      delete next[userId];
      return next;
    });
  };

  const createUser = async ({
    displayName: validatedDisplayName,
    loginName: validatedLoginName,
    pin: validatedPin,
  }: HostUserCreateFormValues) => {
    if (isUserRequestPending) return;
    setCreateError('');
    if (isUserLimitReached)
      return setCreateError(
        `登録可能なuser数の上限（${userLimit}名）に達しています。userを利用停止するか、上限を変更してください`,
      );

    setIsUserRequestPending(true);
    setUserRequestLabel('userを追加中');
    setUserRequestTargetId('create');
    try {
      const created = await createHostUser({
        companyId,
        displayName: validatedDisplayName,
        loginName: validatedLoginName,
        pin: validatedPin,
      });
      cancelDashboardRequests();
      updateDashboard((current) => ({
        ...current,
        users: upsertUser(current.users, created),
        historicalUsers: upsertUser(current.historicalUsers, created),
      }));
      scrollToManagedUser(created.id, { delay: 80 });
      void refreshDashboard().then(() => {
        scrollToManagedUser(created.id, { delay: 80 });
      });
      createForm.reset();
      setDeactivationTargetUserId(null);
      onCreateSuccess?.();
    } catch (requestError) {
      setCreateError(
        requestError instanceof Error
          ? requestError.message
          : 'userを追加できませんでした',
      );
    } finally {
      setIsUserRequestPending(false);
      setUserRequestLabel('');
      setUserRequestTargetId(null);
    }
  };

  const startEditUser = (user: NormalizedUser) => {
    const closingCurrentEdit = editingUserId === user.id;
    if (closingCurrentEdit) {
      setEditingUserId(null);
      setEditingUserExpectedUpdatedAt(null);
      return;
    }

    setManagedUserError(user.id, '');
    setEditingUserId(user.id);
    setEditingUserExpectedUpdatedAt(user.updatedAt);
    editForm.reset({
      displayName: user.displayName,
      loginName: user.loginName,
      pin: '',
    });
    setShowEditPin(false);
    setEditError('');
    setDeactivationTargetUserId(null);
    closeUserRecordPanel();
  };

  const saveEditUser = async (
    user: NormalizedUser,
    {
      displayName: validatedDisplayName,
      loginName: validatedLoginName,
      pin: validatedPin,
    }: HostUserEditFormValues,
  ) => {
    if (
      isUserRequestPending ||
      editingUserId !== user.id ||
      editingUserExpectedUpdatedAt === null
    )
      return;
    setEditError('');

    setIsUserRequestPending(true);
    setUserRequestLabel('保存中');
    setUserRequestTargetId(user.id);
    try {
      const updated = await updateHostUser({
        userId: user.id,
        expectedUpdatedAt: editingUserExpectedUpdatedAt,
        displayName: validatedDisplayName,
        loginName: validatedLoginName,
        ...(validatedPin ? { pin: validatedPin } : {}),
      });
      cancelDashboardRequests();
      updateDashboard((current) => ({
        ...current,
        users: updateUser(current.users, updated),
        historicalUsers: updateUser(current.historicalUsers, updated),
      }));
      if (validatedPin) invalidateSensitivePinDisplays();
      void refreshDashboard();
      setEditingUserId(null);
      setEditingUserExpectedUpdatedAt(null);
    } catch (requestError) {
      setEditError(
        requestError instanceof Error
          ? requestError.message
          : 'userを保存できませんでした',
      );
    } finally {
      setIsUserRequestPending(false);
      setUserRequestLabel('');
      setUserRequestTargetId(null);
    }
  };

  const deactivateUser = async (userId: string) => {
    if (
      isUserRequestPending ||
      !companyUsers.some((user) => user.id === userId)
    )
      return;
    setIsUserRequestPending(true);
    setUserRequestLabel('利用停止中');
    setUserRequestTargetId(userId);
    setManagedUserError(userId, '');
    try {
      await deactivateHostUser({ userId });
      cancelDashboardRequests();
      updateDashboard((current) => ({
        ...current,
        users: current.users.filter((user) => user.id !== userId),
        historicalUsers: current.historicalUsers.map((user) =>
          user.id === userId ? { ...user, isActive: false } : user,
        ),
      }));
      invalidateSensitivePinDisplays();
      void refreshDashboard();
      setDeactivationTargetUserId(null);
    } catch (requestError) {
      setManagedUserError(
        userId,
        requestError instanceof Error
          ? requestError.message
          : 'userを利用停止できませんでした',
      );
    } finally {
      setIsUserRequestPending(false);
      setUserRequestLabel('');
      setUserRequestTargetId(null);
    }
  };

  const toggleUserDeactivation = (userId: string) => {
    if (deactivationTargetUserId === userId) {
      setDeactivationTargetUserId(null);
      return;
    }

    setManagedUserError(userId, '');
    setDeactivationTargetUserId(userId);
    setEditingUserId(null);
    setEditingUserExpectedUpdatedAt(null);
    closeUserRecordPanel();
  };

  return {
    model: {
      userListRef,
      userLimitLabel,
      displayName,
      loginName,
      pin,
      showCreatePin,
      isUserRequestPending,
      isUserLimitReached,
      error: createUserFormError,
      userRequestTargetId,
      userRequestLabel,
      validateCreateForVerification: () => createForm.trigger(),
      managedUsersError,
      managedUsersLoaded,
      onRetryManagedUsers: refreshDashboard,
      companyUsers,
      deactivationTargetUserId: activeDeactivationTargetUserId,
      editingUserId: activeEditingUserId,
      revealedPins,
      managedUserErrors,
      editDisplayName,
      editLoginName,
      editPin,
      showEditPin,
      editError: editUserFormError,
      isEditPinReadyForVerification: () =>
        isHostUserEditPinReadyForVerification(editForm.getValues()),
      onDisplayNameChange: (value: string) => {
        createForm.setValue('displayName', value, { shouldDirty: true });
        createForm.clearErrors('displayName');
      },
      onLoginNameChange: (value: string) => {
        createForm.setValue('loginName', value, { shouldDirty: true });
        createForm.clearErrors('loginName');
      },
      onPinChange: (value: string) => {
        createForm.setValue('pin', value, { shouldDirty: true });
        createForm.clearErrors('pin');
      },
      onToggleCreatePin: () => setShowCreatePin((value) => !value),
      onCreateUser: () => createForm.handleSubmit(createUser)(),
      onRevealUserPin: revealUserPin,
      onHideRevealedUserPin: hideRevealedUserPin,
      onStartEditUser: startEditUser,
      onToggleUserDeactivation: toggleUserDeactivation,
      onEditDisplayNameChange: (value: string) => {
        editForm.setValue('displayName', value, { shouldDirty: true });
        editForm.clearErrors('displayName');
      },
      onEditLoginNameChange: (value: string) => {
        editForm.setValue('loginName', value, { shouldDirty: true });
        editForm.clearErrors('loginName');
      },
      onEditPinChange: (value: string) => {
        editForm.setValue('pin', value, { shouldDirty: true });
        editForm.clearErrors('pin');
      },
      onToggleEditPin: () => setShowEditPin((value) => !value),
      onCancelEdit: () => {
        setEditingUserId(null);
        setEditingUserExpectedUpdatedAt(null);
      },
      onSaveEditUser: (user: NormalizedUser) =>
        editForm.handleSubmit((values) => saveEditUser(user, values))(),
      onCancelUserDeactivation: () => setDeactivationTargetUserId(null),
      onDeactivateUser: deactivateUser,
    },
    clearTransientSelection: () => {
      setDeactivationTargetUserId(null);
      setEditingUserId(null);
      setEditingUserExpectedUpdatedAt(null);
      invalidateSensitivePinDisplays();
    },
  };
}
