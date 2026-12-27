import type { ReactNode } from 'react';
import { AdminCard, AdminCardHeader } from '../../../admin/AdminLayout';
import {
  flatInsetPanelClass,
  plainStatusTextClass,
} from '../../../components/layoutClassNames';

type AdminOperationKey = { id: string } | { request_id: string };

const getAdminOperationKey = (item: AdminOperationKey): string =>
  'id' in item ? item.id : item.request_id;

export function AdminOperationDetail({
  children,
  tone,
}: {
  children?: ReactNode;
  tone?: 'danger' | 'warning';
}) {
  return (
    <p
      className={`text-[0.75rem] leading-[1.55] tracking-[0.02em] ${
        tone === 'danger'
          ? 'tna-text-danger'
          : tone === 'warning'
            ? 'tna-text-warning'
            : 'text-white/50'
      }`}
    >
      {children}
    </p>
  );
}

export function AdminOperationMain({ children }: { children?: ReactNode }) {
  return (
    <p className="text-[0.8125rem] leading-[1.5] font-bold tracking-[0.03em] text-white/80">
      {children}
    </p>
  );
}

export function AdminOperationsJobList<T extends AdminOperationKey>({
  title,
  description,
  items,
  renderItem,
  onReload,
  reloading,
}: {
  title: string;
  description: string;
  items: T[];
  renderItem: (item: T) => ReactNode;
  onReload: () => void;
  reloading: boolean;
}) {
  return (
    <AdminCard className="space-y-4">
      <AdminCardHeader
        title={title}
        description={description}
        icon="refresh"
        onIconClick={onReload}
        iconLabel={`${title}を再読み込み`}
        iconLoading={reloading}
      />
      <div className="max-h-44 space-y-2 overflow-y-auto">
        {items.length ? (
          items.map((item) => (
            <div
              key={getAdminOperationKey(item)}
              className={flatInsetPanelClass}
            >
              {renderItem(item)}
            </div>
          ))
        ) : (
          <p className={plainStatusTextClass}>
            現在、対応が必要なものはありません。
          </p>
        )}
      </div>
    </AdminCard>
  );
}
