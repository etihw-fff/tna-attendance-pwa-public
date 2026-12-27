import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useEffect, useState } from 'react';
import { HostMonthlySummary } from './HostMonthlySummary';
import { HostUserRecordPanel } from './HostUserRecordPanel';
import {
  calcOvertimeWorkMinutes,
  calcRegularWorkMinutes,
  calcWorkMinutes,
  getRecordsForMonth,
  isRecordIncomplete,
} from '../../../utils/attendance';
import { formatDurationHM } from '../../../utils/dateTime';
import { formatPeriodRangeFromLock, shiftPeriod } from '../../../utils/period';
import {
  summaryModel,
  recordPanelModel,
  demoUser,
  inactiveUser,
  demoRecord,
  incompleteRecord,
  longName,
} from '../../../storybook/fixtures';
const meta = {
  title: 'Host/HostMonthlySummary',
  component: SummaryDemo,
  args: { mode: 'records', closingDay: null },
  argTypes: {
    closingDay: { control: 'select', options: [null, 15, 30] },
    mode: {
      control: 'select',
      options: [
        'records',
        'empty',
        'loading',
        'error',
        'refresh',
        'overtime',
        'long',
        'empty-expanded',
        'expand-error',
      ],
    },
  },
  render: (args) => <SummaryDemo key={JSON.stringify(args)} {...args} />,
} satisfies Meta<typeof SummaryDemo>;
export default meta;
type Story = StoryObj<typeof meta>;
function SummaryDemo({
  mode,
  closingDay,
}: {
  mode: string;
  closingDay: number | null;
}) {
  const [selected, setSelected] = useState<string | null>(
    mode === 'empty-expanded' || mode === 'expand-error' ? demoUser.id : null,
  );
  const [month, setMonth] = useState('2026-11');
  const [isUserRecordContentVisible, setIsUserRecordContentVisible] =
    useState(false);
  // Mirror the actual Host record panel's 110 ms reveal after a selection.
  useEffect(() => {
    if (!selected) return;
    const timer = window.setTimeout(
      () => setIsUserRecordContentVisible(true),
      110,
    );
    return () => window.clearTimeout(timer);
  }, [selected, month]);
  const [recovered, setRecovered] = useState(false);
  const [refreshCount, setRefreshCount] = useState(0);
  const [actionMessage, setActionMessage] = useState('');
  const hasFetchError = mode === 'error' && !recovered;
  const isNovember = month === '2026-11';
  // Use the same per-user period selection and aggregation as the real dashboard.
  const emptyExpanded = mode === 'empty-expanded' && isNovember;
  const showOvertime = mode === 'overtime' || mode === 'long';
  const scenarioRecord = showOvertime
    ? demoRecord
    : { ...demoRecord, regularWorkMinutes: 480, overtimeWorkMinutes: 0 };
  const activeUserRecords = [
    scenarioRecord,
    incompleteRecord,
    { ...scenarioRecord, id: 'boundary-record', date: '2026-10-20' },
    { ...scenarioRecord, id: 'october-record', date: '2026-10-14' },
  ];
  const inactiveUserRecords = [
    {
      ...scenarioRecord,
      id: 'inactive-november-record',
      userId: inactiveUser.id,
      date: '2026-11-08',
    },
  ];
  const periodRecordsForUser = (userId: string) =>
    getRecordsForMonth(
      userId === inactiveUser.id ? inactiveUserRecords : activeUserRecords,
      month,
      closingDay,
    );
  const activePeriodRecords = emptyExpanded
    ? []
    : periodRecordsForUser(demoUser.id);
  const inactivePeriodRecords = periodRecordsForUser(inactiveUser.id);
  const summaryFor = (
    user: typeof demoUser,
    records: typeof activeUserRecords,
  ) => {
    const completed = records.filter((record) => !isRecordIncomplete(record));
    return {
      user,
      days: new Set(records.map((record) => record.date)).size,
      hours: formatDurationHM(
        completed.reduce((total, record) => total + calcWorkMinutes(record), 0),
      ),
      regularHours: formatDurationHM(
        completed.reduce(
          (total, record) => total + calcRegularWorkMinutes(record),
          0,
        ),
      ),
      overtimeHours: formatDurationHM(
        completed.reduce(
          (total, record) => total + calcOvertimeWorkMinutes(record),
          0,
        ),
      ),
      incompleteCount: records.filter(isRecordIncomplete).length,
    };
  };
  const activeUser =
    mode === 'long' ? { ...demoUser, displayName: longName } : demoUser;
  const items =
    mode === 'empty' || mode === 'loading' || hasFetchError
      ? []
      : [
          summaryFor(activeUser, activePeriodRecords),
          ...(inactivePeriodRecords.length
            ? [summaryFor(inactiveUser, inactivePeriodRecords)]
            : []),
        ];
  const recordsForUser = (item: (typeof summaryModel.summary)[number]) => {
    if (
      item.user.id === demoUser.id &&
      (emptyExpanded || (mode === 'expand-error' && isNovember))
    ) {
      return [];
    }
    return periodRecordsForUser(item.user.id);
  };
  const model = {
    ...summaryModel,
    periodValue: month,
    periodLabel: `${month.slice(0, 4)}年${Number(month.slice(5, 7))}月`,
    summary: items,
    recordsLoaded: mode !== 'loading' && !hasFetchError,
    recordsError: hasFetchError ? '集計データの取得に失敗しました' : '',
    isDashboardRefreshing: mode === 'refresh',
    onRefreshDashboard: () => {
      setRecovered(true);
      setRefreshCount((count) => count + 1);
      setActionMessage(
        'Storybookデモ：再読み込み操作を確認しました。実際の通信は行っていません。',
      );
    },
    onExportSummary: () =>
      setActionMessage(
        'Storybookデモ：月別集計CSVの出力操作を確認しました。ファイルは作成していません。',
      ),
    showMonthOvertimeColumns: showOvertime,
    selectedUserRecordId: selected,
    onSelectUserRecords: (id: string) => {
      setIsUserRecordContentVisible(false);
      setSelected((v) => (v === id ? null : id));
    },
    onShiftMonth: (direction: -1 | 1) => {
      setIsUserRecordContentVisible(false);
      setMonth((previous) => {
        const next = shiftPeriod(previous, direction);
        return next >= '0001-01' && next <= '2026-11' ? next : previous;
      });
      setSelected(null);
    },
    renderUserRecordPanel: (item: (typeof summaryModel.summary)[number]) => (
      <HostUserRecordPanel
        model={{
          ...recordPanelModel,
          selectedUserRecordId: item.user.id,
          renderedUserRecordId: item.user.id,
          renderedUserRecordUser: item.user,
          recordsLoaded:
            mode !== 'expand-error' ||
            !isNovember ||
            item.user.id !== demoUser.id,
          renderedUserMonthRecords: recordsForUser(item),
          selectedPeriodRangeLabel: formatPeriodRangeFromLock(
            null,
            month,
            closingDay,
          ),
          recordsError:
            mode === 'expand-error' &&
            isNovember &&
            item.user.id === demoUser.id
              ? '記録の取得に失敗しました'
              : '',
          isContentVisible:
            isUserRecordContentVisible && selected === item.user.id,
          onTransitionClosed: () => setIsUserRecordContentVisible(false),
          onShowContent: () => setIsUserRecordContentVisible(true),
          overtimePolicies: showOvertime
            ? recordPanelModel.overtimePolicies
            : [],
          overtimePolicyFallback: showOvertime
            ? recordPanelModel.overtimePolicyFallback
            : { overtimeFeatureEnabled: false, overtimeEnabled: false },
          onExport: () =>
            setActionMessage(
              `Storybookデモ：${item.user.displayName}のCSV出力操作を確認しました。ファイルは作成していません。`,
            ),
        }}
      />
    ),
  };
  return (
    <div className="max-w-[430px]">
      <HostMonthlySummary model={model} />
      {actionMessage ? (
        <p role="status" className="mt-3 text-xs text-white/60">
          {actionMessage}
          {actionMessage.includes('再読み込み') && refreshCount > 0
            ? `（${refreshCount}回）`
            : ''}
        </p>
      ) : null}
    </div>
  );
}
export const RecordsAndExpand: Story = {};
export const FetchError: Story = { args: { mode: 'error' } };
export const OvertimeAndIncomplete: Story = {
  args: { mode: 'overtime' },
};
export const LongNamesAndInactive: Story = { args: { mode: 'long' } };
