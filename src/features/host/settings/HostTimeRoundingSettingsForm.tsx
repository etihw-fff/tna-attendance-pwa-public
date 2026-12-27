import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { metaTone } from '../../../constants';
import { TIME_ROUNDING_MINUTE_OPTIONS } from '../../../utils/timeRounding';
import { updateHostTimeRoundingSettings } from '../../../utils/apiClient';
import { Card, Field } from '../../../components/ui';
import { SectionCardHeader, Select } from '../../../components/featureUi';
import { HostSettingsFormFrame } from './HostSettingsFormFrame';
import {
  hostTimeRoundingSettingsFormSchema,
  type HostTimeRoundingSettingsFormValues,
} from './hostSettingsForms';
import type { HostSettingsSharedProps } from '../types';

export type HostTimeRoundingSettingsFormProps = HostSettingsSharedProps;

export function HostTimeRoundingSettingsForm({
  companyId,
  companyPolicy,
  onSessionUpdate,
  onCompanyPolicyChange,
  cancelDashboardRequests,
  refreshDashboard,
}: HostTimeRoundingSettingsFormProps) {
  const [notice, setNotice] = useState('');
  const {
    control,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<HostTimeRoundingSettingsFormValues>({
    resolver: zodResolver(hostTimeRoundingSettingsFormSchema),
    defaultValues: {
      timeRoundingMinutes: String(companyPolicy.timeRoundingMinutes),
    },
  });

  useEffect(() => {
    if (isDirty) return;
    reset({
      timeRoundingMinutes: String(companyPolicy.timeRoundingMinutes),
    });
    clearErrors();
  }, [clearErrors, companyPolicy.timeRoundingMinutes, isDirty, reset]);

  const save = handleSubmit(async ({ timeRoundingMinutes }) => {
    clearErrors('root.server');
    setNotice('');
    if (!companyPolicy.timeRoundingEnabled) {
      setError('root.server', {
        type: 'server',
        message: 'この会社では勤怠記録の単位変更が許可されていません。',
      });
      return;
    }
    try {
      const next = await updateHostTimeRoundingSettings({
        companyId,
        timeRoundingMinutes: Number(timeRoundingMinutes),
      });
      cancelDashboardRequests();
      const savedMinutes = next.timeRoundingMinutes;
      onCompanyPolicyChange((current) => ({
        ...current,
        timeRoundingEnabled: true,
        timeRoundingMinutes: savedMinutes,
      }));
      onSessionUpdate?.({
        companyTimeRoundingEnabled: true,
        companyTimeRoundingMinutes: savedMinutes,
      });
      reset({ timeRoundingMinutes: String(savedMinutes) });
      setNotice('勤怠記録の単位を更新しました。');
      void refreshDashboard();
    } catch (err) {
      setError('root.server', {
        type: 'server',
        message:
          err instanceof Error
            ? err.message
            : '勤怠記録の単位を更新できませんでした',
      });
    }
  });

  return (
    <HostSettingsFormFrame
      onSubmit={save}
      notice={notice}
      error={errors.root?.server?.message || ''}
      loading={isSubmitting}
      submitLabel="勤怠記録の単位を保存"
    >
      <Card surface="flat" data-tna-host-settings-card className="space-y-4">
        <SectionCardHeader
          surface="flat"
          title="勤怠記録の単位"
          description="出勤・退勤時刻を何分単位で扱うかを設定します。"
          icon="clock"
        />
        <Field label="勤怠記録の単位">
          <Controller
            name="timeRoundingMinutes"
            control={control}
            render={({ field }) => (
              <Select {...field} disabled={isSubmitting}>
                {TIME_ROUNDING_MINUTE_OPTIONS.map((minutes) => (
                  <option key={minutes} value={String(minutes)}>
                    {minutes}分刻み
                  </option>
                ))}
              </Select>
            )}
          />
        </Field>
        <p className={`${metaTone} px-1`}>
          例：15分刻みなら10:14は10:00、10:16は10:15として保存します。
        </p>
      </Card>
    </HostSettingsFormFrame>
  );
}
