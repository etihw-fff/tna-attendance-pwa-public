'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { AdminRecoveryVerifyAction, AdminSessionAction } from '../types';
import {
  AdminBackButton,
  AdminLayout,
  AdminPageHeader,
  AdminSection,
  StatusMessage,
} from '../../../admin/AdminLayout';
import {
  adminRequest,
  goAdmin,
  type AdminApiPayload,
} from '../../../admin/client';
import {
  adminRecoveryCodesResponseSchema,
  type AdminRecoveryCodesResponse,
} from '../../../admin/securityContracts';
import { AdminRecoveryCodesCard } from './AdminRecoveryCodesCard';
import type { AdminSensitiveVerificationValues } from '../../../admin/adminSensitiveVerification';
import { AdminSecurityHistoryCard } from './AdminSecurityHistoryCard';
import { AdminSessionsCard } from './AdminSessionsCard';
import {
  adminSecurityQueryKey,
  adminSecurityQueryOptions,
} from '../queries/adminSecurityQuery';
import { useCopyFeedback } from '../useCopyFeedback';
import { plainStatusTextClass } from '../../../components/layoutClassNames';

const isRecoveryCodesResponse = (
  payload: AdminApiPayload,
): payload is AdminApiPayload & AdminRecoveryCodesResponse =>
  adminRecoveryCodesResponseSchema.safeParse(payload).success;

export function AdminSecurityScreen() {
  const queryClient = useQueryClient();
  const securityQuery = useQuery(adminSecurityQueryOptions());
  const sessions = securityQuery.data?.sessions ?? [];
  const events = securityQuery.data?.events ?? [];
  const [codes, setCodes] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const { copyMessage, copyFailed, copyValue, resetCopyFeedback } =
    useCopyFeedback();
  const [busy, setBusy] = useState(false);
  const [verifyAction, setVerifyAction] =
    useState<AdminRecoveryVerifyAction>('');

  let queryError = 'セキュリティ情報を取得できませんでした';
  if (securityQuery.error instanceof Error) {
    queryError = securityQuery.error.message;
  }

  const closeVerification = () => setVerifyAction('');

  const openVerification = (
    nextAction: Exclude<AdminRecoveryVerifyAction, ''>,
  ) => {
    setError('');
    setMessage('');
    resetCopyFeedback();
    setVerifyAction(nextAction);
  };

  const action = async (fn: () => Promise<unknown>, refresh = true) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await fn();
      if (refresh) {
        await queryClient.invalidateQueries({
          queryKey: adminSecurityQueryKey,
        });
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '処理できませんでした');
    } finally {
      setBusy(false);
    }
  };

  const regenerate = (values: AdminSensitiveVerificationValues) =>
    action(async () => {
      const payload = await adminRequest<AdminRecoveryCodesResponse>(
        '/api/admin/mfa/recovery-codes',
        {
          method: 'POST',
          body: values,
        },
        isRecoveryCodesResponse,
      );
      setCodes(payload.recoveryCodes);
      resetCopyFeedback();
      setMessage('Recovery Codeを再発行しました。以前のCodeは無効です。');
      closeVerification();
    });

  const resetMfa = (values: AdminSensitiveVerificationValues) =>
    action(async () => {
      await adminRequest('/api/admin/mfa/reset', {
        method: 'POST',
        body: values,
      });
      goAdmin('/admin/login', { replace: true });
    }, false);

  const handleSessionAction = (actionInput: AdminSessionAction) => {
    if (actionInput.type === 'revoke') {
      void action(() =>
        adminRequest('/api/admin/sessions', {
          method: 'DELETE',
          body: { sessionId: actionInput.sessionId },
        }),
      );
      return;
    }
    void action(() =>
      adminRequest('/api/admin/sessions', {
        method: 'POST',
        body: { action: 'logout_others' },
      }),
    );
  };

  return (
    <AdminLayout title="TNA - admin security">
      <AdminSection>
        <AdminBackButton />
        <AdminPageHeader
          eyebrow="SECURITY"
          title="セキュリティ管理"
          description="Adminのログイン状態、MFA、非常用Recovery Codeを管理します。"
          icon="key"
          onIconClick={() => void securityQuery.refetch()}
          iconLabel="セキュリティ情報を再読み込み"
          iconLoading={securityQuery.isFetching}
        />
      </AdminSection>

      {securityQuery.isPending ? (
        <p role="status" aria-live="polite" className={plainStatusTextClass}>
          セキュリティ情報を読み込んでいます。
        </p>
      ) : securityQuery.isError ? (
        <StatusMessage error={queryError} />
      ) : (
        <StatusMessage error={error} message={message} />
      )}

      {/* Keep one-time recovery codes visible even if a later session/event refresh fails. */}
      {securityQuery.data ? (
        <>
          <AdminSection>
            <AdminSessionsCard
              sessions={sessions}
              busy={busy}
              onAction={handleSessionAction}
            />
          </AdminSection>

          <AdminSection>
            <AdminRecoveryCodesCard
              busy={busy}
              verifyAction={verifyAction}
              codes={codes}
              copyMessage={copyMessage}
              copyFailed={copyFailed}
              onOpenVerification={openVerification}
              onCloseVerification={closeVerification}
              onRegenerate={regenerate}
              onResetMfa={resetMfa}
              onCopyCodes={() =>
                void copyValue(codes.join('\n'), 'Recovery Code')
              }
            />
          </AdminSection>

          <AdminSection>
            <AdminSecurityHistoryCard events={events} />
          </AdminSection>
        </>
      ) : null}
    </AdminLayout>
  );
}
