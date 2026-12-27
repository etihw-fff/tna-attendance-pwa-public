import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { metaTone } from '../../../constants';
import { updateHostClosingDaySettings } from '../../../utils/apiClient';
import { Card, Field } from '../../../components/ui';
import { SectionCardHeader, Select } from '../../../components/featureUi';
import { HostSettingsFormFrame } from './HostSettingsFormFrame';
import {
  hostClosingDaySettingsFormSchema,
  type HostClosingDaySettingsFormValues,
} from './hostSettingsForms';
import type { HostSettingsSharedProps } from '../types';

const CLOSING_DAY_OPTIONS = Array.from({ length: 30 }, (_, index) =>
  String(index + 1),
);

export type HostClosingDaySettingsFormProps = HostSettingsSharedProps & {
  onClosingDayChange: () => void;
};

export function HostClosingDaySettingsForm({
  companyId,
  companyPolicy,
  onSessionUpdate,
  onCompanyPolicyChange,
  onClosingDayChange,
  cancelDashboardRequests,
}: HostClosingDaySettingsFormProps) {
  const [notice, setNotice] = useState('');
  const {
    control,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<HostClosingDaySettingsFormValues>({
    resolver: zodResolver(hostClosingDaySettingsFormSchema),
    defaultValues: {
      closingDay:
        companyPolicy.closingDay === null
          ? ''
          : String(companyPolicy.closingDay),
    },
  });

  useEffect(() => {
    if (isDirty) return;
    reset({
      closingDay:
        companyPolicy.closingDay === null
          ? ''
          : String(companyPolicy.closingDay),
    });
    clearErrors();
  }, [clearErrors, companyPolicy.closingDay, isDirty, reset]);

  const save = handleSubmit(async ({ closingDay }) => {
    clearErrors('root.server');
    setNotice('');
    if (!companyPolicy.closingDayEnabled) {
      setError('root.server', {
        type: 'server',
        message: 'この会社では締め日設定が許可されていません。',
      });
      return;
    }
    try {
      const next = await updateHostClosingDaySettings({
        companyId,
        closingDay,
      });
      cancelDashboardRequests();
      const nextClosingDay = next.closingDay;
      onCompanyPolicyChange((current) => ({
        ...current,
        closingDayEnabled: true,
        closingDay: nextClosingDay,
      }));
      onSessionUpdate?.({
        companyClosingDayEnabled: true,
        companyClosingDay: nextClosingDay,
      });
      reset({
        closingDay: nextClosingDay === null ? '' : String(nextClosingDay),
      });
      setNotice('締め日設定を更新しました。');
      onClosingDayChange();
    } catch (err) {
      setError('root.server', {
        type: 'server',
        message:
          err instanceof Error
            ? err.message
            : '締め日設定を更新できませんでした',
      });
    }
  });

  return (
    <HostSettingsFormFrame
      onSubmit={save}
      notice={notice}
      error={errors.root?.server?.message || ''}
      loading={isSubmitting}
      submitLabel="締め日設定を保存"
    >
      <Card surface="flat" data-tna-host-settings-card className="space-y-4">
        <SectionCardHeader
          surface="flat"
          title="締め日設定"
          description="月次集計の締め日を設定します。"
          icon="calendar"
        />
        <Field label="締め日">
          <Controller
            name="closingDay"
            control={control}
            render={({ field }) => (
              <Select {...field} disabled={isSubmitting}>
                <option value="">月末締め</option>
                {CLOSING_DAY_OPTIONS.map((day) => (
                  <option key={day} value={day}>
                    {day}日締め
                  </option>
                ))}
              </Select>
            )}
          />
        </Field>
        <p className={`${metaTone} px-1`}>
          設定後、月別管理・月別記録・CSVの対象期間がこの締め日に合わせて切り替わります。
        </p>
      </Card>
    </HostSettingsFormFrame>
  );
}
