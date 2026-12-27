import { useLayoutEffect, useRef } from 'react';
import type { MouseEventHandler, ReactNode, SelectHTMLAttributes } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { labelTone, metaTone } from '../constants';
import {
  adminNestedPanelClass,
  plainStatusErrorClass,
  plainStatusTextClass,
} from '../components/layoutClassNames';
import type { IconName } from '../components/Icon';
import { NumericCodeInput } from '../components/NumericCodeInput';
import {
  BackButton,
  Card,
  type CardProps,
  Field as AdminField,
  GhostButton,
  Input as AdminInput,
  DangerButton,
  PrimaryButton,
} from '../components/ui';
import type { ActionButtonProps } from '../components/ui';
import {
  SectionCardHeader,
  type SectionCardHeaderProps,
  Select as SharedSelect,
} from '../components/featureUi';
import {
  scrollElementIntoView,
  scrollFocusedControlIntoView,
} from '../utils/document';
import { ADMIN_TOTP_DIGITS } from '../utils/adminTotpContract';
import { goAdmin } from './client';
import { ADMIN_PASSWORD_MAX_LENGTH } from './passwordPolicy';
import {
  adminSensitiveVerificationSchema,
  type AdminSensitiveVerificationValues,
} from './adminSensitiveVerification';

/** Admin uses the same flat card, header and menu components as Host/User. */
export function AdminCard(props: CardProps) {
  return <Card surface="flat" {...props} />;
}

export function AdminCardHeader(props: SectionCardHeaderProps) {
  return <SectionCardHeader surface="flat" {...props} />;
}

export type AdminSectionProps = {
  children?: ReactNode;
  className?: string;
};

export function AdminSection({ children, className = '' }: AdminSectionProps) {
  return <section className={`space-y-4 ${className}`}>{children}</section>;
}

export type AdminPageHeaderProps = {
  eyebrow: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  icon: IconName;
  topAligned?: boolean;
  titleClassName?: string;
  children?: ReactNode;
  onIconClick?: () => void;
  iconLabel?: string;
  iconLoading?: boolean;
  iconDisabled?: boolean;
};

export function AdminPageHeader({
  eyebrow,
  title,
  description,
  icon,
  topAligned = false,
  titleClassName = '',
  children,
  onIconClick,
  iconLabel,
  iconLoading = false,
  iconDisabled = false,
}: AdminPageHeaderProps) {
  return (
    <div className="space-y-3" data-tna-admin-page-header>
      <div className="px-1 pt-2 pb-1">
        <p className={labelTone}>{eyebrow}</p>
        <div className={topAligned ? 'mt-2 text-left' : 'mt-2'}>
          <AdminCardHeader
            heading
            title={<span className={titleClassName}>{title}</span>}
            description={description}
            icon={icon}
            onIconClick={onIconClick}
            iconLabel={iconLabel}
            iconLoading={iconLoading}
            iconDisabled={iconDisabled}
          />
        </div>
      </div>
      {children}
    </div>
  );
}

export function AdminSelect({
  className = '',
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return <SharedSelect {...props} className={className} />;
}

export type AdminButtonProps = ActionButtonProps & {
  variant?: 'primary' | 'secondary' | 'danger';
};

export function AdminButton({
  children,
  variant = 'primary',
  className = '',
  type = 'button',
  style,
  loading = false,
  loadingLabel = '処理中',
  disabled,
  ...props
}: AdminButtonProps) {
  if (variant === 'primary') {
    return (
      <PrimaryButton
        type={type}
        {...props}
        loading={loading}
        loadingLabel={loadingLabel}
        disabled={disabled}
        style={style}
        surface="flat"
        shape="pill"
        className={className}
      >
        {children}
      </PrimaryButton>
    );
  }

  if (variant === 'danger') {
    return (
      <DangerButton
        type={type}
        {...props}
        loading={loading}
        loadingLabel={loadingLabel}
        disabled={disabled}
        style={style}
        className={className}
      >
        {children}
      </DangerButton>
    );
  }

  return (
    <GhostButton
      type={type}
      {...props}
      loading={loading}
      loadingLabel={loadingLabel}
      disabled={disabled}
      style={style}
      surface="flat"
      shape="pill"
      className={`w-full ${className}`}
    >
      {children}
    </GhostButton>
  );
}

export type AdminBackButtonProps = {
  children?: ReactNode;
  href?: string;
  onClick?: MouseEventHandler<HTMLButtonElement>;
};

export function AdminBackButton({
  children = '会社一覧へ戻る',
  href = '/admin',
  onClick,
}: AdminBackButtonProps) {
  return (
    <BackButton surface="flat" onClick={onClick || (() => goAdmin(href))}>
      {children}
    </BackButton>
  );
}

export function StatusMessage({
  error,
  message,
}: {
  error?: string;
  message?: string;
}) {
  const text = error || message || '';
  if (!text) return null;
  return (
    <p
      role={error ? 'alert' : 'status'}
      aria-live={error ? 'assertive' : 'polite'}
      className={error ? plainStatusErrorClass : plainStatusTextClass}
    >
      {text}
    </p>
  );
}

export type AdminSensitiveActionPanelProps = {
  open: boolean;
  title?: string;
  description?: string;
  onConfirm: (values: AdminSensitiveVerificationValues) => void | Promise<void>;
  onCancel: () => void;
  confirmLabel?: string;
  loading?: boolean;
  loadingLabel?: string;
  danger?: boolean;
};

export function AdminSensitiveActionPanel({
  open,
  title = '本人確認',
  description = `この操作を実行するため、AdminパスワードとAuthenticatorの${ADMIN_TOTP_DIGITS}桁コードを入力してください。`,
  onConfirm,
  onCancel,
  confirmLabel = '本人確認して実行',
  loading = false,
  loadingLabel = '確認中',
  danger = false,
}: AdminSensitiveActionPanelProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const {
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<AdminSensitiveVerificationValues>({
    resolver: zodResolver(adminSensitiveVerificationSchema),
    defaultValues: { adminPassword: '', mfaCode: '' },
  });

  useLayoutEffect(() => {
    if (!open) return;
    reset({ adminPassword: '', mfaCode: '' });
    const focusAndScroll = () => {
      const panel = panelRef.current;
      if (!panel) return;
      scrollElementIntoView(panel, {
        gap: 20,
        topGap: 16,
        behavior: 'auto',
        delay: 0,
      });
      const activeElement = document.activeElement;
      if (activeElement && panel.contains(activeElement)) return;
      const input = panel.querySelector<HTMLInputElement>('input');
      if (!input) return;
      input.focus({ preventScroll: true });
      scrollFocusedControlIntoView(input);
    };
    const frame = requestAnimationFrame(focusAndScroll);
    return () => cancelAnimationFrame(frame);
  }, [open, reset]);

  const confirm = handleSubmit(async (values) => {
    await onConfirm(values);
  });
  const verificationError =
    errors.adminPassword?.message || errors.mfaCode?.message || '';

  const cancel = () => {
    onCancel();
  };

  return open ? (
    <div ref={panelRef} data-tna-sensitive-panel="admin" className="mt-3">
      <form
        className={adminNestedPanelClass}
        onSubmit={(event) => void confirm(event)}
        data-tna-keyboard-panel="admin-sensitive-verification"
        noValidate
      >
        <div className="min-w-0">
          <p className="text-[0.8125rem] font-extrabold tracking-[0.04em] text-white/90">
            {title}
          </p>
          <p className={`mt-1 ${metaTone}`}>{description}</p>
        </div>
        <AdminField label="Adminパスワード">
          <Controller
            name="adminPassword"
            control={control}
            render={({ field }) => (
              <AdminInput
                name={field.name}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                type="password"
                autoComplete="current-password"
                maxLength={ADMIN_PASSWORD_MAX_LENGTH}
                disabled={loading}
              />
            )}
          />
        </AdminField>
        <AdminField label={`Authenticator ${ADMIN_TOTP_DIGITS}桁コード`}>
          <Controller
            name="mfaCode"
            control={control}
            render={({ field }) => (
              <NumericCodeInput
                name={field.name}
                value={field.value}
                onValueChange={field.onChange}
                onBlur={field.onBlur}
                length={ADMIN_TOTP_DIGITS}
                autoComplete="one-time-code"
                disabled={loading}
              />
            )}
          />
        </AdminField>
        <StatusMessage error={verificationError} />
        <div className="grid gap-2">
          <AdminButton
            variant={danger ? 'danger' : 'primary'}
            className="w-full whitespace-nowrap"
            loading={loading}
            loadingLabel={loadingLabel}
            type="submit"
          >
            {confirmLabel}
          </AdminButton>
          <AdminButton
            variant="secondary"
            className="w-full whitespace-nowrap"
            disabled={loading}
            onClick={cancel}
          >
            キャンセル
          </AdminButton>
        </div>
      </form>
    </div>
  ) : null;
}

export { AdminField, AdminInput };
