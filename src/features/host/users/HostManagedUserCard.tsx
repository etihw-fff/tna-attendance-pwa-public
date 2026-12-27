import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ActionConfirmPanel } from '../../../components/ActionConfirmPanel';
import { CollapsiblePanel } from '../../../components/CollapsiblePanel';
import { Icon } from '../../../components/Icon';
import { InlineSpinner } from '../../../components/ui';
import type { NormalizedUser } from '../../../client/api/types';
import {
  compactActionRowClass,
  flatCardActionButtonClass,
  flatCardShapeClass,
  flatCardBodyClass,
  flatCardBackgroundClass,
  flatInsetPanelClass,
  compactPrimaryActionClass,
  compactSecondaryActionClass,
  inlineErrorWithMarginClass,
} from '../../../components/layoutClassNames';
import { scrollElementIntoView } from '../../../utils/document';
import { HostSensitiveVerificationPanel } from '../HostSensitiveVerificationPanel';
import { HostUserPasskeyManagement } from './HostUserPasskeyManagement';
import { HostUserFields } from './HostUserFields';

export type HostManagedUserCardProps = {
  user: NormalizedUser;
  passkeyEnabled?: boolean;
  isDeactivationTarget: boolean;
  isEditing: boolean;
  revealedPin: string;
  isUserRequestPending: boolean;
  userRequestTargetId: string | null;
  editDisplayName: string;
  editLoginName: string;
  editPin: string;
  showEditPin: boolean;
  actionError: string;
  editError: string;
  isEditPinReadyForVerification: () => boolean;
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

const managedUserCancelButtonClass = compactSecondaryActionClass;
const managedUserSaveButtonClass = compactPrimaryActionClass;

type VerificationMode = 'reveal' | 'edit' | 'deactivate' | null;
export function HostManagedUserCard({
  user,
  passkeyEnabled = false,
  isDeactivationTarget,
  isEditing,
  revealedPin,
  isUserRequestPending,
  userRequestTargetId,
  editDisplayName,
  editLoginName,
  editPin,
  showEditPin,
  actionError,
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
}: HostManagedUserCardProps) {
  const [verificationMode, setVerificationMode] =
    useState<VerificationMode>(null);

  const requestTargetsUser =
    isUserRequestPending && userRequestTargetId === user.id;
  const revealVerificationOpen = verificationMode === 'reveal';
  const editVerificationOpen = verificationMode === 'edit';
  const deactivationVerificationOpen = verificationMode === 'deactivate';
  const editPending = requestTargetsUser || editVerificationOpen;
  const revealActionActive = revealVerificationOpen || Boolean(revealedPin);
  const editPanelOpen = isEditing && !isDeactivationTarget;
  const deactivationPanelOpen = isDeactivationTarget;

  const closeVerification = () => setVerificationMode(null);
  const scrollExpandedCardIntoView = () => {
    const card = document.querySelector(
      `[data-tna-host-user-id="${CSS.escape(user.id)}"]`,
    );
    scrollElementIntoView(card, {
      gap: 36,
      topGap: 16,
      behavior: 'smooth',
      delay: 0,
    });
  };

  return (
    <motion.div
      className={`${flatCardShapeClass} ${flatCardBodyClass} ${flatCardBackgroundClass} [overflow-anchor:none]`}
      data-tna-host-user-id={user.id}
      data-tna-host-user-card={
        editPanelOpen || deactivationPanelOpen ? 'true' : undefined
      }
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.875rem] leading-[1.45] font-semibold tracking-[0.015em]">
            {user.displayName}
          </p>
          <p className="mt-1 truncate text-[0.75rem] leading-[1.6] text-white/55">
            user名 {user.loginName}
          </p>
        </div>
        <div className="min-w-[3.5rem] shrink-0 text-right">
          <p className="text-[0.625rem] leading-[1.5] font-medium text-white/40">
            PIN
          </p>
          <div className="min-h-5 overflow-hidden text-[0.8125rem] leading-[1.5] font-semibold tracking-[0.08em] text-white/85">
            <AnimatePresence initial={false} mode="wait">
              <motion.span
                key={revealedPin ? 'revealed' : 'hidden'}
                className="block truncate"
                initial={{ opacity: 0, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -3 }}
                transition={{ duration: 0.14, ease: 'easeOut' }}
              >
                {revealedPin || '••••'}
              </motion.span>
            </AnimatePresence>
          </div>
        </div>
      </div>
      <div data-tna-host-user-actions className="mt-3 grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => {
            if (revealVerificationOpen) {
              closeVerification();
              return;
            }
            if (revealedPin) {
              onHideRevealedUserPin(user.id);
              return;
            }
            if (editPanelOpen) onCancelEdit();
            if (deactivationPanelOpen) onCancelUserDeactivation();
            setVerificationMode('reveal');
          }}
          disabled={isUserRequestPending}
          aria-label={
            revealVerificationOpen
              ? `${user.displayName}のPIN表示を閉じる`
              : `${user.displayName}のPINを${revealedPin ? '隠す' : '表示'}`
          }
          aria-pressed={revealActionActive}
          title={
            revealVerificationOpen
              ? `${user.displayName}のPIN表示を閉じる`
              : `${user.displayName}のPINを${revealedPin ? '隠す' : '表示'}`
          }
          className={flatCardActionButtonClass}
        >
          <span className="relative block h-4 w-4 shrink-0" aria-hidden="true">
            <span
              className={`absolute inset-0 transition-[opacity,transform] duration-150 ease-out ${revealActionActive ? 'scale-75 opacity-0' : 'scale-100 opacity-100'}`}
            >
              <Icon name="eye" className="h-4 w-4" />
            </span>
            <span
              className={`absolute inset-0 transition-[opacity,transform] duration-150 ease-out ${revealActionActive ? 'scale-100 opacity-100' : 'scale-75 opacity-0'}`}
            >
              <Icon name="eyeOff" className="h-4 w-4" />
            </span>
          </span>
          <span>{revealActionActive ? '非表示' : 'PIN表示'}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            closeVerification();
            onStartEditUser(user);
          }}
          disabled={isUserRequestPending}
          className={flatCardActionButtonClass}
          aria-label={`${user.displayName}を編集`}
        >
          <Icon name="edit" className="h-4 w-4 shrink-0" />
          <span>編集</span>
        </button>
        <button
          type="button"
          onClick={() => {
            closeVerification();
            onToggleUserDeactivation(user.id);
          }}
          disabled={isUserRequestPending}
          className={`${flatCardActionButtonClass} tna-text-danger`}
          aria-label={`${user.displayName}を利用停止`}
        >
          <Icon name="trash" className="h-4 w-4 shrink-0" />
          <span>利用停止</span>
        </button>
      </div>

      <HostSensitiveVerificationPanel
        open={revealVerificationOpen}
        title={`${user.displayName} のPINを表示`}
        description="このPIN表示1回だけ、現在のhost PINで本人確認します。"
        confirmLabel="本人確認してPINを表示"
        onVerified={() => onRevealUserPin(user)}
        onCancel={closeVerification}
        onOpenComplete={scrollExpandedCardIntoView}
      />

      {passkeyEnabled &&
      user.isActive &&
      !editPanelOpen &&
      !deactivationPanelOpen &&
      !revealVerificationOpen ? (
        <HostUserPasskeyManagement
          userId={user.id}
          displayName={user.displayName}
          disabled={isUserRequestPending}
        />
      ) : null}

      {actionError ? (
        <p role="alert" className={inlineErrorWithMarginClass}>
          {actionError}
        </p>
      ) : null}

      <CollapsiblePanel
        open={editPanelOpen}
        onOpenComplete={scrollExpandedCardIntoView}
      >
        <form
          className={flatInsetPanelClass}
          data-tna-keyboard-panel="host-user-edit"
          data-tna-host-user-edit-panel={editPanelOpen ? 'true' : undefined}
          onSubmit={(event) => {
            event.preventDefault();
            if (isEditPinReadyForVerification()) {
              setVerificationMode('edit');
              return;
            }
            void onSaveEditUser(user);
          }}
        >
          <HostUserFields
            displayName={editDisplayName}
            loginName={editLoginName}
            pin={editPin}
            showPin={showEditPin}
            disabled={isUserRequestPending}
            pinPlaceholder=""
            pinLabelHint="空欄なら変更しない"
            onDisplayNameChange={onEditDisplayNameChange}
            onLoginNameChange={onEditLoginNameChange}
            onPinChange={onEditPinChange}
            onTogglePin={onToggleEditPin}
          />
          {editError ? (
            <p role="alert" className={inlineErrorWithMarginClass}>
              {editError}
            </p>
          ) : null}
          <div className={compactActionRowClass}>
            <button
              type="button"
              onClick={() => {
                closeVerification();
                onCancelEdit();
              }}
              disabled={isUserRequestPending}
              className={managedUserCancelButtonClass}
            >
              取消
            </button>
            <button
              type="submit"
              disabled={isUserRequestPending || editVerificationOpen}
              aria-busy={editPending || undefined}
              className={managedUserSaveButtonClass}
            >
              {editVerificationOpen ? (
                <>
                  <InlineSpinner />
                  <span className="sr-only">保存</span>
                </>
              ) : requestTargetsUser ? (
                '保存中'
              ) : (
                '保存'
              )}
            </button>
          </div>
          <HostSensitiveVerificationPanel
            open={editVerificationOpen}
            title={`${user.displayName} のPINを変更`}
            description="このPIN変更1回だけ、現在のhost PINで本人確認します。"
            confirmLabel="本人確認して保存"
            onVerified={() => onSaveEditUser(user)}
            onCancel={closeVerification}
          />
        </form>
      </CollapsiblePanel>

      <CollapsiblePanel
        open={deactivationPanelOpen}
        onOpenComplete={scrollExpandedCardIntoView}
      >
        <div>
          <ActionConfirmPanel
            surface="flat"
            message={`${user.displayName} を利用停止しますか？過去の勤怠記録は残ります。`}
            onCancel={() => {
              closeVerification();
              onCancelUserDeactivation();
            }}
            onConfirm={() => setVerificationMode('deactivate')}
            cancelDisabled={isUserRequestPending}
            confirmDisabled={isUserRequestPending}
            pending={deactivationVerificationOpen || requestTargetsUser}
            pendingLabel={requestTargetsUser ? '利用停止中' : null}
            confirmLabel="利用停止"
            data-tna-host-user-deactivation-panel={
              deactivationPanelOpen ? 'true' : undefined
            }
          />
          <HostSensitiveVerificationPanel
            open={deactivationVerificationOpen}
            title={`${user.displayName} を利用停止`}
            description="この利用停止1回だけ、現在のhost PINで本人確認します。"
            confirmLabel="本人確認して利用停止"
            danger
            onVerified={() => onDeactivateUser(user.id)}
            onCancel={closeVerification}
          />
        </div>
      </CollapsiblePanel>
    </motion.div>
  );
}
