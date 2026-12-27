import { Controller } from 'react-hook-form';
import type { Control } from 'react-hook-form';
import type { FormEvent } from 'react';
import {
  AdminButton,
  AdminCard,
  AdminCardHeader,
  AdminField,
  AdminInput,
  AdminSection,
  StatusMessage,
} from '../../../admin/AdminLayout';
import { ADMIN_TOTP_DIGITS } from '../../../utils/adminTotpContract';
import {
  ADMIN_PASSWORD_MAX_LENGTH,
  ADMIN_PASSWORD_MIN_LENGTH,
} from '../../../admin/passwordPolicy';
import type { AdminPasswordChangeFormValues } from '../forms/adminPasswordChangeForm';
export type AdminPasswordChangeFormProps = {
  control: Control<AdminPasswordChangeFormValues>;
  handlePasswordSubmit: (
    event: FormEvent<HTMLFormElement>,
  ) => void | Promise<void>;
  isSubmitting: boolean;
  error: string;
  formError: string;
  message: string;
};
export function AdminPasswordChangeForm({
  control,
  handlePasswordSubmit,
  isSubmitting,
  error,
  formError,
  message,
}: AdminPasswordChangeFormProps) {
  return (
    <form className="grid gap-4" onSubmit={handlePasswordSubmit} noValidate>
      <AdminSection>
        <AdminCard className="space-y-4">
          <AdminCardHeader
            title="パスワードを変更"
            description="この変更1回のため、現在のパスワードとAuthenticatorの6桁コードで本人確認します。"
            icon="key"
          />
          <AdminField label="現在のパスワード">
            <Controller
              name="currentPassword"
              control={control}
              render={({ field }) => (
                <AdminInput
                  name={field.name}
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  type="password"
                  autoComplete="current-password"
                  required
                  disabled={isSubmitting}
                />
              )}
            />
          </AdminField>
          <AdminField label="新しいパスワード">
            <Controller
              name="newPassword"
              control={control}
              render={({ field }) => (
                <AdminInput
                  name={field.name}
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  type="password"
                  autoComplete="new-password"
                  minLength={ADMIN_PASSWORD_MIN_LENGTH}
                  maxLength={ADMIN_PASSWORD_MAX_LENGTH}
                  required
                  disabled={isSubmitting}
                />
              )}
            />
          </AdminField>
          <AdminField label="新しいパスワード（確認）">
            <Controller
              name="confirmPassword"
              control={control}
              render={({ field }) => (
                <AdminInput
                  name={field.name}
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  type="password"
                  autoComplete="new-password"
                  minLength={ADMIN_PASSWORD_MIN_LENGTH}
                  maxLength={ADMIN_PASSWORD_MAX_LENGTH}
                  required
                  disabled={isSubmitting}
                />
              )}
            />
          </AdminField>
          <AdminField label="Authenticator 6桁コード">
            <Controller
              name="mfaCode"
              control={control}
              render={({ field }) => (
                <AdminInput
                  name={field.name}
                  value={field.value}
                  onChange={(event) =>
                    field.onChange(
                      event.target.value
                        .replace(/\D/g, '')
                        .slice(0, ADMIN_TOTP_DIGITS),
                    )
                  }
                  onBlur={field.onBlur}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={ADMIN_TOTP_DIGITS}
                  required
                  disabled={isSubmitting}
                />
              )}
            />
          </AdminField>
        </AdminCard>
      </AdminSection>

      <AdminSection className="grid gap-3">
        <StatusMessage error={error || formError} message={message} />
        <AdminButton
          type="submit"
          className="w-full whitespace-nowrap"
          loading={isSubmitting}
          loadingLabel="変更中"
        >
          Adminパスワードを変更
        </AdminButton>
      </AdminSection>
    </form>
  );
}
