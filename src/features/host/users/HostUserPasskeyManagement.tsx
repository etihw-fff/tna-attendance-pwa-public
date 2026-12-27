import { useState } from 'react';
import { GhostButton } from '../../../components/ui';
import { HostSensitiveVerificationPanel } from '../HostSensitiveVerificationPanel';
import { revokeUserPasskeys } from '../../../client/api/passkey';

export function HostUserPasskeyManagement({
  userId,
  displayName,
  disabled,
}: {
  userId: string;
  displayName: string;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const verify = async () => {
    await revokeUserPasskeys(userId);
    setMessage('パスキーとログインセッションを取り消しました。');
  };
  return (
    <details className="mt-3">
      <summary className="cursor-pointer text-xs font-semibold">
        パスキー管理
      </summary>
      <div className="mt-3 grid gap-2">
        <GhostButton
          type="button"
          surface="flat"
          disabled={disabled || open}
          onClick={() => {
            setMessage('');
            setOpen(true);
          }}
        >
          すべてのパスキーを取り消す
        </GhostButton>
        <HostSensitiveVerificationPanel
          open={open}
          title={displayName + ' のパスキーを取り消す'}
          description="登録済みパスキーと既存セッションが無効になります。"
          confirmLabel="本人確認して取り消す"
          danger
          onVerified={verify}
          onCancel={() => setOpen(false)}
        />
        {message ? (
          <p role="status" className="text-xs">
            {message}
          </p>
        ) : null}
      </div>
    </details>
  );
}
