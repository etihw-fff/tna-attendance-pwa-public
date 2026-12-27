import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { UserAttendanceHistory } from './UserAttendanceHistory';
import type { PeriodLockMap } from './types';
import {
  calcWorkMinutes,
  getAdjacentMonth,
  getAvailableRecordMonths,
  getPeriodRangeForMonth,
  getRecordsForMonth,
  isRecordIncomplete,
} from '../../../utils/attendance';
import {
  formatClosingDayLabel,
  formatPeriodRangeFromLock,
} from '../../../utils/period';
import {
  historyModel,
  demoRecord,
  incompleteRecord,
  demoLock,
} from '../../../storybook/fixtures';
const meta = {
  title: 'User/UserAttendanceHistory',
  component: HistoryDemo,
  args: {
    mode: 'records',
    closingDay: null,
    roundingMinutes: 15,
  },
  argTypes: {
    closingDay: { control: 'select', options: [null, 15, 30] },
    roundingMinutes: { control: 'select', options: [1, 15, 60] },
    mode: {
      control: 'select',
      options: ['records', 'empty', 'loading', 'error', 'stale', 'locked'],
    },
  },
  render: (args) => <HistoryDemo key={JSON.stringify(args)} {...args} />,
} satisfies Meta<typeof HistoryDemo>;
export default meta;
type Story = StoryObj<typeof meta>;
function HistoryDemo({
  mode,
  closingDay,
  roundingMinutes,
}: {
  mode: string;
  closingDay: number | null;
  roundingMinutes: 1 | 15 | 60;
}) {
  const [month, setMonth] = useState('2026-11');
  const [target, setTarget] = useState<string | null>(null);
  const [selected, setSelected] = useState('2026-11-10');
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const [retrySucceeded, setRetrySucceeded] = useState(false);
  const hasError = (mode === 'error' || mode === 'stale') && !retrySucceeded;
  const allRecords =
    mode === 'empty' || mode === 'loading' || (mode === 'error' && hasError)
      ? []
      : [
          demoRecord,
          incompleteRecord,
          {
            ...demoRecord,
            id: 'record-october',
            date: '2026-10-14',
            clockIn: '10:00',
            clockOut: '17:00',
            workMinutes: 360,
            regularWorkMinutes: 360,
            overtimeWorkMinutes: 0,
          },
        ];
  const records = allRecords.filter(
    (record) => !deletedIds.includes(record.id),
  );
  const periodLockMap: PeriodLockMap =
    mode === 'locked'
      ? {
          '2026-11': {
            ...demoLock,
            ...getPeriodRangeForMonth('2026-11', closingDay),
          },
        }
      : {};
  // This demo lock has the same month-end boundaries as the normal period.
  // Keep its month options tied to the fixtures, not the viewer's live date.
  const historyMonths = getAvailableRecordMonths(
    records,
    closingDay,
    '2026-11',
  );
  const effectiveMonth = historyMonths.includes(month)
    ? month
    : historyMonths[0];
  const visibleHistory = getRecordsForMonth(
    records,
    effectiveMonth,
    closingDay,
    periodLockMap,
  );
  const monthIndex = historyMonths.indexOf(effectiveMonth);
  const monthRange = getPeriodRangeForMonth(
    effectiveMonth,
    closingDay,
    periodLockMap,
  );
  const summary = {
    days: new Set(visibleHistory.map((record) => record.date)).size,
    minutes: visibleHistory.reduce(
      (total, record) => total + calcWorkMinutes(record),
      0,
    ),
    incompleteCount: visibleHistory.filter(isRecordIncomplete).length,
  };
  const model = {
    ...historyModel,
    historyMonth: effectiveMonth,
    historyMonths,
    canMoveOlderMonth: monthIndex >= 0 && monthIndex < historyMonths.length - 1,
    canMoveNewerMonth: monthIndex > 0,
    historyMetaText: [
      formatClosingDayLabel(closingDay),
      formatPeriodRangeFromLock(monthRange, effectiveMonth, closingDay),
      ...(roundingMinutes > 1 ? [`${roundingMinutes}分刻み`] : []),
    ].join(' / '),
    closingDay,
    historySummary: summary,
    visibleHistory,
    // After a failed refresh, existing records stay visible but are read-only.
    recordsLoaded: mode !== 'loading' && !hasError,
    recordsError: hasError
      ? mode === 'error'
        ? '履歴を取得できません'
        : '最新データの取得に失敗しました'
      : '',
    isHistoryPeriodLocked: Boolean(periodLockMap[effectiveMonth]),
    periodLockMap,
    deleteTargetId: target,
    date: selected,
    onHistoryMonthChange: setMonth,
    onMoveHistoryMonth: (direction: 'prev' | 'next') =>
      setMonth(getAdjacentMonth(historyMonths, effectiveMonth, direction)),
    onSelectHistoryForEdit: setSelected,
    onToggleDelete: (id: string) => setTarget((v) => (v === id ? null : id)),
    onCancelDelete: () => setTarget(null),
    onDelete: (id: string) => {
      setDeletedIds((previous) =>
        previous.includes(id) ? previous : [...previous, id],
      );
      setTarget(null);
    },
  };
  return (
    <div className="max-w-[430px]">
      <UserAttendanceHistory
        model={model}
        onRetry={() => setRetrySucceeded(true)}
      />
    </div>
  );
}
export const RecordsAndNavigation: Story = {};
export const FetchError: Story = { args: { mode: 'error' } };
export const Locked: Story = { args: { mode: 'locked' } };
