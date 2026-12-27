import {
  AdminButton,
  AdminCard,
  AdminField,
  AdminInput,
} from '../../../admin/AdminLayout';
import { labelTone, metaTone } from '../../../constants';
import type { AdminCompanyStatusCardProps } from '../types';

export function AdminCompanyStatusCard({
  isSuspended,
  statusReason,
  isMutating,
  isStatusChanging,
  onStatusReasonChange,
  onOpenVerification,
}: AdminCompanyStatusCardProps) {
  return (
    <AdminCard className="grid gap-4">
      <div>
        <p className={labelTone}>{isSuspended ? 'REACTIVATE' : 'SUSPEND'}</p>
        <h3 className="mt-2 text-[1rem] leading-[1.45] font-bold tracking-[0.01em]">
          {isSuspended ? '会社を再開' : '会社を停止'}
        </h3>
        <p className={`mt-2 ${metaTone}`}>
          {isSuspended
            ? '再開後は再ログインして通常利用できます。'
            : '停止中はログインと勤怠記録の保存を拒否します。データは削除しません。'}
        </p>
      </div>
      <AdminField label={isSuspended ? '再開理由' : '停止理由'}>
        <AdminInput
          value={statusReason}
          onChange={(event) => onStatusReasonChange(event.target.value)}
          placeholder={isSuspended ? 'manual_reactivate' : 'manual_suspend'}
          disabled={isMutating}
        />
      </AdminField>
      <AdminButton
        type="button"
        variant={isSuspended ? 'primary' : 'danger'}
        loading={isStatusChanging}
        loadingLabel={isSuspended ? '再開中' : '停止中'}
        disabled={isMutating}
        onClick={onOpenVerification}
      >
        {isSuspended ? '会社を再開' : '会社を停止'}
      </AdminButton>
    </AdminCard>
  );
}
