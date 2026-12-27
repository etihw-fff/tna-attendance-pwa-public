import { useCallback, useState } from 'react';
import { GhostButton } from '../../../components/ui';
import { HostSensitiveVerificationPanel } from '../HostSensitiveVerificationPanel';
import { manageUserPasskeys } from '../../../client/api/passkey';
import type { PasskeyManagementResponse } from '../../../client/api/passkey';
import { PasskeyGrantResult } from '../../auth/PasskeyGrantResult';

export function HostUserPasskeyManagement({
  userId,
  displayName,
  disabled,
}: {
  userId: string;
  displayName: string;
  disabled: boolean;
}) {
  const [action, setAction] = useState<'issue' | 'revoke' | null>(null);
  const [grant, setGrant] = useState<PasskeyManagementResponse['grant']>(null);
  const [message, setMessage] = useState('');
  const clearGrant = useCallback(() => setGrant(null), []);
  const verify = async () => {
    if (!action) return;
    const result = await manageUserPasskeys(userId, action);
    setGrant(result.grant);
    setMessage(
      action === 'revoke'
        ? 'パスキーとログインセッションを取り消しました。'
        : '',
    );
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
          disabled={disabled || action !== null}
          onClick={() => {
            clearGrant();
            setMessage('');
            setAction('issue');
          }}
        >
          登録許可を発行
        </GhostButton>
        <GhostButton
          type="button"
          surface="flat"
          disabled={disabled || action !== null}
          onClick={() => {
            clearGrant();
            setMessage('');
            setAction('revoke');
          }}
        >
          すべてのパスキーを取り消す
        </GhostButton>
        <HostSensitiveVerificationPanel
          open={action !== null}
          title={
            displayName +
            (action === 'revoke'
              ? ' のパスキーを取り消す'
              : ' のパスキー登録を許可')
          }
          description={
            action === 'revoke'
              ? '登録済みパスキー・未使用の登録許可・既存セッションが無効になります。'
              : '現在のhost PINで本人確認します。'
          }
          confirmLabel={
            action === 'revoke' ? '本人確認して取り消す' : '本人確認して発行'
          }
          danger={action === 'revoke'}
          onVerified={verify}
          onCancel={() => setAction(null)}
        />
        {grant ? (
          <PasskeyGrantResult grant={grant} onDismiss={clearGrant} />
        ) : null}
        {message ? (
          <p role="status" className="text-xs">
            {message}
          </p>
        ) : null}
      </div>
    </details>
  );
}
