import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { metaTone } from '../../../constants';
import { todayISO } from '../../../utils/dateTime';
import { updateHostOvertimeSettings } from '../../../utils/apiClient';
import { Card, Field, Input } from '../../../components/ui';
import { SectionCardHeader } from '../../../components/featureUi';
import { HostSettingsFormFrame } from './HostSettingsFormFrame';
import {
  hostOvertimeSettingsFormSchema,
  type HostOvertimeSettingsFormValues,
} from './hostSettingsForms';
import type { HostSettingsSharedProps } from '../types';

export type HostOvertimeSettingsFormProps = HostSettingsSharedProps;

export function HostOvertimeSettingsForm({
  companyId,
  companyPolicy,
  onSessionUpdate,
  onCompanyPolicyChange,
  cancelDashboardRequests,
  refreshDashboard,
}: HostOvertimeSettingsFormProps) {
  const [notice, setNotice] = useState('');
  const {
    control,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<HostOvertimeSettingsFormValues>({
    resolver: zodResolver(hostOvertimeSettingsFormSchema),
    defaultValues: {
      startTime: companyPolicy.overtimeStartTime,
      effectiveFrom: todayISO(),
    },
  });

  useEffect(() => {
    if (isDirty) return;
    reset({
      startTime: companyPolicy.overtimeStartTime,
      effectiveFrom: todayISO(),
    });
    clearErrors();
  }, [clearErrors, companyPolicy.overtimeStartTime, isDirty, reset]);

  const save = handleSubmit(async ({ startTime, effectiveFrom }) => {
    clearErrors('root.server');
    setNotice('');
    if (!companyPolicy.overtimeFeatureEnabled) {
      setError('root.server', {
        type: 'server',
        message: 'この会社では残業設定が許可されていません。',
      });
      return;
    }
    try {
      const next = await updateHostOvertimeSettings({
        companyId,
        overtimeStartTime: startTime,
        effectiveFrom,
      });
      cancelDashboardRequests();
      const savedStartTime = next.overtimeStartTime;
      const { reconciliation } = next;
      const sessionOvertimePolicies = reconciliation.policyHistoryReadError
        ? companyPolicy.overtimePolicies
        : next.overtimePolicies;
      onCompanyPolicyChange((current) => ({
        ...current,
        overtimeFeatureEnabled: true,
        overtimeEnabled: true,
        overtimeStartTime: savedStartTime,
        overtimePolicies: reconciliation.policyHistoryReadError
          ? current.overtimePolicies
          : next.overtimePolicies,
      }));
      reset({ startTime: savedStartTime, effectiveFrom: todayISO() });
      onSessionUpdate?.({
        companyOvertimeFeatureEnabled: true,
        companyOvertimeEnabled: true,
        companyOvertimeStartTime: savedStartTime,
        companyOvertimePolicies: sessionOvertimePolicies,
      });

      let saveNotice: string;
      if (reconciliation.status === 'completed') {
        saveNotice = '残業設定を保存し、対象記録の再計算が完了しました。';
      } else if (reconciliation.status === 'scheduled') {
        saveNotice =
          '残業設定を保存しました。指定した適用開始日から反映されます。';
      } else if (reconciliation.status === 'failed') {
        saveNotice =
          '残業設定は保存されました。対象記録の再計算は失敗したため、定期メンテナンスで再試行します。';
      } else {
        saveNotice = '残業設定を保存しました。対象記録の再計算は継続中です。';
      }
      if (reconciliation.policyHistoryReadError) {
        saveNotice +=
          ' 設定履歴の再取得に失敗したため、画面の再読み込みで最新状態を確認してください。';
      }
      setNotice(saveNotice);
      void refreshDashboard();
    } catch (err) {
      setError('root.server', {
        type: 'server',
        message:
          err instanceof Error ? err.message : '残業設定を更新できませんでした',
      });
    }
  });

  return (
    <HostSettingsFormFrame
      onSubmit={save}
      notice={notice}
      error={
        errors.startTime?.message ||
        errors.effectiveFrom?.message ||
        errors.root?.server?.message ||
        ''
      }
      loading={isSubmitting}
      submitLabel="残業設定を保存"
    >
      <Card surface="flat" data-tna-host-settings-card className="space-y-4">
        <SectionCardHeader
          surface="flat"
          title="残業設定"
          description="指定時刻以降の勤務分を残業時間として分けて記録します。"
          icon="clock"
        />
        <Field label="残業開始時刻">
          <Controller
            name="startTime"
            control={control}
            render={({ field }) => (
              <Input {...field} type="time" disabled={isSubmitting} />
            )}
          />
        </Field>
        <Field label="適用開始日">
          <Controller
            name="effectiveFrom"
            control={control}
            render={({ field }) => (
              <Input
                {...field}
                type="date"
                min={todayISO()}
                disabled={isSubmitting}
              />
            )}
          />
        </Field>
        <p className={`${metaTone} px-1`}>
          勤怠対象日が適用開始日以降の記録に、この残業開始時刻を使います。
        </p>
        {companyPolicy.overtimePolicies.length ? (
          <div
            data-tna-host-overtime-history
            className="rounded-tl-none rounded-tr-[1.1rem] rounded-br-none rounded-bl-[1.1rem] border-0 bg-white/[0.045] p-3 shadow-none"
          >
            <p className="text-[0.6875rem] leading-none font-bold tracking-[0.08em] text-white/45">
              適用履歴
            </p>
            <div className="mt-3 grid gap-2">
              {companyPolicy.overtimePolicies.map((policy) => (
                <div
                  key={`${policy.effectiveFrom}-${policy.overtimeStartTime}`}
                  className="flex items-center justify-between gap-3 text-[0.75rem] leading-[1.45] tracking-[0.02em] text-white/65"
                >
                  <span>{policy.effectiveFrom} から</span>
                  <span className="font-bold text-white/80">
                    {policy.overtimeStartTime}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </Card>
    </HostSettingsFormFrame>
  );
}
