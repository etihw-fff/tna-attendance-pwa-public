'use client';

import { useParams } from 'next/navigation';
import { useEffect } from 'react';
import {
  AdminBackButton,
  AdminButton,
  AdminLayout,
  AdminPageHeader,
  AdminSection,
  AdminSensitiveActionPanel,
  StatusMessage,
} from '../../../admin/AdminLayout';
import { AdminHostPasskeyManagement } from './AdminHostPasskeyManagement';
import { AdminCompanyEditForm } from './AdminCompanyEditForm';
import { formatCompanyUserLimit } from '../../../admin/companyFormatters';
import {
  adminMetaGridClass,
  plainStatusTextClass,
} from '../../../components/layoutClassNames';
import { metaTone } from '../../../constants';
import { formatBusinessDateTime } from '../../../utils/japanTime';
import { AdminCompanyDeleteCard } from './AdminCompanyDeleteCard';
import { AdminCompanyTechnicalCard } from './AdminCompanyTechnicalCard';
import { useAdminCompanyDetailController } from './useAdminCompanyDetailController';

export type AdminCompanyDetailScreenProps = {
  companyIdOverride?: string;
  inSheet?: boolean;
  onDeleted?: () => void;
  onBusyChange?: (busy: boolean) => void;
};

export function AdminCompanyDetailScreen({
  companyIdOverride,
  inSheet = false,
  onDeleted,
  onBusyChange,
}: AdminCompanyDetailScreenProps = {}) {
  const params = useParams<{ companyId: string }>();
  const companyId = companyIdOverride ?? params?.companyId ?? '';
  const {
    company,
    form,
    isLoading,
    companyLoadError,
    refreshCompany,
    error,
    message,
    statusReason,
    isSubmitting,
    isStatusChanging,
    isDeleting,
    verificationAction,
    confirmCompanyId,
    interactionLocked,
    canDelete,
    isSuspended,
    setField,
    setHostField,
    addHost,
    removeHost,
    setStatusReason,
    setConfirmCompanyId,
    handleSubmit,
    openStatusVerification,
    openDeleteVerification,
    closeVerification,
    confirmSave,
    confirmStatus,
    confirmDelete,
  } = useAdminCompanyDetailController(companyId, onDeleted);

  useEffect(() => {
    onBusyChange?.(isSubmitting || isStatusChanging || isDeleting);
  }, [isSubmitting, isStatusChanging, isDeleting, onBusyChange]);

  if (isLoading && inSheet) {
    return <p className={plainStatusTextClass}>会社情報を読み込み中です。</p>;
  }

  if (isLoading) {
    return (
      <AdminLayout title="TNA - admin company">
        <AdminSection>
          <AdminBackButton />
          <p className={plainStatusTextClass}>会社情報を読み込み中です。</p>
        </AdminSection>
      </AdminLayout>
    );
  }

  if (!company && inSheet) {
    return (
      <div className="space-y-2">
        <StatusMessage
          error={error || companyLoadError || '会社情報を取得できませんでした'}
        />
        <AdminButton variant="secondary" onClick={() => void refreshCompany()}>
          再読み込み
        </AdminButton>
      </div>
    );
  }

  if (!company) {
    return (
      <AdminLayout title="TNA - admin company">
        <AdminSection>
          <AdminBackButton />
          <StatusMessage
            error={
              error || companyLoadError || '会社情報を取得できませんでした'
            }
          />
          <AdminButton
            variant="secondary"
            onClick={() => void refreshCompany()}
          >
            再読み込み
          </AdminButton>
        </AdminSection>
      </AdminLayout>
    );
  }

  const content = (
    <>
      {!inSheet ? (
        <AdminSection>
          <AdminBackButton />
          <AdminPageHeader
            eyebrow={company.id}
            title={company.name}
            description={`更新 ${formatBusinessDateTime(company.updatedAt)}`}
            icon="edit"
            topAligned
            titleClassName="truncate"
          >
            <div className={adminMetaGridClass}>
              <span>
                登録user {company.activeUserCount} /{' '}
                {formatCompanyUserLimit(company.userLimit)}
              </span>
              <span>host {company.hosts.length}</span>
              <span>{company.planCode}</span>
              <span>
                締め日設定 {company.closingDayEnabled ? 'あり' : 'なし'}
              </span>
              <span>
                勤怠記録の単位 {company.timeRoundingEnabled ? 'あり' : 'なし'}
              </span>
              <span>
                残業設定 {company.overtimeFeatureEnabled ? 'あり' : 'なし'}
              </span>
              <span>{company.status}</span>
              <span>{company.provisionedBy}</span>
            </div>
          </AdminPageHeader>
        </AdminSection>
      ) : (
        <div className="px-1">
          <p className={metaTone}>{company.id}</p>
          <p className={`mt-1 ${metaTone}`}>
            {company.status} / user {company.activeUserCount} /{' '}
            {formatCompanyUserLimit(company.userLimit)}
          </p>
        </div>
      )}

      {companyLoadError ? (
        <div className="space-y-2">
          <StatusMessage error={companyLoadError} />
          <AdminButton
            variant="secondary"
            onClick={() => void refreshCompany()}
          >
            再読み込み
          </AdminButton>
        </div>
      ) : null}

      <AdminCompanyEditForm
        company={company}
        form={form}
        handleSubmit={handleSubmit}
        setField={setField}
        setHostField={setHostField}
        addHost={addHost}
        removeHost={removeHost}
        interactionLocked={interactionLocked}
        isSuspended={isSuspended}
        statusReason={statusReason}
        isStatusChanging={isStatusChanging}
        setStatusReason={setStatusReason}
        openStatusVerification={openStatusVerification}
        error={error}
        message={message}
        verificationAction={verificationAction}
        isSubmitting={isSubmitting}
      />

      {verificationAction === 'save' ? (
        <AdminSection>
          <AdminSensitiveActionPanel
            open={verificationAction === 'save'}
            title="Hostの重要変更を保存"
            description="Hostの追加・PIN変更・利用停止を含むため、この保存1回だけ本人確認します。"
            onConfirm={confirmSave}
            onCancel={closeVerification}
            confirmLabel="本人確認して保存"
            loading={isSubmitting}
            loadingLabel="保存中"
          />
        </AdminSection>
      ) : null}

      {verificationAction === 'status' ? (
        <AdminSection>
          <AdminSensitiveActionPanel
            open={verificationAction === 'status'}
            title={isSuspended ? '会社を再開' : '会社を停止'}
            description="会社全体の利用可否を変更するため、この操作1回だけ本人確認します。"
            onConfirm={confirmStatus}
            onCancel={closeVerification}
            confirmLabel={
              isSuspended ? '本人確認して会社を再開' : '本人確認して会社を停止'
            }
            loading={isStatusChanging}
            loadingLabel={isSuspended ? '再開中' : '停止中'}
          />
        </AdminSection>
      ) : null}

      <AdminHostPasskeyManagement
        key={company.generationId}
        company={company}
        disabled={interactionLocked}
      />

      <AdminSection>
        <AdminCompanyTechnicalCard company={company} />
      </AdminSection>

      <AdminSection>
        <AdminCompanyDeleteCard
          company={company}
          confirmCompanyId={confirmCompanyId}
          isMutating={interactionLocked}
          canDelete={canDelete}
          isDeleting={isDeleting}
          verificationOpen={verificationAction === 'delete'}
          onConfirmCompanyIdChange={setConfirmCompanyId}
          onOpenVerification={openDeleteVerification}
          onCloseVerification={closeVerification}
          onConfirmDelete={confirmDelete}
        />
      </AdminSection>
    </>
  );

  return inSheet ? (
    <div className="space-y-4 pb-6" data-tna-admin-company-edit-form>
      {content}
    </div>
  ) : (
    <AdminLayout title={`TNA - admin - ${company.name}`}>{content}</AdminLayout>
  );
}
