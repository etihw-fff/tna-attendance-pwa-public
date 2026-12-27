import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { AdminMaintenanceCard } from './AdminMaintenanceCard';
import type { AdminMaintenanceDetail } from '../queries/adminOperationsQuery';
const meta = {
  title: 'Admin/AdminMaintenanceCard',
  component: MaintenanceDemo,
  args: { mode: 'never' },
  argTypes: {
    mode: {
      control: 'select',
      options: ['never', 'success', 'partial', 'incomplete', 'verify', 'busy'],
    },
  },
  render: (args) => <MaintenanceDemo key={args.mode} {...args} />,
} satisfies Meta<typeof MaintenanceDemo>;
export default meta;
type Story = StoryObj<typeof meta>;
function MaintenanceDemo({ mode }: { mode: string }) {
  const [open, setOpen] = useState(mode === 'verify' || mode === 'busy');
  const [busy, setBusy] = useState(mode === 'busy');
  const [notice, setNotice] = useState('');
  const lastRun =
    mode === 'never'
      ? undefined
      : { key: 'last_run', value: mode, updated_at: 1794300000000 };
  const status: AdminMaintenanceDetail['status'] =
    mode === 'partial'
      ? 'partial_failure'
      : mode === 'incomplete'
        ? 'incomplete'
        : 'success';
  const detail =
    mode === 'never'
      ? null
      : {
          status,
          ok: status === 'success',
          failures:
            status === 'partial_failure'
              ? [{ area: 'DB後処理', count: 2 }]
              : [],
          warnings:
            status === 'incomplete' ? [{ area: '監査ログ', count: 1 }] : [],
        };
  return (
    <div className="max-w-[430px]">
      <AdminMaintenanceCard
        lastRun={lastRun}
        lastFullSuccess={
          mode === 'never'
            ? undefined
            : {
                key: 'last_complete',
                value: 'success',
                updated_at: 1794200000000,
              }
        }
        lastRunDetail={detail}
        lastRunStatus={mode === 'never' ? '-' : status}
        busy={busy}
        reloading={false}
        verificationOpen={open}
        onReload={() =>
          setNotice(
            'Storybookデモ：再読み込み操作を確認しました。実際の通信は行っていません。',
          )
        }
        onOpenVerification={() => setOpen(true)}
        onCloseVerification={() => setOpen(false)}
        onRunMaintenance={async () => {
          setBusy(true);
          try {
            // Simulate only the Storybook pending indicator, never actual maintenance.
            await new Promise<void>((resolve) => {
              window.setTimeout(resolve, 700);
            });
            setOpen(false);
            setNotice(
              'Storybookデモ：実行操作を確認しました。実際の保守処理は実行していません。',
            );
          } finally {
            setBusy(false);
          }
        }}
      />
      {notice ? (
        <p role="status" className="mt-3 text-xs text-white/60">
          {notice}
        </p>
      ) : null}
    </div>
  );
}
export const NeverRun: Story = {};
export const LastSuccess: Story = { args: { mode: 'success' } };
export const PartialFailure: Story = { args: { mode: 'partial' } };
export const VerificationAndBusy: Story = {
  args: { mode: 'verify' },
  parameters: {
    docs: {
      description: {
        story:
          '本人確認を操作できます。Controlsのmodeをbusyにすると実行中表示を確認できます。実際の保守処理は実行しません。',
      },
    },
  },
};
