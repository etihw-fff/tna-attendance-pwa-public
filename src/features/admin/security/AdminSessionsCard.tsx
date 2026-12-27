import {
  AdminButton,
  AdminCard,
  AdminCardHeader,
} from '../../../admin/AdminLayout';
import {
  adminStatusBadgeClass,
  flatInsetPanelClass,
  plainStatusTextClass,
} from '../../../components/layoutClassNames';
import { formatBusinessDateTime } from '../../../utils/japanTime';
import type { AdminSessionAction, AdminSessionItem } from '../types';

const when = (value: number) => formatBusinessDateTime(value);

export function AdminSessionsCard({
  sessions,
  busy,
  onAction,
}: {
  sessions: AdminSessionItem[];
  busy: boolean;
  onAction: (action: AdminSessionAction) => void | Promise<void>;
}) {
  return (
    <AdminCard className="space-y-4">
      <AdminCardHeader
        title="Adminのログイン状態"
        description="現在有効なAdminログインを確認し、不要なものだけ終了できます。"
        icon="users"
      />
      <div className="max-h-56 space-y-2 overflow-y-auto">
        {sessions.length ? (
          sessions.map((session) => (
            <div key={session.id} className={flatInsetPanelClass}>
              <div className="flex items-center justify-between gap-3">
                <p className="text-[0.8125rem] font-bold tracking-[0.04em] text-white/85">
                  {session.current
                    ? 'この画面で使用中のログイン'
                    : '別のログイン'}
                </p>
                {session.current ? (
                  <span className={adminStatusBadgeClass('active')}>現在</span>
                ) : null}
              </div>
              <div className="mt-1 grid gap-1 text-[0.75rem] leading-[1.55] tracking-[0.02em] text-white/50">
                <p>ログイン開始: {when(session.createdAt)}</p>
                <p>最終利用: {when(session.lastSeenAt)}</p>
                <p>有効期限: {when(session.expiresAt)}</p>
              </div>
              {!session.current ? (
                <AdminButton
                  variant="secondary"
                  className="tna-text-danger mt-2 w-full whitespace-nowrap"
                  disabled={busy}
                  onClick={() =>
                    onAction({ type: 'revoke', sessionId: session.id })
                  }
                >
                  このログインを終了
                </AdminButton>
              ) : null}
            </div>
          ))
        ) : (
          <p className={plainStatusTextClass}>
            有効なAdminログインはありません。
          </p>
        )}
      </div>
      <AdminButton
        variant="secondary"
        className="tna-text-danger w-full whitespace-nowrap"
        disabled={busy || sessions.length <= 1}
        onClick={() => onAction({ type: 'logoutOthers' })}
      >
        他のログインを終了
      </AdminButton>
    </AdminCard>
  );
}
