import {
  AdminButton,
  AdminCard,
  AdminField,
  AdminInput,
  AdminSensitiveActionPanel,
} from '../../../admin/AdminLayout';
import { CopyFeedback } from '../../../components/CopyFeedback';
import { labelTone, metaTone } from '../../../constants';
import type { AdminCompanyDeleteCardProps } from '../types';
import { useCopyFeedback } from '../useCopyFeedback';

export function AdminCompanyDeleteCard({
  company,
  confirmCompanyId,
  isMutating,
  canDelete,
  isDeleting,
  verificationOpen,
  onConfirmCompanyIdChange,
  onOpenVerification,
  onCloseVerification,
  onConfirmDelete,
}: AdminCompanyDeleteCardProps) {
  const { copyMessage, copyFailed, copyValue, resetCopyFeedback } =
    useCopyFeedback();

  return (
    <AdminCard tone="danger" className="grid gap-4">
      <div>
        <p className={labelTone}>DANGER</p>
        <h3 className="tna-text-danger mt-2 text-[1rem] leading-[1.45] font-bold tracking-[0.01em]">
          会社を完全削除
        </h3>
        <p className={`mt-2 ${metaTone}`}>
          会社、host、user、session、login_names、internal_api_logs、company_databasesを管理DBから削除し、会社別Turso
          DBも削除します。元に戻せません。
        </p>
      </div>
      <AdminField label="確認のため会社IDを入力">
        <AdminInput
          value={confirmCompanyId}
          onChange={(event) => {
            resetCopyFeedback();
            onConfirmCompanyIdChange(event.target.value);
          }}
          placeholder={company.id}
          disabled={isMutating}
        />
      </AdminField>
      <AdminButton
        variant="secondary"
        onClick={() => void copyValue(company.id, '会社ID')}
        disabled={isMutating}
      >
        会社IDをコピー
      </AdminButton>
      <CopyFeedback text={copyMessage} failed={copyFailed} />
      <AdminButton
        type="button"
        variant="danger"
        className="w-full whitespace-nowrap"
        disabled={!canDelete}
        loading={isDeleting || verificationOpen}
        loadingLabel={isDeleting ? '削除中' : null}
        onClick={onOpenVerification}
      >
        会社を完全削除
      </AdminButton>
      <AdminSensitiveActionPanel
        open={verificationOpen}
        title="会社を完全削除"
        description="元に戻せない操作です。この削除1回だけAdminパスワードとAuthenticatorコードで本人確認します。"
        onConfirm={onConfirmDelete}
        onCancel={onCloseVerification}
        confirmLabel="本人確認して完全削除"
        loading={isDeleting}
        loadingLabel="削除中"
        danger
      />
    </AdminCard>
  );
}
