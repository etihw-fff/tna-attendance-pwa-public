/** @jest-environment jsdom */

import { createRef } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useWatch } from 'react-hook-form';
import type { NormalizedAttendanceRecord } from '../../../client/api/types';
import { todayISO } from '../../../utils/dateTime';
import { UserAttendanceEditor } from './UserAttendanceEditor';
import type { UserAttendanceEditorModel } from './types';
import { useUserAttendanceController } from './useUserAttendanceController';
import { useUserAttendanceFormState } from './useUserAttendanceFormState';

const createModel = (
  overrides: Partial<UserAttendanceEditorModel> = {},
): UserAttendanceEditorModel => ({
  formRef: createRef<HTMLDivElement>(),
  editFocusToken: 0,
  selected: undefined,
  date: '2026-08-17',
  inputMetaText: '今日の勤怠を入力します',
  timeStepSeconds: 60,
  clockIn: '09:00',
  clockOut: '18:00',
  breakMinutes: '60',
  canSelectBreakMinutes: true,
  canTypeBreakMinutes: true,
  normalizedBreakPresetMinutes: [0, 30, 45, 60],
  workMinutes: 480,
  shouldShowRoundingLabel: false,
  roundingLabel: '',
  roundedClockIn: '09:00',
  roundedClockOut: '18:00',
  isSelectedPeriodLocked: false,
  recordsLoaded: true,
  recordsError: '',
  error: '',
  isSaving: false,
  pendingRecordId: null,
  saved: false,
  onDateChange: jest.fn(),
  onClockInChange: jest.fn(),
  onClockOutChange: jest.fn(),
  onCurrentClockIn: jest.fn(),
  onCurrentClockOut: jest.fn(),
  onClearClockOut: jest.fn(),
  onBreakPreset: jest.fn(),
  onBreakMinutesChange: jest.fn(),
  onBreakMinutesBlur: jest.fn(),
  onSave: jest.fn(),
  ...overrides,
});

const createRecord = (
  date: string,
  overrides: Partial<NormalizedAttendanceRecord> = {},
): NormalizedAttendanceRecord => ({
  id: `record-${date}`,
  companyId: 'company-1',
  userId: 'user-1',
  date,
  clockIn: '09:00',
  clockOut: '18:00',
  breakMinutes: 60,
  workMinutes: 480,
  regularWorkMinutes: 480,
  overtimeWorkMinutes: 0,
  isIncomplete: false,
  createdAt: 1,
  updatedAt: 1,
  ...overrides,
});

function AttendanceFormStateHarness({
  records,
}: {
  records: NormalizedAttendanceRecord[];
}) {
  const { form } = useUserAttendanceFormState(records);
  const clockIn = useWatch({ control: form.control, name: 'clockIn' });

  return (
    <input
      aria-label="form state clock in"
      value={clockIn}
      onChange={(event) =>
        form.setValue('clockIn', event.target.value, { shouldDirty: true })
      }
    />
  );
}

function AttendanceControllerHarness({
  upsertRecord,
  recordsLoaded = true,
  recordsError = '',
}: {
  upsertRecord: jest.Mock;
  recordsLoaded?: boolean;
  recordsError?: string;
}) {
  const { editorModel } = useUserAttendanceController({
    user: { id: 'user-1', companyId: 'company-1', name: 'Test User' },
    closingDay: null,
    timeRoundingMinutes: 1,
    breakInputMode: 'manual',
    breakPresetMinutes: [0, 30, 60],
    overtimeFeatureEnabled: false,
    overtimeEnabled: false,
    overtimeStartTime: '22:00',
    overtimePolicies: [],
    records: [],
    monthlyLocks: [],
    recordsLoaded,
    recordsError,
    upsertRecord,
    deleteRecord: jest.fn(),
  });

  return <UserAttendanceEditor model={editorModel} />;
}

describe('UserAttendanceEditor', () => {
  test('blocks save when the selected closing period is locked', () => {
    const model = createModel({ isSelectedPeriodLocked: true });
    render(<UserAttendanceEditor model={model} />);

    expect(
      screen.getByText(
        'この日付の締め期間はロックされています。記録の追加・更新はできません。',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '記録を追加' })).toBeDisabled();
  });

  test('renders record errors at the editing boundary', () => {
    const model = createModel({
      recordsError: '勤怠記録を取得できませんでした',
    });
    render(<UserAttendanceEditor model={model} />);

    expect(screen.getByRole('alert')).toHaveTextContent(
      '勤怠記録を取得できませんでした',
    );
  });

  test('preserves an unsaved draft when an unrelated attendance record changes', async () => {
    const user = userEvent.setup();
    const currentDate = todayISO();
    const currentRecord = createRecord(currentDate);
    const unrelatedRecord = createRecord('2026-08-01');
    const { rerender } = render(
      <AttendanceFormStateHarness records={[currentRecord, unrelatedRecord]} />,
    );
    const clockIn = screen.getByLabelText('form state clock in');

    await user.clear(clockIn);
    await user.type(clockIn, '08:15');
    expect(clockIn).toHaveValue('08:15');

    rerender(<AttendanceFormStateHarness records={[currentRecord]} />);
    expect(clockIn).toHaveValue('08:15');

    rerender(
      <AttendanceFormStateHarness
        records={[createRecord(currentDate, { clockIn: '10:00' })]}
      />,
    );
    expect(clockIn).toHaveValue('08:15');
  });

  test('keeps attendance editing disabled until records have loaded', () => {
    const upsertRecord = jest.fn();
    render(
      <AttendanceControllerHarness
        upsertRecord={upsertRecord}
        recordsLoaded={false}
      />,
    );

    expect(screen.getByLabelText('日付')).toBeDisabled();
    expect(screen.getByLabelText('出勤')).toBeDisabled();
    expect(screen.getByLabelText('退勤')).toBeDisabled();
    expect(screen.getByLabelText('休憩（分）')).toBeDisabled();
    expect(screen.getByRole('button', { name: '記録を追加' })).toBeDisabled();
    expect(upsertRecord).not.toHaveBeenCalled();
  });

  test('rejects break minutes that violate company break settings before saving', async () => {
    const user = userEvent.setup();
    const upsertRecord = jest.fn();
    render(<AttendanceControllerHarness upsertRecord={upsertRecord} />);

    fireEvent.change(screen.getByLabelText('日付'), {
      target: { value: '2026-08-17' },
    });
    const breakMinutes = screen.getByLabelText('休憩（分）');
    await user.clear(breakMinutes);
    await user.type(breakMinutes, '481');
    await user.click(screen.getByRole('button', { name: '記録を追加' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '休憩時間は0〜480分で入力してください',
    );
    expect(upsertRecord).not.toHaveBeenCalled();
  });
});
