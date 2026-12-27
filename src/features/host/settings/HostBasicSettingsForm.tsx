import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { updateHostSettings } from '../../../utils/apiClient';
import { Card, Field, FieldGroup, Input } from '../../../components/ui';
import { VisibilityToggleButton } from '../../../components/VisibilityToggleButton';
import { PinInput } from '../../../components/PinInput';
import { PIN_LENGTH } from '../../../utils/pinContract';
import { SectionCardHeader } from '../../../components/featureUi';
import { HostSensitiveVerificationPanel } from '../HostSensitiveVerificationPanel';
import { HostSettingsFormFrame } from './HostSettingsFormFrame';
import {
  hostBasicSettingsFormSchema,
  type HostBasicSettingsFormValues,
} from './hostSettingsForms';
import type { AsyncVoidAction, HostSessionUpdate } from '../types';

export type HostBasicSettingsFormProps = {
  companyId: string;
  companyName: string;
  hostDisplayName: string;
  hostLoginId: string;
  onSessionUpdate: HostSessionUpdate;
  cancelDashboardRequests: () => void;
  refreshDashboard: AsyncVoidAction;
};

export function HostBasicSettingsForm({
  companyId,
  companyName,
  hostDisplayName,
  hostLoginId,
  onSessionUpdate,
  cancelDashboardRequests,
  refreshDashboard,
}: HostBasicSettingsFormProps) {
  const settingsSyncKey = [
    companyId,
    companyName,
    hostDisplayName,
    hostLoginId,
  ].join('\u0000');
  const [visiblePinSyncKey, setVisiblePinSyncKey] = useState<string | null>(
    null,
  );
  const showSettingsHostPin = visiblePinSyncKey === settingsSyncKey;
  const [noticeState, setNoticeState] = useState({ companyId, message: '' });
  const notice = noticeState.companyId === companyId ? noticeState.message : '';
  const setCurrentNotice = (message: string) =>
    setNoticeState({ companyId, message });
  const [pendingSensitiveValues, setPendingSensitiveValues] =
    useState<HostBasicSettingsFormValues | null>(null);
  const {
    control,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors, isSubmitting, isDirty, defaultValues },
  } = useForm<HostBasicSettingsFormValues>({
    resolver: zodResolver(hostBasicSettingsFormSchema),
    defaultValues: {
      companyId,
      companyName,
      hostDisplayName,
      hostLoginId,
      hostPin: '',
    },
  });

  useEffect(() => {
    // A server refresh must not erase an in-progress settings draft.
    if (isDirty || pendingSensitiveValues) return;
    const nextValues = {
      companyId,
      companyName,
      hostDisplayName,
      hostLoginId,
      hostPin: '',
    };
    reset(nextValues);
    clearErrors();
  }, [
    clearErrors,
    companyId,
    companyName,
    hostDisplayName,
    hostLoginId,
    isDirty,
    pendingSensitiveValues,
    reset,
  ]);

  const persistSettings = async (values: HostBasicSettingsFormValues) => {
    clearErrors('root.server');
    setCurrentNotice('');
    try {
      // React Hook Form keeps the last synchronized snapshot as its defaults.
      // Comparing against that snapshot avoids overwriting unrelated changes.
      const baseline = defaultValues || {
        companyId,
        companyName,
        hostDisplayName,
        hostLoginId,
      };
      const changedHostPin = Boolean(values.hostPin.trim());
      const result = await updateHostSettings({
        currentCompanyId: companyId,
        ...(values.companyId !== baseline.companyId
          ? { companyId: values.companyId }
          : {}),
        ...(values.companyName !== baseline.companyName
          ? { companyName: values.companyName }
          : {}),
        ...(values.hostDisplayName !== baseline.hostDisplayName
          ? { hostDisplayName: values.hostDisplayName }
          : {}),
        ...(values.hostLoginId !== baseline.hostLoginId
          ? { hostLoginId: values.hostLoginId }
          : {}),
        ...(changedHostPin ? { hostPin: values.hostPin } : {}),
      });
      cancelDashboardRequests();
      const next = result.session;
      if (next.companyId !== companyId) {
        window.dispatchEvent(
          new CustomEvent('tna-session-invalid', {
            detail: {
              message:
                '会社IDを変更しました。新しい会社IDで再ログインしてください。',
            },
          }),
        );
        return;
      }
      if (changedHostPin) {
        window.dispatchEvent(
          new CustomEvent('tna-session-invalid', {
            detail: {
              message:
                'host PINを変更しました。新しいPINで再ログインしてください。',
            },
          }),
        );
        return;
      }

      const savedValues = {
        companyId: next.companyId,
        companyName: next.companyName,
        hostDisplayName: next.displayName,
        hostLoginId: next.loginName,
        hostPin: '',
      };
      reset(savedValues);
      setCurrentNotice('基本情報を更新しました。');
      onSessionUpdate(result.session);
      void refreshDashboard();
    } catch (err) {
      setError('root.server', {
        type: 'server',
        message:
          err instanceof Error ? err.message : '基本情報を更新できませんでした',
      });
    }
  };

  const save = handleSubmit(async (values) => {
    const requestsSensitiveChange =
      values.companyId !== companyId || Boolean(values.hostPin.trim());
    if (requestsSensitiveChange) {
      clearErrors('root.server');
      setCurrentNotice('');
      reset(values, { keepDefaultValues: true });
      setPendingSensitiveValues({ ...values });
      return;
    }
    await persistSettings(values);
  });

  const verificationOpen = Boolean(pendingSensitiveValues);
  const controlsDisabled = isSubmitting || verificationOpen;
  const error =
    errors.companyId?.message ||
    errors.companyName?.message ||
    errors.hostDisplayName?.message ||
    errors.hostLoginId?.message ||
    errors.hostPin?.message ||
    errors.root?.server?.message ||
    '';

  return (
    <HostSettingsFormFrame
      onSubmit={save}
      notice={notice}
      error={error}
      loading={isSubmitting || verificationOpen}
      loadingLabel={isSubmitting ? '変更中' : null}
      submitLabel="基本情報を変更"
    >
      <Card surface="flat" data-tna-host-settings-card className="space-y-4">
        <SectionCardHeader
          surface="flat"
          title="基本情報変更"
          description="会社情報とhostログイン情報を変更します。"
          icon="key"
        />
        <div className="grid gap-4">
          <Field label="会社ID">
            <Controller
              name="companyId"
              control={control}
              render={({ field }) => (
                <Input
                  {...field}
                  placeholder="company-id"
                  autoCapitalize="none"
                  spellCheck={false}
                  disabled={controlsDisabled}
                />
              )}
            />
          </Field>
          <Field label="hostログインID">
            <Controller
              name="hostLoginId"
              control={control}
              render={({ field }) => (
                <Input
                  {...field}
                  placeholder="host-login"
                  autoCapitalize="none"
                  spellCheck={false}
                  disabled={controlsDisabled}
                />
              )}
            />
          </Field>
          <Field label="会社名">
            <Controller
              name="companyName"
              control={control}
              render={({ field }) => (
                <Input
                  {...field}
                  placeholder="会社名"
                  disabled={controlsDisabled}
                />
              )}
            />
          </Field>
          <Field label="host表示名">
            <Controller
              name="hostDisplayName"
              control={control}
              render={({ field }) => (
                <Input
                  {...field}
                  placeholder="host表示名"
                  disabled={controlsDisabled}
                />
              )}
            />
          </Field>
          <FieldGroup label="host PIN">
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_2.5rem] items-center gap-2">
              <Controller
                name="hostPin"
                control={control}
                render={({ field }) => (
                  <PinInput
                    aria-label="host PIN"
                    name={field.name}
                    onBlur={field.onBlur}
                    value={field.value}
                    onValueChange={field.onChange}
                    visible={showSettingsHostPin}
                    placeholder={`変更する場合のみ${PIN_LENGTH}桁`}
                    disabled={controlsDisabled}
                  />
                )}
              />
              <VisibilityToggleButton
                surface="flat"
                visible={showSettingsHostPin}
                onClick={() =>
                  setVisiblePinSyncKey((current) =>
                    current === settingsSyncKey ? null : settingsSyncKey,
                  )
                }
                disabled={isSubmitting}
                label="host PIN"
              />
            </div>
          </FieldGroup>
        </div>
        <HostSensitiveVerificationPanel
          open={verificationOpen}
          title="重要な基本情報を変更"
          description="会社IDまたはhost PINを変更するため、この保存1回だけ現在のhost PINで本人確認します。"
          confirmLabel="本人確認して変更"
          onVerified={async () => {
            if (!pendingSensitiveValues) return;
            await persistSettings(pendingSensitiveValues);
          }}
          onCancel={() => setPendingSensitiveValues(null)}
        />
      </Card>
    </HostSettingsFormFrame>
  );
}
