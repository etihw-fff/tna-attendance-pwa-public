import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { HostPeriodLockControl } from './HostMonthlyManagement';
import { monthlyModel, incompleteRecord } from '../../../storybook/fixtures';
import { formatPeriodRangeFromLock } from '../../../utils/period';
const meta = {
  title: 'Host/HostPeriodLockControl',
  component: LockDemo,
  args: { mode: 'interactive', closingDay: null },
  argTypes: {
    closingDay: { control: 'select', options: [null, 15, 30] },
    mode: {
      control: 'select',
      options: [
        'interactive',
        'locked',
        'loading',
        'pending',
        'pending-lock',
        'pending-unlock',
        'warning',
        'error',
      ],
    },
  },
  render: (args) => <LockDemo key={JSON.stringify(args)} {...args} />,
} satisfies Meta<typeof LockDemo>;
export default meta;
type Story = StoryObj<typeof meta>;
function LockDemo({
  mode,
  closingDay,
}: {
  mode: string;
  closingDay: number | null;
}) {
  const [locked, setLocked] = useState(
    mode === 'locked' || mode === 'pending-unlock',
  );
  const [pending, setPending] = useState(false);
  const model = {
    ...monthlyModel,
    closingDay,
    selectedPeriodRangeLabel: formatPeriodRangeFromLock(
      null,
      monthlyModel.periodValue,
      closingDay,
    ),
    isCurrentPeriodLocked: locked,
    periodLockLoaded: mode !== 'loading' && mode !== 'error',
    recordsLoaded: mode !== 'loading' && mode !== 'error',
    isPeriodLockPending: pending || mode.startsWith('pending'),
    isPeriodLockRefreshing: mode === 'pending',
    periodLockError: mode === 'error' ? '締め状態を読み込めませんでした' : '',
    incompleteMonthRecords: mode === 'warning' ? [incompleteRecord] : [],
    onChangePeriodLock: async (action: 'lock' | 'unlock') => {
      setPending(true);
      try {
        // Keep the Storybook-only save state visible before confirming the lock.
        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, 700);
        });
        setLocked(action === 'lock');
      } finally {
        setPending(false);
      }
    },
  };
  return (
    <div className="max-w-[430px]">
      <HostPeriodLockControl model={model} />
    </div>
  );
}
export const InteractiveSwipe: Story = {};
export const IncompleteWarning: Story = { args: { mode: 'warning' } };
export const Error: Story = { args: { mode: 'error' } };
