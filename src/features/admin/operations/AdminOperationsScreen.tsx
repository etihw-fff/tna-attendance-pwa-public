'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  AdminBackButton,
  AdminLayout,
  AdminPageHeader,
  AdminSection,
  StatusMessage,
} from '../../../admin/AdminLayout';
import { adminRequest, type AdminApiPayload } from '../../../admin/client';
import { plainStatusTextClass } from '../../../components/layoutClassNames';
import { AdminMaintenanceCard } from './AdminMaintenanceCard';
import {
  adminMaintenanceResponseSchema,
  adminMaintenanceRunStateSchema,
  adminOperationsQueryKey,
  adminOperationsQueryOptions,
  fetchAdminOperationsSection,
} from '../queries/adminOperationsQuery';
import type {
  AdminMaintenanceDetail,
  AdminMaintenanceResponse,
  OperationsHealth,
} from '../queries/adminOperationsQuery';
import type { AdminOperationsSection } from '../../../utils/adminOperationsContract';
import type { AdminSensitiveVerificationValues } from '../../../admin/adminSensitiveVerification';
import { AdminOperationsJobList } from './AdminOperationsJobList';
import { AdminOperationRowContent } from './AdminOperationRowContent';

const isMaintenanceResponse = (
  payload: AdminApiPayload,
): payload is AdminApiPayload & AdminMaintenanceResponse =>
  adminMaintenanceResponseSchema.safeParse(payload).success;

const parseMaintenanceDetail = (
  value: unknown,
): AdminMaintenanceDetail | null => {
  const result = adminMaintenanceRunStateSchema.safeParse(value);
  return result.success ? result.data : null;
};

export function AdminOperationsScreen() {
  const queryClient = useQueryClient();
  const operationsQuery = useQuery(adminOperationsQueryOptions());
  const [busy, setBusy] = useState(false);
  const [reloadingTarget, setReloadingTarget] = useState<
    'all' | AdminOperationsSection | null
  >(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [verificationOpen, setVerificationOpen] = useState(false);

  let queryError = '運用状態を取得できませんでした';
  if (operationsQuery.error instanceof Error) {
    queryError = operationsQuery.error.message;
  }

  const reloadOperations = async (
    target: 'all' | AdminOperationsSection = 'all',
  ) => {
    if (reloadingTarget || busy) return;
    setReloadingTarget(target);
    setError('');
    setMessage('');
    try {
      if (target === 'all') {
        const result = await operationsQuery.refetch();
        if (result.error) throw result.error;
      } else {
        const payload = await fetchAdminOperationsSection(target);
        queryClient.setQueryData<OperationsHealth>(
          adminOperationsQueryKey,
          (current) => {
            if (!current) return current;
            switch (payload.section) {
              case 'maintenanceState':
                return { ...current, maintenanceState: payload.items };
              case 'companyDatabaseCleanups':
                return { ...current, companyDatabaseCleanups: payload.items };
              case 'overtimeReconciliations':
                return { ...current, overtimeReconciliations: payload.items };
              case 'unknownInternalOperations':
                return { ...current, unknownInternalOperations: payload.items };
              case 'eventDeliveryOutbox':
                return { ...current, eventDeliveryOutbox: payload.items };
              case 'activeWriteLeases':
                return { ...current, activeWriteLeases: payload.items };
            }
          },
        );
      }
      setMessage(
        target === 'all'
          ? '運用状態を再読み込みしました。'
          : '対象の運用状態を再読み込みしました。',
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : '運用状態を再読み込みできませんでした。',
      );
    } finally {
      setReloadingTarget(null);
    }
  };

  const runMaintenanceNow = async ({
    adminPassword,
    mfaCode,
  }: AdminSensitiveVerificationValues) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const payload = await adminRequest(
        '/api/admin/operations',
        {
          method: 'POST',
          body: {
            action: 'run_maintenance',
            adminPassword,
            mfaCode,
          },
        },
        isMaintenanceResponse,
      );
      setVerificationOpen(false);
      const resultStatus = payload.result.status;
      setMessage(
        resultStatus === 'success'
          ? 'メンテナンスは正常に完了しました。'
          : resultStatus === 'incomplete'
            ? 'メンテナンスは実行されましたが、時間制限または待機中の処理が残っています。下の運用状態を確認してください。'
            : 'メンテナンスは実行されましたが、一部処理に失敗があります。下の運用状態を確認してください。',
      );
      await queryClient.invalidateQueries({
        queryKey: adminOperationsQueryKey,
      });
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'メンテナンスを実行できませんでした。',
      );
    } finally {
      setBusy(false);
    }
  };

  const health = operationsQuery.data;
  const maintenanceState = health?.maintenanceState ?? [];
  const lastRun = maintenanceState.find((item) => item.key === 'last_run');
  const lastFullSuccess =
    maintenanceState.find((item) => item.key === 'last_full_success') ||
    maintenanceState.find((item) => item.key === 'last_success');
  let lastRunDetail: AdminMaintenanceDetail | null = null;
  try {
    lastRunDetail = lastRun?.value
      ? parseMaintenanceDetail(JSON.parse(lastRun.value))
      : null;
  } catch {
    lastRunDetail = null;
  }
  const lastRunStatus = !lastRun
    ? '-'
    : !lastRunDetail
      ? '状態不明'
      : lastRunDetail.status === 'success'
        ? '正常'
        : lastRunDetail.status === 'incomplete'
          ? '一部未完了'
          : '一部失敗';

  return (
    <AdminLayout title="TNA - operations">
      <AdminSection>
        <AdminBackButton />
        <AdminPageHeader
          eyebrow="OPERATIONS"
          title="運用・復旧"
          description="通常は操作せず、処理が途中で止まった場合や障害時の確認に使います。"
          icon="refresh"
          onIconClick={() => void reloadOperations('all')}
          iconLabel="運用状態を再読み込み"
          iconLoading={reloadingTarget === 'all'}
          iconDisabled={busy || operationsQuery.isPending}
        />
      </AdminSection>

      {operationsQuery.isPending ? (
        <p role="status" aria-live="polite" className={plainStatusTextClass}>
          運用状態を読み込んでいます。
        </p>
      ) : operationsQuery.isError ? (
        <StatusMessage error={queryError} />
      ) : (
        <StatusMessage error={error} message={message} />
      )}

      {health && !operationsQuery.isError ? (
        <>
          <AdminSection>
            <AdminMaintenanceCard
              lastRun={lastRun}
              lastFullSuccess={lastFullSuccess}
              lastRunDetail={lastRunDetail}
              lastRunStatus={lastRunStatus}
              busy={busy}
              reloading={reloadingTarget === 'maintenanceState'}
              verificationOpen={verificationOpen}
              onReload={() => void reloadOperations('maintenanceState')}
              onOpenVerification={() => {
                setError('');
                setMessage('');
                setVerificationOpen(true);
              }}
              onCloseVerification={() => setVerificationOpen(false)}
              onRunMaintenance={runMaintenanceNow}
            />
          </AdminSection>

          <AdminSection>
            <AdminOperationsJobList
              title="会社DBの削除・後処理"
              description="会社削除などの後処理が途中で残っていないか確認します。"
              items={health.companyDatabaseCleanups}
              onReload={() => void reloadOperations('companyDatabaseCleanups')}
              reloading={reloadingTarget === 'companyDatabaseCleanups'}
              renderItem={(item) => (
                <AdminOperationRowContent type="cleanup" item={item} />
              )}
            />
          </AdminSection>

          <AdminSection>
            <AdminOperationsJobList
              title="残業設定変更後の再計算"
              description="残業設定変更後の再計算が途中で止まっていないか確認します。"
              items={health.overtimeReconciliations}
              onReload={() => void reloadOperations('overtimeReconciliations')}
              reloading={reloadingTarget === 'overtimeReconciliations'}
              renderItem={(item) => (
                <AdminOperationRowContent type="overtime" item={item} />
              )}
            />
          </AdminSection>

          <AdminSection>
            <AdminOperationsJobList
              title="結果を確定できなかった内部処理"
              description="成功・失敗を安全に確定できなかった内部処理だけを表示します。"
              items={health.unknownInternalOperations}
              onReload={() =>
                void reloadOperations('unknownInternalOperations')
              }
              reloading={reloadingTarget === 'unknownInternalOperations'}
              renderItem={(item) => (
                <AdminOperationRowContent type="unknown" item={item} />
              )}
            />
          </AdminSection>

          <AdminSection>
            <AdminOperationsJobList
              title="Security / Audit記録の再配送待ち"
              description="本体処理後にSecurity/Audit記録だけ失敗し、定期メンテナンスで再配送する項目を表示します。"
              items={health.eventDeliveryOutbox}
              onReload={() => void reloadOperations('eventDeliveryOutbox')}
              reloading={reloadingTarget === 'eventDeliveryOutbox'}
              renderItem={(item) => (
                <AdminOperationRowContent type="outbox" item={item} />
              )}
            />
          </AdminSection>

          <AdminSection>
            <AdminOperationsJobList
              title="現在の書き込み保護"
              description="同時更新の競合を防ぐため、一時的に保護されている処理を表示します。"
              items={health.activeWriteLeases}
              onReload={() => void reloadOperations('activeWriteLeases')}
              reloading={reloadingTarget === 'activeWriteLeases'}
              renderItem={(item) => (
                <AdminOperationRowContent type="lease" item={item} />
              )}
            />
          </AdminSection>
        </>
      ) : null}
    </AdminLayout>
  );
}
