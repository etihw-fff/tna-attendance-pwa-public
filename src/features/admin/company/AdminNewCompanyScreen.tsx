'use client';

import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { FieldErrors, FieldPathValue } from 'react-hook-form';
import {
  AdminBackButton,
  AdminLayout,
  AdminPageHeader,
  AdminSection,
  AdminSensitiveActionPanel,
} from '../../../admin/AdminLayout';
import { adminRequest, goAdmin } from '../../../admin/client';
import type {
  AdminNewCompanyForm as AdminNewCompanyFormValues,
  AdminNewCompanyResponse,
} from '../../../admin/companyTypes';
import {
  adminCompaniesQueryKey,
  isAdminNewCompanyResponse,
} from '../queries/adminCompaniesQuery';
import type { AdminSensitiveVerificationValues } from '../../../admin/adminSensitiveVerification';
import { useAdminNewCompanyForm } from '../forms/useAdminCompanyForms';
import { AdminNewCompanyForm } from './AdminNewCompanyForm';
import type { AdminHostEditableField } from '../../../admin/HostSettingsFields';
import {
  appendAdminHostFormRow,
  removeAdminHostFormRow,
  updateAdminHostFormRow,
} from '../forms/adminCompanyForms';

const getCompanyFormError = (
  errors: FieldErrors<AdminNewCompanyFormValues>,
): string => {
  if (errors.companyId?.message) return errors.companyId.message;
  if (errors.name?.message) return errors.name.message;
  if (errors.hosts) {
    return 'hostを1人以上追加し、表示名・user名・4桁PINを確認してください';
  }
  return '会社の入力内容を確認してください';
};

export type AdminNewCompanyScreenProps = {
  inSheet?: boolean;
  onCreated?: (companyId: string) => void;
  onBusyChange?: (busy: boolean) => void;
};

export function AdminNewCompanyScreen({
  inSheet = false,
  onCreated,
  onBusyChange,
}: AdminNewCompanyScreenProps = {}) {
  const queryClient = useQueryClient();
  const {
    getValues,
    handleSubmit: handleCompanySubmit,
    setValue,
    watch,
  } = useAdminNewCompanyForm();
  const form = watch();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    onBusyChange?.(isSubmitting);
  }, [isSubmitting, onBusyChange]);
  const [verificationOpen, setVerificationOpen] = useState(false);
  const [pendingForm, setPendingForm] =
    useState<AdminNewCompanyFormValues | null>(null);

  const closeVerification = () => {
    setVerificationOpen(false);
    setPendingForm(null);
  };
  const setField = <
    K extends Exclude<keyof AdminNewCompanyFormValues, 'hosts'>,
  >(
    field: K,
    value: FieldPathValue<AdminNewCompanyFormValues, K>,
  ) => setValue(field, value, { shouldDirty: true });
  const setHostField = <K extends AdminHostEditableField>(
    index: number,
    field: K,
    value: AdminNewCompanyFormValues['hosts'][number][K],
  ) => {
    const hosts = getValues('hosts');
    setValue('hosts', updateAdminHostFormRow(hosts, index, field, value), {
      shouldDirty: true,
    });
  };
  const addHost = () => {
    const hosts = getValues('hosts');
    setValue('hosts', appendAdminHostFormRow(hosts), {
      shouldDirty: true,
    });
  };
  const removeHost = (index: number) =>
    setValue('hosts', removeAdminHostFormRow(getValues('hosts'), index), {
      shouldDirty: true,
    });

  const handleSubmit = handleCompanySubmit(
    (validatedForm) => {
      if (isSubmitting) return;
      setError('');
      setPendingForm(validatedForm);
      setVerificationOpen(true);
    },
    (validationErrors) => {
      setPendingForm(null);
      setVerificationOpen(false);
      setError(getCompanyFormError(validationErrors));
    },
  );

  const createCompany = async ({
    adminPassword,
    mfaCode,
  }: AdminSensitiveVerificationValues) => {
    if (isSubmitting || !pendingForm) return;
    setError('');
    setIsSubmitting(true);
    try {
      const { overtimeFeatureEnabled, ...companyForm } = pendingForm;
      const body = {
        ...companyForm,
        overtimeEnabled: overtimeFeatureEnabled,
        hosts: pendingForm.hosts.map((host) => ({
          displayName: host.displayName,
          loginName: host.loginName,
          pin: host.pin,
        })),
        adminPassword,
        mfaCode,
      };
      const payload = await adminRequest<AdminNewCompanyResponse>(
        '/api/admin/companies',
        { method: 'POST', body },
        isAdminNewCompanyResponse,
      );
      closeVerification();
      await queryClient.invalidateQueries({
        queryKey: adminCompaniesQueryKey,
        exact: true,
      });
      if (onCreated) {
        onCreated(payload.company.id);
      } else {
        goAdmin(`/admin/companies/${encodeURIComponent(payload.company.id)}`, {
          replace: true,
        });
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : '会社を作成できませんでした',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const formLocked = isSubmitting || verificationOpen;

  const content = (
    <>
      {!inSheet ? (
        <AdminSection>
          <AdminBackButton />
          <AdminPageHeader
            eyebrow="NEW COMPANY"
            title="会社新規作成"
            description="会社・hostをadminから作成します。会社別DBは自動作成されます。"
            icon="plus"
          />
        </AdminSection>
      ) : (
        <p className="px-1 text-[0.75rem] leading-relaxed text-white/55">
          会社と初期Hostを登録します。会社別DBは自動作成されます。
        </p>
      )}
      <AdminNewCompanyForm
        form={form}
        handleSubmit={handleSubmit}
        setField={setField}
        setHostField={setHostField}
        addHost={addHost}
        removeHost={removeHost}
        formLocked={formLocked}
        error={error}
        isSubmitting={isSubmitting}
        verificationOpen={verificationOpen}
      />

      <AdminSection className="pb-4">
        <AdminSensitiveActionPanel
          open={verificationOpen}
          title="会社と初期Hostを作成"
          description="初期HostのLogin・PIN認証情報を新しく作成するため、この作成1回だけ本人確認します。"
          onConfirm={createCompany}
          onCancel={closeVerification}
          confirmLabel="本人確認して会社を作成"
          loading={isSubmitting}
          loadingLabel="作成中"
        />
      </AdminSection>
    </>
  );

  return inSheet ? (
    <div className="space-y-4 pb-6" data-tna-admin-company-create-form>
      {content}
    </div>
  ) : (
    <AdminLayout title="TNA - admin new company">{content}</AdminLayout>
  );
}
