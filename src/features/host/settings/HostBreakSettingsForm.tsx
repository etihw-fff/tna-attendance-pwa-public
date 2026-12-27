import { zodResolver } from '@hookform/resolvers/zod';
import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { metaTone } from '../../../constants';
import {
  BREAK_INPUT_MODES,
  parseBreakPresetMinutesInput,
  shouldAllowPresetBreakInput,
} from '../../../utils/breakSettings';
import type { BreakInputMode } from '../../../utils/breakSettings';
import { updateHostBreakSettings } from '../../../utils/apiClient';
import { CollapsiblePanel } from '../../../components/CollapsiblePanel';
import { Card, Field, Input } from '../../../components/ui';
import { SectionCardHeader } from '../../../components/featureUi';
import { HostSettingsFormFrame } from './HostSettingsFormFrame';
import {
  hostBreakSettingsFormSchema,
  type HostBreakSettingsFormValues,
} from './hostSettingsForms';
import type { HostSettingsSharedProps } from '../types';

const BREAK_INPUT_MODE_DETAILS: Record<
  BreakInputMode,
  { label: string; description: string }
> = {
  manual: {
    label: '手入力のみ',
    description: '今まで通り、休憩分数を直接入力します。',
  },
  select: {
    label: '選択のみ',
    description: '会社で用意した分数だけを選べます。',
  },
  both: {
    label: '選択 + 手入力',
    description: '選択肢から選びつつ、必要な場合は直接入力できます。',
  },
};

export type HostBreakSettingsFormProps = HostSettingsSharedProps;

export function HostBreakSettingsForm({
  companyId,
  companyPolicy,
  onSessionUpdate,
  onCompanyPolicyChange,
  cancelDashboardRequests,
  refreshDashboard,
}: HostBreakSettingsFormProps) {
  const [notice, setNotice] = useState('');
  const {
    control,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<HostBreakSettingsFormValues>({
    resolver: zodResolver(hostBreakSettingsFormSchema),
    defaultValues: {
      mode: companyPolicy.breakInputMode,
      presetText: companyPolicy.breakPresetMinutes.join(','),
    },
  });
  const mode = useWatch({ control, name: 'mode' });

  useEffect(() => {
    if (isDirty) return;
    reset({
      mode: companyPolicy.breakInputMode,
      presetText: companyPolicy.breakPresetMinutes.join(','),
    });
    clearErrors();
  }, [
    clearErrors,
    companyPolicy.breakInputMode,
    companyPolicy.breakPresetMinutes,
    isDirty,
    reset,
  ]);

  const save = handleSubmit(async (values) => {
    clearErrors('root.server');
    setNotice('');
    const shouldSavePresets = shouldAllowPresetBreakInput(values.mode);
    const parsedPresetMinutes = shouldSavePresets
      ? parseBreakPresetMinutesInput(values.presetText)
      : null;
    if (shouldSavePresets && !parsedPresetMinutes) {
      setError('presetText', {
        type: 'validate',
        message: '休憩時間の選択肢は0〜480分の整数で入力してください',
      });
      return;
    }
    try {
      const next = await updateHostBreakSettings({
        companyId,
        breakInputMode: values.mode,
        breakPresetMinutes: parsedPresetMinutes?.join(','),
      });
      cancelDashboardRequests();
      const nextPresetMinutes = next.breakPresetMinutes;
      const nextMode = next.breakInputMode;
      onCompanyPolicyChange((current) => ({
        ...current,
        breakInputMode: nextMode,
        breakPresetMinutes: nextPresetMinutes,
      }));
      reset({ mode: nextMode, presetText: nextPresetMinutes.join(',') });
      onSessionUpdate?.({
        companyBreakInputMode: nextMode,
        companyBreakPresetMinutes: nextPresetMinutes,
      });
      setNotice('休憩設定を更新しました。');
      void refreshDashboard();
    } catch (err) {
      setError('root.server', {
        type: 'server',
        message:
          err instanceof Error ? err.message : '休憩設定を更新できませんでした',
      });
    }
  });

  const showPresetInput = shouldAllowPresetBreakInput(mode);

  return (
    <HostSettingsFormFrame
      onSubmit={save}
      notice={notice}
      error={errors.presetText?.message || errors.root?.server?.message || ''}
      loading={isSubmitting}
      submitLabel="休憩設定を保存"
    >
      <Card surface="flat" data-tna-host-settings-card className="space-y-4">
        <SectionCardHeader
          surface="flat"
          title="休憩設定"
          description="勤怠入力時の休憩分数の入力方法を設定します。"
          icon="clock"
        />
        <div>
          <Controller
            name="mode"
            control={control}
            render={({ field }) => (
              <div className="grid gap-2">
                {BREAK_INPUT_MODES.map((value) => {
                  const option = BREAK_INPUT_MODE_DETAILS[value];
                  const selected = field.value === value;
                  return (
                    <button
                      key={value}
                      data-tna-host-break-option
                      type="button"
                      onClick={() => field.onChange(value)}
                      disabled={isSubmitting}
                      aria-pressed={selected}
                      className={`rounded-tl-none rounded-tr-[1.25rem] rounded-br-none rounded-bl-[1.25rem] border-0 px-4 py-3 text-left shadow-none transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${selected ? 'bg-white/[0.14]' : 'bg-white/[0.045] active:bg-white/[0.09]'}`}
                    >
                      <span className="flex items-center justify-between gap-3">
                        <span className="block text-[0.8125rem] font-bold tracking-[0.04em] text-white/85">
                          {option.label}
                        </span>
                        <span
                          data-tna-host-break-selection-indicator
                          className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border-0 shadow-none ${selected ? 'bg-white text-neutral-950' : 'bg-white/[0.075] text-transparent'}`}
                          aria-hidden="true"
                        >
                          <Check className="h-4 w-4" strokeWidth={2.5} />
                        </span>
                      </span>
                      <span className={`mt-1 block ${metaTone}`}>
                        {option.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          />

          <CollapsiblePanel open={showPresetInput} marginTop={8}>
            <div className="grid gap-3 pt-1">
              <Field label="選択肢（分）">
                <Controller
                  name="presetText"
                  control={control}
                  render={({ field }) => (
                    <Input
                      {...field}
                      placeholder="0,15,30,45,60"
                      disabled={isSubmitting || !showPresetInput}
                    />
                  )}
                />
              </Field>
              <p className={`${metaTone} px-1`}>
                選択肢はカンマ区切りで入力します。0分は保存時に自動で含めます。
              </p>
            </div>
          </CollapsiblePanel>
        </div>
      </Card>
    </HostSettingsFormFrame>
  );
}
