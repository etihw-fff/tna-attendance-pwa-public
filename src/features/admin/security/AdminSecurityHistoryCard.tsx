import { AdminCard, AdminCardHeader } from '../../../admin/AdminLayout';
import { metaTone } from '../../../constants';
import {
  flatInsetPanelClass,
  plainStatusTextClass,
} from '../../../components/layoutClassNames';
import { formatBusinessDateTime } from '../../../utils/japanTime';
import type { AdminSecurityEventItem } from '../types';

const EVENT_LABELS: Record<string, string> = {
  'admin.login': 'Adminログイン',
  'admin.logout': 'Adminログアウト',
  'admin.mfa.setup': 'MFA登録',
  'admin.mfa.recovery_codes.reissue': 'Recovery Code再発行',
  'admin.mfa.reset': 'MFAリセット',
  'admin.password.update': 'Adminパスワード変更',
  'admin.operation_verification': '重要操作の本人確認',
  'admin.session.revoke': 'Adminログイン状態の終了',
  'admin.session.idle_expired': 'Adminログイン状態の自動終了',
  'admin.sessions.revoke_others': '他のAdminログインを終了',
  'admin.operations.run_maintenance': 'メンテナンス手動実行',
  'company.create': '会社作成',
  'company.delete': '会社完全削除',
  'company.suspend': '会社停止',
  'company.reactivate': '会社再開',
  'host.deactivate': 'Host利用停止',
  'host.pin.update': 'Host PIN変更',
  'auth.login': 'User / Hostログイン',
  'auth.logout': 'User / Hostログアウト',
  'auth.session.idle_expired': 'User / Hostログイン状態の自動終了',
  'auth.reauth': 'Host再認証',
  'user.create': 'User作成',
  'user.deactivate': 'User利用停止',
  'user.pin.update': 'User PIN変更',
  'user.pin.reveal': 'User PIN表示',
  'company.id.update': '会社ID変更',
};

const OUTCOME_LABELS: Record<AdminSecurityEventItem['outcome'], string> = {
  success: '成功',
  failure: '失敗',
  blocked: 'ブロック',
  info: '記録',
};

const SOURCE_LABELS: Record<AdminSecurityEventItem['source'], string> = {
  admin: 'Admin',
  management: '会社管理',
};

const when = (value: number) => formatBusinessDateTime(value);

export function AdminSecurityHistoryCard({
  events,
}: {
  events: AdminSecurityEventItem[];
}) {
  return (
    <AdminCard className="space-y-4">
      <AdminCardHeader
        title="セキュリティ履歴"
        description="ログインやMFAなど、セキュリティに関係する操作の最新履歴です。"
        icon="clock"
      />
      <div className="max-h-72 space-y-2 overflow-y-auto">
        {events.length ? (
          events.map((event) => (
            <div
              key={`${event.source}-${event.id}`}
              className={flatInsetPanelClass}
            >
              <div className="flex min-w-0 items-baseline justify-between gap-3">
                <p className="min-w-0 truncate text-[0.75rem] font-semibold tracking-[0.025em] text-white/78">
                  {EVENT_LABELS[event.action] || event.action}
                </p>
                <span
                  className={`shrink-0 text-[0.625rem] font-semibold ${event.outcome === 'failure' || event.outcome === 'blocked' ? 'tna-text-danger' : 'text-white/60'}`}
                >
                  {OUTCOME_LABELS[event.outcome]}
                </span>
              </div>
              <p className="mt-1 truncate text-[0.6875rem] leading-[1.5] tracking-[0.02em] text-white/60">
                {when(event.created_at)} / {SOURCE_LABELS[event.source]}
              </p>
            </div>
          ))
        ) : (
          <p className={plainStatusTextClass}>セキュリティ履歴はありません。</p>
        )}
      </div>
      <p className={`${metaTone} px-1`}>
        画面には最新分だけを表示し、保存期間を過ぎたSecurity
        Logは定期メンテナンスで整理されます。
      </p>
    </AdminCard>
  );
}
