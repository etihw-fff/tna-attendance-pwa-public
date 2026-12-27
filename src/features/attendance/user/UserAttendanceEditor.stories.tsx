import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useEffect, useState } from 'react';
import { UserAttendanceEditor } from './UserAttendanceEditor';
import {
  editorModel,
  demoRecord,
  demoLock,
  makeStorybookSavedRecord,
} from '../../../storybook/fixtures';
import {
  calcWorkMinutes,
  findLockForDate,
  isFutureDate,
  validateAttendanceRecord,
} from '../../../utils/attendance';
import { validateBreakMinutesForSettings } from '../../../utils/breakSettings';
import { businessTimeHM } from '../../../utils/japanTime';
import { todayISO } from '../../../utils/dateTime';
import {
  roundClockTimeDown,
  roundRecordTimesDown,
} from '../../../utils/timeRounding';
const meta = {
  title: 'User/UserAttendanceEditor',
  component: EditorDemo,
  args: { mode: 'new', roundingMinutes: 15 },
  argTypes: {
    roundingMinutes: { control: 'select', options: [1, 15, 60] },
    mode: {
      control: 'select',
      options: [
        'new',
        'edit',
        'select',
        'manual',
        'both',
        'locked',
        'loading',
        'record-error',
        'form-error',
        'saving',
        'saved',
      ],
    },
  },
  render: (args) => (
    <EditorDemo key={args.mode + '-' + args.roundingMinutes} {...args} />
  ),
} satisfies Meta<typeof EditorDemo>;
export default meta;
type Story = StoryObj<typeof meta>;
function EditorDemo({
  mode,
  roundingMinutes,
}: {
  mode: string;
  roundingMinutes: 1 | 15 | 60;
}) {
  const [input, setInput] = useState({
    date: mode === 'new' ? todayISO() : demoRecord.date,
    clockIn:
      mode === 'new'
        ? '09:00'
        : mode === 'edit'
          ? demoRecord.clockIn
          : mode === 'saved'
            ? roundClockTimeDown('09:17', roundingMinutes)
            : '09:17',
    clockOut:
      mode === 'new'
        ? ''
        : mode === 'edit'
          ? demoRecord.clockOut
          : mode === 'saved'
            ? roundClockTimeDown('18:47', roundingMinutes)
            : '18:47',
    breakMinutes: mode === 'new' ? '0' : '60',
    saved: mode === 'saved',
  });
  const [storedRecords, setStoredRecords] = useState<
    Record<string, typeof demoRecord>
  >(() => {
    if (mode === 'edit') return { [demoRecord.date]: demoRecord };
    if (mode !== 'saved') return {};
    return {
      [demoRecord.date]: makeStorybookSavedRecord({
        previous: demoRecord,
        draft: {
          date: demoRecord.date,
          clockIn: roundClockTimeDown('09:17', roundingMinutes),
          clockOut: roundClockTimeDown('18:47', roundingMinutes),
          breakMinutes: 60,
        },
      }),
    };
  });
  const [validationError, setValidationError] = useState(
    mode === 'form-error' ? '入力内容をご確認ください。' : '',
  );
  // Production clears the saved confirmation after 1.2 seconds.
  useEffect(() => {
    if (!input.saved || mode === 'saved') return;
    const timer = window.setTimeout(
      () => setInput((previous) => ({ ...previous, saved: false })),
      1200,
    );
    return () => window.clearTimeout(timer);
  }, [input.saved, mode]);
  const set = (key: keyof typeof input, value: string | boolean) => {
    setValidationError('');
    setInput((previous) => ({
      ...previous,
      [key]: value,
      saved: key === 'saved' ? Boolean(value) : false,
    }));
  };
  const locked = mode === 'locked';
  const select = mode === 'select';
  const manual = mode === 'manual';
  const rounded = roundRecordTimesDown(input, roundingMinutes);
  const selected = storedRecords[input.date];
  const currentTime = () =>
    roundClockTimeDown(businessTimeHM(), roundingMinutes);
  const save = () => {
    const draft = {
      date: input.date,
      clockIn: input.clockIn,
      clockOut: input.clockOut,
      breakMinutes: Number(input.breakMinutes || 0),
    };
    const error =
      validateBreakMinutesForSettings(draft.breakMinutes, {
        breakInputMode: select ? 'select' : manual ? 'manual' : 'both',
        breakPresetMinutes: editorModel.normalizedBreakPresetMinutes,
      }) ||
      validateAttendanceRecord(draft) ||
      validateAttendanceRecord(roundRecordTimesDown(draft, roundingMinutes));
    if (error) {
      setValidationError(error);
      setInput((previous) => ({ ...previous, saved: false }));
      return;
    }
    const savedTimes = roundRecordTimesDown(draft, roundingMinutes);
    setValidationError('');
    setStoredRecords((previous) => ({
      ...previous,
      [draft.date]: makeStorybookSavedRecord({
        previous: previous[draft.date],
        draft: { ...savedTimes, date: draft.date },
      }),
    }));
    setInput((previous) => ({
      ...previous,
      ...savedTimes,
      breakMinutes: String(savedTimes.breakMinutes),
      saved: true,
    }));
  };
  const workMinutes = calcWorkMinutes({
    ...rounded,
    breakMinutes: Number(input.breakMinutes || 0),
  });
  const model = {
    ...editorModel,
    ...input,
    timeStepSeconds: roundingMinutes * 60,
    selected,
    inputMetaText:
      roundingMinutes > 1
        ? `勤務日と時間を入力 / ${roundingMinutes}分刻み`
        : '勤務日と時間を入力',
    roundingLabel: `${roundingMinutes}分刻み`,
    shouldShowRoundingLabel: roundingMinutes > 1,
    roundedClockIn: rounded.clockIn,
    roundedClockOut: rounded.clockOut,
    workMinutes,
    pendingRecordId: mode === 'saving' ? 'form' : null,
    canSelectBreakMinutes: !manual,
    canTypeBreakMinutes: !select,
    isSelectedPeriodLocked: Boolean(
      locked && findLockForDate(input.date, [demoLock]),
    ),
    recordsLoaded: mode !== 'loading' && mode !== 'record-error',
    recordsError:
      mode === 'record-error'
        ? '通信に失敗しました。記録を読み込めません。'
        : '',
    error: validationError,
    isSaving: mode === 'saving',
    onDateChange: (v: string) => {
      if (isFutureDate(v)) {
        setValidationError('未来の日付は登録できません');
        return;
      }
      if (v === input.date) return;
      // Mirror the production form's reset to the chosen date's record.
      const record = storedRecords[v];
      setValidationError('');
      setInput({
        date: v,
        clockIn: record?.clockIn || '09:00',
        clockOut: record?.clockOut || '',
        breakMinutes: String(record?.breakMinutes ?? 0),
        saved: false,
      });
    },
    onClockInChange: (v: string) => set('clockIn', v),
    onClockOutChange: (v: string) => set('clockOut', v),
    onBreakMinutesChange: (v: string) => set('breakMinutes', v),
    onBreakMinutesBlur: () => {
      if (input.breakMinutes.trim() === '') set('breakMinutes', '0');
    },
    onBreakPreset: (v: number) => set('breakMinutes', String(v)),
    onClearClockOut: () => set('clockOut', ''),
    onCurrentClockIn: () => set('clockIn', currentTime()),
    onCurrentClockOut: () => set('clockOut', currentTime()),
    onSave: save,
  };
  return (
    <div className="max-w-[430px]">
      <UserAttendanceEditor model={model} />
    </div>
  );
}
export const New: Story = {};
export const Edit: Story = { args: { mode: 'edit' } };
export const BreakModes: Story = {
  args: { mode: 'both' },
  parameters: {
    docs: {
      description: {
        story: 'Controlsのmodeでboth、select、manualを個別に切り替えます。',
      },
    },
  },
};
export const Locked: Story = { args: { mode: 'locked' } };
export const ErrorStates: Story = {
  args: { mode: 'record-error' },
  parameters: {
    docs: {
      description: {
        story: 'Controlsのmodeでrecord-errorとform-errorを個別に切り替えます。',
      },
    },
  },
};
