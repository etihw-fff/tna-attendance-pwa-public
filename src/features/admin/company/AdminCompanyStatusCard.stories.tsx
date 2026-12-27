import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { AdminCompanyStatusCard } from './AdminCompanyStatusCard';
import { AdminSensitiveActionPanel } from '../../../admin/AdminLayout';
const meta = {
  title: 'Admin/AdminCompanyStatusCard',
  component: StatusDemo,
  args: { suspended: false, pending: false, long: false },
  argTypes: {
    suspended: { control: 'boolean' },
    pending: { control: 'boolean' },
    long: { control: 'boolean' },
  },
  render: (args) => <StatusDemo key={JSON.stringify(args)} {...args} />,
} satisfies Meta<typeof StatusDemo>;
export default meta;
type Story = StoryObj<typeof meta>;
function StatusDemo({
  suspended = false,
  pending = false,
  long = false,
}: {
  suspended?: boolean;
  pending?: boolean;
  long?: boolean;
}) {
  const [reason, setReason] = useState(
    long
      ? '一時的な利用停止・管理上の事情について非常に長い説明文を入力して表示の崩れを確認しています'
      : '',
  );
  const [verified, setVerified] = useState(pending);
  const [currentSuspended, setCurrentSuspended] = useState(suspended);
  return (
    <div className="max-w-[430px]">
      <AdminCompanyStatusCard
        isSuspended={currentSuspended}
        statusReason={reason}
        isMutating={pending}
        isStatusChanging={pending}
        onStatusReasonChange={setReason}
        onOpenVerification={() => setVerified(true)}
      />
      <AdminSensitiveActionPanel
        open={verified}
        title={currentSuspended ? '会社を再開' : '会社を停止'}
        description="この操作1回だけ本人確認します。実APIには接続しません。"
        onConfirm={async () => {
          setCurrentSuspended((previous) => !previous);
          setVerified(false);
        }}
        onCancel={() => setVerified(false)}
        loading={pending}
        loadingLabel={currentSuspended ? '再開中' : '停止中'}
        danger={!currentSuspended}
      />
    </div>
  );
}
export const Suspend: Story = {};
export const Reactivate: Story = { args: { suspended: true } };
