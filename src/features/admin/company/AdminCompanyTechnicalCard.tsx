import { AdminCard } from '../../../admin/AdminLayout';
import type { AdminCompanyDetail } from '../../../admin/companyTypes';
import {
  adminMetaGridClass,
  flatInsetPanelClass,
  plainStatusTextClass,
} from '../../../components/layoutClassNames';
import { labelTone, metaTone } from '../../../constants';
import { formatBusinessDateTime } from '../../../utils/japanTime';

const formatDateTime = (value: number | null) =>
  value === null ? '-' : formatBusinessDateTime(value);

export function AdminCompanyTechnicalCard({
  company,
}: {
  company: AdminCompanyDetail;
}) {
  return (
    <AdminCard className="grid gap-3">
      <div>
        <p className={labelTone}>TECHNICAL</p>
        <h3 className="mt-2 text-[1rem] leading-[1.45] font-bold tracking-[0.01em]">
          会社状態と内部API
        </h3>
      </div>
      <div className={adminMetaGridClass}>
        <span>停止理由 {company.suspendedReason || '-'}</span>
        <span>停止日時 {formatDateTime(company.suspendedAt)}</span>
        <span>作成経路 {company.provisionedBy}</span>
        <span>作成日時 {formatDateTime(company.createdAt)}</span>
      </div>
      <div className="grid max-h-64 gap-2 overflow-y-auto pr-1">
        {company.internalApiLogs.length === 0 ? (
          <p className={plainStatusTextClass}>内部APIログはありません。</p>
        ) : (
          company.internalApiLogs.map((log) => (
            <div key={log.requestId} className={flatInsetPanelClass}>
              <p className="truncate text-[0.75rem] leading-[1.5] font-bold tracking-[0.04em] text-white/75">
                {log.action} / {log.status}
              </p>
              <p className={`mt-1 truncate ${metaTone}`}>
                {log.requestId} / {formatDateTime(log.updatedAt)}
              </p>
              {log.errorCode ? (
                <p className={`mt-1 ${metaTone} tna-text-danger`}>
                  {log.errorCode}: {log.errorMessage}
                </p>
              ) : null}
            </div>
          ))
        )}
      </div>
    </AdminCard>
  );
}
