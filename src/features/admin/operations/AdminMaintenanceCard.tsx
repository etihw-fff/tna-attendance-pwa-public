import {
  AdminButton,
  AdminCard,
  AdminCardHeader,
  AdminSensitiveActionPanel,
} from '../../../admin/AdminLayout';
import { metaTone } from '../../../constants';
import { flatInsetPanelClass } from '../../../components/layoutClassNames';
import { formatBusinessDateTime } from '../../../utils/japanTime';
import { AdminOperationDetail } from './AdminOperationsJobList';
import type { AdminMaintenanceCardProps } from '../types';

const when = (value: number | null | undefined) =>
  value === null || value === undefined ? '-' : formatBusinessDateTime(value);

export function AdminMaintenanceCard({
  lastRun,
  lastFullSuccess,
  lastRunDetail,
  lastRunStatus,
  busy,
  reloading,
  verificationOpen,
  onReload,
  onOpenVerification,
  onCloseVerification,
  onRunMaintenance,
}: AdminMaintenanceCardProps) {
  return (
    <AdminCard className="space-y-4">
      <AdminCardHeader
        title="定期メンテナンス"
        description="古い運用ログの整理など、定期保守の状態を確認します。"
        icon="refresh"
        onIconClick={onReload}
        iconLabel="定期メンテナンス状態を再読み込み"
        iconLoading={reloading}
        iconDisabled={busy}
      />
      <div className={flatInsetPanelClass}>
        <AdminOperationDetail
          tone={
            lastRunDetail?.status === 'incomplete'
              ? 'warning'
              : lastRunDetail?.status && lastRunDetail.status !== 'success'
                ? 'danger'
                : undefined
          }
        >
          最終実行: {when(lastRun?.updated_at)} / 状態: {lastRunStatus}
        </AdminOperationDetail>
        <AdminOperationDetail>
          最終完全成功: {when(lastFullSuccess?.updated_at)}
        </AdminOperationDetail>
        {lastRunDetail?.failures.length ? (
          <AdminOperationDetail tone="danger">
            失敗:{' '}
            {lastRunDetail.failures
              .map((item) => `${item.area} ${item.count}件`)
              .join(' / ')}
          </AdminOperationDetail>
        ) : null}
        {lastRunDetail?.warnings.length ? (
          <AdminOperationDetail tone="warning">
            未処理:{' '}
            {lastRunDetail.warnings
              .map((item) => `${item.area} ${item.count}件`)
              .join(' / ')}
          </AdminOperationDetail>
        ) : null}
        <p className={`mt-1 ${metaTone}`}>
          通常は自動実行されるため、手動実行は不要です。
        </p>
      </div>
      <AdminButton
        className="w-full whitespace-nowrap"
        loading={busy && verificationOpen}
        disabled={verificationOpen || reloading}
        onClick={onOpenVerification}
      >
        メンテナンスを今実行
      </AdminButton>
      <AdminSensitiveActionPanel
        open={verificationOpen}
        title="メンテナンスを手動実行"
        description="この手動実行1回だけ本人確認します。"
        onConfirm={onRunMaintenance}
        onCancel={onCloseVerification}
        confirmLabel="本人確認して実行"
        loading={busy}
        loadingLabel="実行中"
      />
    </AdminCard>
  );
}
