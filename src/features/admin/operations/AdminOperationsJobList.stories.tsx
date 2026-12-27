import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { AdminOperationsJobList } from './AdminOperationsJobList';
import { AdminOperationRowContent } from './AdminOperationRowContent';
import { operations, longName } from '../../../storybook/fixtures';
const meta = {
  title: 'Admin/AdminOperationsJobList',
  component: JobDemo,
  args: { mode: 'all' },
  argTypes: {
    mode: {
      control: 'radio',
      options: ['all', 'long', 'empty', 'many', 'reloading'],
    },
  },
  render: (args) => <JobDemo key={args.mode} {...args} />,
} satisfies Meta<typeof JobDemo>;
export default meta;
type Story = StoryObj<typeof meta>;
function JobDemo({ mode }: { mode: string }) {
  const [lastReload, setLastReload] = useState('');
  const [reloadCount, setReloadCount] = useState(0);
  const signalReload = (area: string) => {
    setLastReload(area);
    setReloadCount((count) => count + 1);
  };
  const long = mode === 'long';
  const rowsFor = <T extends { id: string } | { request_id: string }>(
    rows: T[],
  ): T[] => {
    if (mode === 'empty') return [];
    if (mode !== 'many') return rows;
    return Array.from({ length: 10 }, (_, index) =>
      rows.map((item) =>
        'id' in item
          ? { ...item, id: `${item.id}-${index}` }
          : { ...item, request_id: `${item.request_id}-${index}` },
      ),
    ).flat();
  };
  const clean = rowsFor(
    operations.companyDatabaseCleanups.map((item) => ({
      ...item,
      last_error: long ? longName + longName : item.last_error,
    })),
  );
  const overtime = rowsFor(
    operations.overtimeReconciliations.map((item) => ({
      ...item,
      last_error: long ? longName + longName : item.last_error,
    })),
  );
  const unknown = rowsFor(
    operations.unknownInternalOperations.map((item) => ({
      ...item,
      error_message: long ? longName + longName : item.error_message,
    })),
  );
  const outbox = rowsFor(
    operations.eventDeliveryOutbox.map((item) => ({
      ...item,
      last_error: long ? longName + longName : item.last_error,
    })),
  );
  const leases = rowsFor(
    operations.activeWriteLeases.map((item) => ({
      ...item,
      purpose: long ? longName : item.purpose,
    })),
  );
  return (
    <div className="grid max-w-xl gap-6">
      <AdminOperationsJobList
        title="会社DBの削除・後処理"
        description="削除後の保守を確認"
        items={clean}
        onReload={() => signalReload('会社DBの削除・後処理')}
        reloading={mode === 'reloading'}
        renderItem={(item) => (
          <AdminOperationRowContent type="cleanup" item={item} />
        )}
      />
      <AdminOperationsJobList
        title="残業設定変更後の再計算"
        description="再計算の状態"
        items={overtime}
        onReload={() => signalReload('残業設定変更後の再計算')}
        reloading={mode === 'reloading'}
        renderItem={(item) => (
          <AdminOperationRowContent type="overtime" item={item} />
        )}
      />
      <AdminOperationsJobList
        title="結果未確定"
        description="内部処理"
        items={unknown}
        onReload={() => signalReload('結果未確定')}
        reloading={mode === 'reloading'}
        renderItem={(item) => (
          <AdminOperationRowContent type="unknown" item={item} />
        )}
      />
      <AdminOperationsJobList
        title="再配送待ち"
        description="履歴"
        items={outbox}
        onReload={() => signalReload('再配送待ち')}
        reloading={mode === 'reloading'}
        renderItem={(item) => (
          <AdminOperationRowContent type="outbox" item={item} />
        )}
      />
      <AdminOperationsJobList
        title="書き込み保護"
        description="利用中"
        items={leases}
        onReload={() => signalReload('書き込み保護')}
        reloading={mode === 'reloading'}
        renderItem={(item) => (
          <AdminOperationRowContent type="lease" item={item} />
        )}
      />
      {lastReload ? (
        <p role="status" className="text-xs text-white/60">
          {lastReload}：再読込 {reloadCount} 回（Storybookデモ・通信なし）
        </p>
      ) : null}
    </div>
  );
}
export const AllFiveTypes: Story = {};
