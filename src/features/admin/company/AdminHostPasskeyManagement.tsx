import { useCallback, useState } from 'react';
import {
  AdminButton,
  AdminCard,
  AdminSensitiveActionPanel,
  StatusMessage,
} from '../../../admin/AdminLayout';
import { adminRequest } from '../../../admin/client';
import type { AdminCompanyDetail } from '../../../admin/companyContracts';
import type { AdminSensitiveVerificationValues } from '../../../admin/adminSensitiveVerification';
import { isPasskeyManagementResponse } from '../../../client/api/passkey';
import type { PasskeyManagementResponse } from '../../../client/api/passkey';
import { usePasskeyAvailability } from '../../auth/usePasskeyAvailability';
import { PasskeyGrantResult } from '../../auth/PasskeyGrantResult';

type Target = { hostId: string; name: string; action: 'issue' | 'revoke' };

export function AdminHostPasskeyManagement({
  company,
  disabled,
}: {
  company: AdminCompanyDetail;
  disabled: boolean;
}) {
  const available = usePasskeyAvailability(false);
  const [target, setTarget] = useState<Target | null>(null);
  const [pending, setPending] = useState(false);
  const [grant, setGrant] = useState<PasskeyManagementResponse['grant']>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const clearGrant = useCallback(() => setGrant(null), []);
  if (!available || company.status !== 'active') return null;

  const select = (next: Target) => {
    clearGrant();
    setError('');
    setMessage('');
    setTarget(next);
  };
  const confirm = async (values: AdminSensitiveVerificationValues) => {
    if (!target || pending) return;
    setPending(true);
    setError('');
    try {
      const response = await adminRequest(
        '/api/admin/passkeys',
        {
          method: 'POST',
          body: {
            companyId: company.id,
            companyGenerationId: company.generationId,
            hostId: target.hostId,
            action: target.action,
            ...values,
          },
        },
        isPasskeyManagementResponse,
      );
      setGrant(response.grant);
      setMessage(
        target.action === 'revoke'
          ? 'パスキーとログインセッションを取り消しました。'
          : target.name + ' の登録許可を発行しました。',
      );
      setTarget(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '操作に失敗しました');
    } finally {
      setPending(false);
    }
  };

  return (
    <AdminCard className="grid gap-3">
      <h2 className="text-sm font-bold">Hostのパスキー管理</h2>
      {company.hosts
        .filter((host) => host.isActive)
        .map((host) => (
          <div key={host.id} className="grid gap-2">
            <p className="text-sm">
              {host.displayName} ({host.loginName})
            </p>
            <AdminButton
              variant="secondary"
              disabled={disabled || !!target || pending}
              onClick={() =>
                select({
                  hostId: host.id,
                  name: host.displayName,
                  action: 'issue',
                })
              }
            >
              登録許可を発行
            </AdminButton>
            <AdminButton
              variant="danger"
              disabled={disabled || !!target || pending}
              onClick={() =>
                select({
                  hostId: host.id,
                  name: host.displayName,
                  action: 'revoke',
                })
              }
            >
              すべてのパスキーを取り消す
            </AdminButton>
          </div>
        ))}
      {target ? (
        <AdminSensitiveActionPanel
          open
          title={
            target.name +
            (target.action === 'revoke'
              ? ' のパスキーを取り消す'
              : ' のパスキー登録を許可')
          }
          description={
            target.action === 'revoke'
              ? 'パスキー・未使用の登録許可・既存セッションが無効になります。'
              : 'AdminパスワードとAuthenticatorコードで本人確認します。'
          }
          onConfirm={confirm}
          onCancel={() => setTarget(null)}
          loading={pending}
          danger={target.action === 'revoke'}
        />
      ) : null}
      <StatusMessage error={error} message={message} />
      {grant ? (
        <PasskeyGrantResult grant={grant} onDismiss={clearGrant} />
      ) : null}
    </AdminCard>
  );
}
