import { useState } from 'react';
import {
  AdminButton,
  AdminCard,
  AdminSensitiveActionPanel,
  StatusMessage,
} from '../../../admin/AdminLayout';
import { adminRequest } from '../../../admin/client';
import type { AdminCompanyDetail } from '../../../admin/companyContracts';
import type { AdminSensitiveVerificationValues } from '../../../admin/adminSensitiveVerification';
import { usePasskeyAvailability } from '../../auth/usePasskeyAvailability';

type Target = { hostId: string; name: string };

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
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  if (!available || company.status !== 'active') return null;

  const select = (next: Target) => {
    setError('');
    setMessage('');
    setTarget(next);
  };
  const confirm = async (values: AdminSensitiveVerificationValues) => {
    if (!target || pending) return;
    setPending(true);
    setError('');
    try {
      await adminRequest('/api/admin/passkeys', {
        method: 'POST',
        body: {
          companyId: company.id,
          companyGenerationId: company.generationId,
          hostId: target.hostId,
          action: 'revoke',
          ...values,
        },
      });
      setMessage('パスキーとログインセッションを取り消しました。');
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
              variant="danger"
              disabled={disabled || !!target || pending}
              onClick={() =>
                select({
                  hostId: host.id,
                  name: host.displayName,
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
          title={target.name + ' のパスキーを取り消す'}
          description="パスキーと既存セッションが無効になります。"
          onConfirm={confirm}
          onCancel={() => setTarget(null)}
          loading={pending}
          danger
        />
      ) : null}
      <StatusMessage error={error} message={message} />
    </AdminCard>
  );
}
