import type { RefObject } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  blockAnimate,
  blockInitial,
  blockTransition,
  quickMotionTransition,
  sectionTitleTone,
} from '../../../constants';
import type { NormalizedUser } from '../../../client/api/types';
import {
  flatCardStackClass,
  plainStatusErrorClass,
  plainStatusTextClass,
  sectionHeadingRowClass,
} from '../../../components/layoutClassNames';
import { usePasskeyAvailability } from '../../auth/usePasskeyAvailability';
import { HostManagedUserCard } from './HostManagedUserCard';
import { HostUserCreateCard } from './HostUserCreateCard';
import { GhostButton } from '../../../components/ui';

export type HostUserManagementModel = {
  userListRef: RefObject<HTMLDivElement | null>;
  userLimitLabel: string;
  displayName: string;
  loginName: string;
  pin: string;
  showCreatePin: boolean;
  isUserRequestPending: boolean;
  isUserLimitReached: boolean;
  error: string;
  userRequestTargetId: string | null;
  userRequestLabel: string;
  validateCreateForVerification: () => boolean | Promise<boolean>;
  managedUsersError: string;
  managedUsersLoaded: boolean;
  onRetryManagedUsers?: () => void | Promise<void>;
  companyUsers: NormalizedUser[];
  deactivationTargetUserId: string | null;
  editingUserId: string | null;
  revealedPins: Record<string, string>;
  managedUserErrors: Record<string, string>;
  editDisplayName: string;
  editLoginName: string;
  editPin: string;
  showEditPin: boolean;
  editError: string;
  isEditPinReadyForVerification: () => boolean;
  onDisplayNameChange: (value: string) => void;
  onLoginNameChange: (value: string) => void;
  onPinChange: (value: string) => void;
  onToggleCreatePin: () => void;
  onCreateUser: () => void | Promise<void>;
  onRevealUserPin: (user: NormalizedUser) => void | Promise<void>;
  onHideRevealedUserPin: (userId: string) => void;
  onStartEditUser: (user: NormalizedUser) => void;
  onToggleUserDeactivation: (userId: string) => void;
  onEditDisplayNameChange: (value: string) => void;
  onEditLoginNameChange: (value: string) => void;
  onEditPinChange: (value: string) => void;
  onToggleEditPin: () => void;
  onCancelEdit: () => void;
  onSaveEditUser: (user: NormalizedUser) => void | Promise<void>;
  onCancelUserDeactivation: () => void;
  onDeactivateUser: (userId: string) => void | Promise<void>;
};

export type HostUserManagementSectionProps = {
  model: HostUserManagementModel;
};

const stateMotion = {
  initial: { opacity: 0, y: -4 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -4 },
  transition: { duration: 0.16, ease: 'easeOut' as const },
};

export function HostUserManagementSection({
  model,
}: HostUserManagementSectionProps) {
  const passkeyEnabled = usePasskeyAvailability(false);
  const {
    userListRef,
    userLimitLabel,
    isUserRequestPending,
    userRequestTargetId,
    managedUsersError,
    managedUsersLoaded,
    onRetryManagedUsers,
    companyUsers,
    deactivationTargetUserId,
    editingUserId,
    revealedPins,
    managedUserErrors,
    editDisplayName,
    editLoginName,
    editPin,
    showEditPin,
    editError,
    isEditPinReadyForVerification,
    onRevealUserPin,
    onHideRevealedUserPin,
    onStartEditUser,
    onToggleUserDeactivation,
    onEditDisplayNameChange,
    onEditLoginNameChange,
    onEditPinChange,
    onToggleEditPin,
    onCancelEdit,
    onSaveEditUser,
    onCancelUserDeactivation,
    onDeactivateUser,
  } = model;

  return (
    <motion.section
      className="space-y-3"
      data-tna-stabilize-bottom-collapse="true"
      initial={blockInitial('left')}
      animate={blockAnimate}
      transition={{ ...blockTransition, delay: 0.18 }}
    >
      <div
        data-tna-host-users-heading
        className={`${sectionHeadingRowClass} pt-2 pb-1`}
      >
        <h2 className={sectionTitleTone}>user管理</h2>
        <p
          data-tna-host-users-count
          className="shrink-0 text-[0.75rem] leading-[1.5] font-semibold text-white/55 tabular-nums"
        >
          登録user {managedUsersLoaded ? userLimitLabel : '確認中'}
        </p>
      </div>

      <AnimatePresence initial={false} mode="popLayout">
        {managedUsersError ? (
          <motion.p
            key="managed-users-error"
            role="alert"
            className={plainStatusErrorClass}
            {...stateMotion}
          >
            {managedUsersError}
          </motion.p>
        ) : null}
        {!managedUsersLoaded && !managedUsersError ? (
          <motion.p
            key="managed-users-loading"
            className={plainStatusTextClass}
            {...stateMotion}
          >
            user一覧をDBから読み込み中です
          </motion.p>
        ) : null}
      </AnimatePresence>

      {managedUsersError && onRetryManagedUsers ? (
        <GhostButton
          type="button"
          shape="pill"
          surface="flat"
          disabled={isUserRequestPending}
          onClick={() => void onRetryManagedUsers()}
        >
          再読み込み
        </GhostButton>
      ) : null}

      <div ref={userListRef} className={`${flatCardStackClass} pb-5`}>
        {managedUsersLoaded &&
        companyUsers.length === 0 &&
        !managedUsersError ? (
          <p className={plainStatusTextClass}>登録されたuserはいません。</p>
        ) : null}
        <AnimatePresence initial={false} mode="popLayout">
          {companyUsers.map((user) => (
            <motion.div
              key={user.id}
              initial={{ opacity: 0, y: 6, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.99 }}
              transition={quickMotionTransition}
            >
              <HostManagedUserCard
                user={user}
                passkeyEnabled={passkeyEnabled}
                isDeactivationTarget={deactivationTargetUserId === user.id}
                isEditing={editingUserId === user.id}
                revealedPin={revealedPins[user.id] || ''}
                isUserRequestPending={isUserRequestPending}
                userRequestTargetId={userRequestTargetId}
                editDisplayName={editDisplayName}
                editLoginName={editLoginName}
                editPin={editPin}
                showEditPin={showEditPin}
                actionError={managedUserErrors[user.id] || ''}
                editError={editError}
                isEditPinReadyForVerification={isEditPinReadyForVerification}
                onRevealUserPin={onRevealUserPin}
                onHideRevealedUserPin={onHideRevealedUserPin}
                onStartEditUser={onStartEditUser}
                onToggleUserDeactivation={onToggleUserDeactivation}
                onEditDisplayNameChange={onEditDisplayNameChange}
                onEditLoginNameChange={onEditLoginNameChange}
                onEditPinChange={onEditPinChange}
                onToggleEditPin={onToggleEditPin}
                onCancelEdit={onCancelEdit}
                onSaveEditUser={onSaveEditUser}
                onCancelUserDeactivation={onCancelUserDeactivation}
                onDeactivateUser={onDeactivateUser}
              />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </motion.section>
  );
}

export function HostUserCreateSheetContent({
  model,
}: {
  model: HostUserManagementModel;
}) {
  if (!model.managedUsersLoaded) {
    if (model.managedUsersError) {
      return (
        <div className="space-y-2">
          <p role="alert" className={plainStatusErrorClass}>
            {model.managedUsersError}
          </p>
          {model.onRetryManagedUsers ? (
            <GhostButton
              type="button"
              shape="pill"
              surface="flat"
              onClick={() => void model.onRetryManagedUsers?.()}
            >
              再読み込み
            </GhostButton>
          ) : null}
        </div>
      );
    }
    return <p className={plainStatusTextClass}>user情報を読み込み中です</p>;
  }
  return (
    <HostUserCreateCard
      displayName={model.displayName}
      loginName={model.loginName}
      pin={model.pin}
      showCreatePin={model.showCreatePin}
      isUserRequestPending={model.isUserRequestPending}
      isUserLimitReached={model.isUserLimitReached}
      error={model.error}
      userRequestTargetId={model.userRequestTargetId}
      userRequestLabel={model.userRequestLabel}
      validateCreateForVerification={model.validateCreateForVerification}
      onDisplayNameChange={model.onDisplayNameChange}
      onLoginNameChange={model.onLoginNameChange}
      onPinChange={model.onPinChange}
      onToggleCreatePin={model.onToggleCreatePin}
      onCreateUser={model.onCreateUser}
    />
  );
}
