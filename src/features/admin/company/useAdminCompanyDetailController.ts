import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { BaseSyntheticEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import type { FieldErrors, FieldPathValue } from 'react-hook-form';
import { adminRequest, goAdmin } from '../../../admin/client';
import type {
  AdminCompanyDeleteResponse,
  AdminCompanyDetail,
  AdminCompanyEditForm,
  AdminCompanyResponse,
} from '../../../admin/companyTypes';
import type { AdminHostEditableField } from '../../../admin/HostSettingsFields';
import type { AdminSensitiveVerificationValues } from '../../../admin/adminSensitiveVerification';
import {
  appendAdminHostFormRow,
  mapAdminCompanyToEditForm,
  removeAdminHostFormRow,
  updateAdminHostFormRow,
} from '../forms/adminCompanyForms';
import { useAdminCompanyEditForm } from '../forms/useAdminCompanyForms';
import {
  adminCompaniesQueryKey,
  adminCompanyDetailQueryKey,
  adminCompanyDetailQueryOptions,
  isAdminCompanyDeleteResponse,
  isAdminCompanyResponse,
} from '../queries/adminCompaniesQuery';
import type { AdminCompanyStatusAction } from '../types';

const getCompanyFormError = (
  errors: FieldErrors<AdminCompanyEditForm>,
): string => {
  if (errors.name?.message) return errors.name.message;
  if (errors.hosts) {
    return 'hostの表示名・user名・PINを確認してください';
  }
  return '会社の入力内容を確認してください';
};

type VerificationAction = '' | 'save' | 'status' | 'delete';

export const useAdminCompanyDetailController = (
  companyId: string,
  onDeleted?: () => void,
) => {
  const queryClient = useQueryClient();
  const companyQuery = useQuery({
    ...adminCompanyDetailQueryOptions(companyId),
    enabled: Boolean(companyId),
  });
  const company: AdminCompanyDetail | null = companyQuery.data || null;
  const {
    getValues,
    handleSubmit: handleCompanySubmit,
    reset: resetCompanyForm,
    setValue,
    watch,
    formState: { isDirty: isFormDirty },
  } = useAdminCompanyEditForm();
  const form = watch();
  const [confirmCompanyId, setConfirmCompanyId] = useState('');
  const [statusReason, setStatusReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isStatusChanging, setIsStatusChanging] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [verificationAction, setVerificationAction] =
    useState<VerificationAction>('');
  const [pendingSaveForm, setPendingSaveForm] =
    useState<AdminCompanyEditForm | null>(null);
  const initializedCompanyIdRef = useRef('');
  const editBaselineUpdatedAtRef = useRef<number | null>(null);

  const setField = <K extends Exclude<keyof AdminCompanyEditForm, 'hosts'>>(
    field: K,
    value: FieldPathValue<AdminCompanyEditForm, K>,
  ) => setValue(field, value, { shouldDirty: true });

  const setHostField = <K extends AdminHostEditableField>(
    index: number,
    field: K,
    value: AdminCompanyEditForm['hosts'][number][K],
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

  useEffect(() => {
    if (!company) return;
    const isNewCompany = initializedCompanyIdRef.current !== company.id;
    // A background refresh should update an untouched form and its CAS
    // baseline, but it must never overwrite the Admin's unsaved edits.
    if (
      !isNewCompany &&
      (isFormDirty || editBaselineUpdatedAtRef.current === company.updatedAt)
    )
      return;
    initializedCompanyIdRef.current = company.id;
    editBaselineUpdatedAtRef.current = company.updatedAt;
    resetCompanyForm(mapAdminCompanyToEditForm(company));
    if (!isNewCompany) return;
    setConfirmCompanyId('');
    setStatusReason('');
    setPendingSaveForm(null);
    setVerificationAction('');
  }, [company, isFormDirty, resetCompanyForm]);

  const isLoading = companyQuery.isPending;
  const companyLoadError =
    companyQuery.error instanceof Error
      ? companyQuery.error.message
      : companyQuery.error
        ? '会社情報を取得できませんでした'
        : '';

  const closeVerification = () => {
    setPendingSaveForm(null);
    setVerificationAction('');
  };

  const hasSensitiveHostChanges = (formDraft: AdminCompanyEditForm) =>
    formDraft.hosts.some(
      (host) =>
        (host.isActive && Boolean(host.deactivate)) || Boolean(host.pin.trim()),
    );

  const saveCompany = async (
    formDraft: AdminCompanyEditForm,
    {
      adminPassword = '',
      mfaCode = '',
    }: { adminPassword?: string; mfaCode?: string } = {},
  ) => {
    if (isSubmitting || isDeleting || isStatusChanging || !company) return;
    setError('');
    setMessage('');
    setIsSubmitting(true);
    try {
      const expectedCompanyUpdatedAt = editBaselineUpdatedAtRef.current;
      if (expectedCompanyUpdatedAt === null) {
        throw new Error('会社情報を再読み込みしてからやり直してください');
      }
      const body = {
        expectedCompanyGenerationId: company.generationId,
        expectedCompanyUpdatedAt,
        name: formDraft.name,
        planCode: formDraft.planCode,
        closingDayEnabled: formDraft.closingDayEnabled,
        timeRoundingEnabled: formDraft.timeRoundingEnabled,
        overtimeEnabled: formDraft.overtimeFeatureEnabled,
        hosts: formDraft.hosts
          .filter((host) => host.isActive || !host.id)
          .map((host) => ({
            id: host.id,
            displayName: host.displayName,
            loginName: host.loginName,
            pin: host.pin,
            deactivate: Boolean(host.deactivate),
          })),
        ...(adminPassword ? { adminPassword, mfaCode } : {}),
      };
      const payload = await adminRequest<AdminCompanyResponse>(
        `/api/admin/companies/${encodeURIComponent(companyId)}`,
        { method: 'PATCH', body },
        isAdminCompanyResponse,
      );
      queryClient.setQueryData(
        adminCompanyDetailQueryKey(companyId),
        payload.company,
      );
      void queryClient.invalidateQueries({
        queryKey: adminCompaniesQueryKey,
        exact: true,
      });
      editBaselineUpdatedAtRef.current = payload.company.updatedAt;
      setMessage('保存しました');
      resetCompanyForm(mapAdminCompanyToEditForm(payload.company));
      closeVerification();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '保存できませんでした');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = (event?: BaseSyntheticEvent) =>
    handleCompanySubmit(
      async (validatedForm) => {
        if (
          isSubmitting ||
          isDeleting ||
          isStatusChanging ||
          verificationAction
        )
          return;
        if (hasSensitiveHostChanges(validatedForm)) {
          setError('');
          setMessage('');
          setPendingSaveForm(validatedForm);
          setVerificationAction('save');
          return;
        }
        await saveCompany(validatedForm);
      },
      (validationErrors) => {
        setPendingSaveForm(null);
        if (verificationAction === 'save') setVerificationAction('');
        setMessage('');
        setError(getCompanyFormError(validationErrors));
      },
    )(event);

  const handleStatusAction = async (
    action: AdminCompanyStatusAction,
    { adminPassword, mfaCode }: AdminSensitiveVerificationValues,
  ) => {
    if (isSubmitting || isDeleting || isStatusChanging || !company) return;
    setError('');
    setMessage('');
    setIsStatusChanging(true);
    try {
      const payload = await adminRequest<AdminCompanyResponse>(
        `/api/admin/companies/${encodeURIComponent(companyId)}`,
        {
          method: 'POST',
          body: {
            action,
            reason: statusReason,
            expectedCompanyGenerationId: company.generationId,
            adminPassword,
            mfaCode,
          },
        },
        isAdminCompanyResponse,
      );
      queryClient.setQueryData(
        adminCompanyDetailQueryKey(companyId),
        payload.company,
      );
      void queryClient.invalidateQueries({
        queryKey: adminCompaniesQueryKey,
        exact: true,
      });
      editBaselineUpdatedAtRef.current = payload.company.updatedAt;
      resetCompanyForm(mapAdminCompanyToEditForm(payload.company));
      setStatusReason('');
      setMessage(action === 'suspend' ? '停止しました' : '再開しました');
      closeVerification();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : '状態を変更できませんでした',
      );
    } finally {
      setIsStatusChanging(false);
    }
  };

  const openStatusVerification = () => {
    setError('');
    setMessage('');
    setVerificationAction('status');
  };

  const openDeleteVerification = () => {
    if (
      isSubmitting ||
      isDeleting ||
      isStatusChanging ||
      verificationAction ||
      !company ||
      confirmCompanyId !== company.id
    )
      return;
    setError('');
    setMessage('');
    setVerificationAction('delete');
  };

  const confirmDelete = async ({
    adminPassword,
    mfaCode,
  }: AdminSensitiveVerificationValues) => {
    if (isSubmitting || isDeleting || isStatusChanging || !company) return;
    setError('');
    setMessage('');
    setIsDeleting(true);
    try {
      await adminRequest<AdminCompanyDeleteResponse>(
        `/api/admin/companies/${encodeURIComponent(companyId)}`,
        {
          method: 'DELETE',
          body: {
            confirmCompanyId,
            expectedCompanyGenerationId: company.generationId,
            adminPassword,
            mfaCode,
          },
        },
        isAdminCompanyDeleteResponse,
      );
      queryClient.removeQueries({
        queryKey: adminCompanyDetailQueryKey(companyId),
      });
      void queryClient.invalidateQueries({
        queryKey: adminCompaniesQueryKey,
        exact: true,
      });
      if (onDeleted) onDeleted();
      else goAdmin('/admin', { replace: true });
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : '会社を削除できませんでした',
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const isMutating = isSubmitting || isDeleting || isStatusChanging;
  const interactionLocked = isMutating || Boolean(verificationAction);
  const canDelete =
    company !== null && confirmCompanyId === company.id && !interactionLocked;
  const isSuspended = company?.status === 'inactive';

  return {
    company,
    form,
    isLoading,
    companyLoadError,
    refreshCompany: () => companyQuery.refetch(),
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
    confirmSave: (values: AdminSensitiveVerificationValues) =>
      pendingSaveForm ? saveCompany(pendingSaveForm, values) : undefined,
    confirmStatus: (values: AdminSensitiveVerificationValues) =>
      handleStatusAction(isSuspended ? 'reactivate' : 'suspend', values),
    confirmDelete,
  };
};
