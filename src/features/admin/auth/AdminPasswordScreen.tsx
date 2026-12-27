'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import {
  AdminBackButton,
  AdminLayout,
  AdminPageHeader,
  AdminSection,
} from '../../../admin/AdminLayout';
import { AdminPasswordChangeForm } from './AdminPasswordChangeForm';
import { adminRequest } from '../../../admin/client';
import {
  adminPasswordChangeFormSchema,
  type AdminPasswordChangeFormValues,
} from '../forms/adminPasswordChangeForm';

export function AdminPasswordScreen() {
  const {
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<AdminPasswordChangeFormValues>({
    resolver: zodResolver(adminPasswordChangeFormSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
      mfaCode: '',
    },
  });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const formError =
    errors.currentPassword?.message ||
    errors.newPassword?.message ||
    errors.confirmPassword?.message ||
    errors.mfaCode?.message ||
    '';

  const handlePasswordSubmit = handleSubmit(
    async ({ currentPassword, newPassword, mfaCode }) => {
      if (isSubmitting) return;
      setError('');
      setMessage('');
      setIsSubmitting(true);
      try {
        await adminRequest('/api/admin/auth/password', {
          method: 'POST',
          body: { adminPassword: currentPassword, newPassword, mfaCode },
        });
        reset();
        setMessage('Adminパスワードを変更しました');
      } catch (err: unknown) {
        setError(
          err instanceof Error
            ? err.message
            : 'Adminパスワードを変更できませんでした',
        );
      } finally {
        setIsSubmitting(false);
      }
    },
    () => {
      setError('');
      setMessage('');
    },
  );

  return (
    <AdminLayout title="TNA - admin password" headerActionMode="back">
      <AdminSection>
        <AdminBackButton />
        <AdminPageHeader
          eyebrow="SECURITY"
          title="Adminパスワード変更"
          description="Adminログイン用のパスワードを変更します。"
          icon="key"
        />
      </AdminSection>

      <AdminPasswordChangeForm
        control={control}
        handlePasswordSubmit={handlePasswordSubmit}
        isSubmitting={isSubmitting}
        error={error}
        formError={formError}
        message={message}
      />
    </AdminLayout>
  );
}
