import { useState } from 'react';
import { PrimaryButton } from '../../../components/ui';
import { Icon } from '../../../components/Icon';
import {
  plainStatusErrorClass,
  softNoticeClass,
} from '../../../components/layoutClassNames';
import { HostSensitiveVerificationPanel } from '../HostSensitiveVerificationPanel';
import { HostUserFields } from './HostUserFields';

export type HostUserCreateCardProps = {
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
  onDisplayNameChange: (value: string) => void;
  onLoginNameChange: (value: string) => void;
  onPinChange: (value: string) => void;
  onToggleCreatePin: () => void;
  onCreateUser: () => void | Promise<void>;
};

export function HostUserCreateCard({
  displayName,
  loginName,
  pin,
  showCreatePin,
  isUserRequestPending,
  isUserLimitReached,
  error,
  userRequestTargetId,
  userRequestLabel,
  validateCreateForVerification,
  onDisplayNameChange,
  onLoginNameChange,
  onPinChange,
  onToggleCreatePin,
  onCreateUser,
}: HostUserCreateCardProps) {
  const [verificationOpen, setVerificationOpen] = useState(false);

  const requestCreate = async () => {
    if (isUserLimitReached || isUserRequestPending) return;
    if (!(await validateCreateForVerification())) return;
    setVerificationOpen(true);
  };
  const creating = isUserRequestPending && userRequestTargetId === 'create';

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void requestCreate();
      }}
    >
      <div className="space-y-4" data-tna-keyboard-panel="host-user-create">
        <HostUserFields
          displayName={displayName}
          loginName={loginName}
          pin={pin}
          showPin={showCreatePin}
          disabled={isUserRequestPending}
          displayNamePlaceholder="例：山田 太郎"
          loginNamePlaceholder="例：yamada01"
          pinPlaceholder="0000"
          onDisplayNameChange={onDisplayNameChange}
          onLoginNameChange={onLoginNameChange}
          onPinChange={onPinChange}
          onTogglePin={onToggleCreatePin}
        />
        {isUserLimitReached && !error ? (
          <p className={softNoticeClass}>
            登録可能なuser数の上限に達しています。userを利用停止すると空きができます。
          </p>
        ) : null}
        {error ? (
          <p role="alert" className={plainStatusErrorClass}>
            {error}
          </p>
        ) : null}
        <PrimaryButton
          surface="flat"
          type="submit"
          loading={creating || verificationOpen}
          disabled={isUserRequestPending || isUserLimitReached}
          loadingLabel={creating ? userRequestLabel || '追加中' : null}
        >
          <Icon name="plus" className="h-4 w-4" />
          userを追加
        </PrimaryButton>
        <HostSensitiveVerificationPanel
          open={verificationOpen}
          title="userを追加"
          description="このuser追加1回だけ、現在のhost PINで本人確認します。"
          confirmLabel="本人確認してuserを追加"
          onVerified={onCreateUser}
          onCancel={() => setVerificationOpen(false)}
        />
      </div>
    </form>
  );
}
