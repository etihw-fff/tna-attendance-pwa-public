import {
  AdminButton,
  AdminCard,
  AdminCardHeader,
  AdminSensitiveActionPanel,
} from '../../../admin/AdminLayout';
import { RecoveryCodeList } from '../../../admin/RecoveryCodeList';
import { CopyFeedback } from '../../../components/CopyFeedback';
import { metaTone } from '../../../constants';
import { flatInsetPanelClass } from '../../../components/layoutClassNames';
import type { AdminRecoveryVerifyAction } from '../types';

export function AdminRecoveryCodesCard({
  busy,
  verifyAction,
  codes,
  copyMessage,
  copyFailed,
  onOpenVerification,
  onCloseVerification,
  onRegenerate,
  onResetMfa,
  onCopyCodes,
}: {
  busy: boolean;
  verifyAction: AdminRecoveryVerifyAction;
  codes: string[];
  copyMessage: string;
  copyFailed: boolean;
  onOpenVerification: (action: Exclude<AdminRecoveryVerifyAction, ''>) => void;
  onCloseVerification: () => void;
  onRegenerate: (
    values: import('../../../admin/adminSensitiveVerification').AdminSensitiveVerificationValues,
  ) => void | Promise<void>;
  onResetMfa: (
    values: import('../../../admin/adminSensitiveVerification').AdminSensitiveVerificationValues,
  ) => void | Promise<void>;
  onCopyCodes: () => void | Promise<void>;
}) {
  return (
    <AdminCard className="space-y-4">
      <AdminCardHeader
        title="非常用Recovery Code"
        description="Authenticatorが使えないときだけ、Adminログインに使う一回限りの非常用コードです。"
        icon="key"
      />
      <p className={`${metaTone} tna-text-warning px-1`}>
        再発行すると以前のRecovery
        Codeはすべて無効になります。MFAをリセットすると、現在のAdminログインもすべて終了します。
      </p>

      <div className="grid gap-2">
        <AdminButton
          variant="secondary"
          className="w-full whitespace-nowrap"
          disabled={busy || verifyAction === 'recovery'}
          onClick={() => onOpenVerification('recovery')}
        >
          Recovery Codeを再発行
        </AdminButton>
        <AdminSensitiveActionPanel
          open={verifyAction === 'recovery'}
          title="Recovery Codeを再発行"
          description="この再発行1回のために本人確認します。確認情報は別の重要操作には使い回しません。"
          onConfirm={onRegenerate}
          onCancel={onCloseVerification}
          confirmLabel="本人確認して再発行"
          loading={busy}
          loadingLabel="再発行中"
        />

        <AdminButton
          variant="danger"
          className="w-full whitespace-nowrap"
          disabled={busy || verifyAction === 'reset'}
          onClick={() => onOpenVerification('reset')}
        >
          MFAをリセット
        </AdminButton>
        <AdminSensitiveActionPanel
          open={verifyAction === 'reset'}
          title="MFAをリセット"
          description="Authenticator登録とRecovery Codeを削除し、全Adminログインを終了します。次回ログイン時にMFAを登録し直します。"
          onConfirm={onResetMfa}
          onCancel={onCloseVerification}
          confirmLabel="本人確認してMFAをリセット"
          loading={busy}
          loadingLabel="リセット中"
          danger
        />
      </div>

      {codes.length ? (
        <div className={flatInsetPanelClass}>
          <p className="text-[0.8125rem] font-bold tracking-[0.04em] text-white/85">
            新しいRecovery Code
          </p>
          <p className={`mt-1 ${metaTone}`}>
            {codes.length}
            個すべてを安全な場所へ保存してください。各Codeは1回だけ使用できます。
          </p>
          <RecoveryCodeList codes={codes} />
          <AdminButton
            variant="secondary"
            className="mt-3 w-full whitespace-nowrap"
            onClick={onCopyCodes}
          >
            {codes.length}個をまとめてコピー
          </AdminButton>
          <CopyFeedback text={copyMessage} failed={copyFailed} />
        </div>
      ) : null}
    </AdminCard>
  );
}
