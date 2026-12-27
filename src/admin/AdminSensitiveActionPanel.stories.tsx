import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { AdminSensitiveActionPanel } from './AdminUi';
const meta = {
  title: 'Admin/AdminSensitiveActionPanel',
  component: Verify,
  args: { mode: 'normal' },
  render: (args) => <Verify key={args.mode} {...args} />,
  argTypes: {
    mode: {
      control: 'select',
      options: ['normal', 'danger', 'error', 'pending'],
    },
  },
} satisfies Meta<typeof Verify>;
export default meta;
type Story = StoryObj<typeof meta>;
function Verify({ mode }: { mode: string }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="max-w-[430px]">
      <button
        className="mb-4 rounded-xl bg-white px-3 py-2 text-black"
        onClick={() => setOpen(true)}
      >
        本人確認を再表示
      </button>
      <AdminSensitiveActionPanel
        open={open}
        title={mode === 'danger' ? '完全削除の本人確認' : '重要操作の本人確認'}
        description={
          mode === 'error'
            ? '入力が不完全な状態で送信すると入力エラーを表示します'
            : 'この操作のためだけに本人確認します'
        }
        confirmLabel="本人確認して実行"
        danger={mode === 'danger'}
        loading={mode === 'pending'}
        onConfirm={async () => setOpen(false)}
        onCancel={() => setOpen(false)}
      />
    </div>
  );
}
export const Interactive: Story = {};
export const ErrorAndPending: Story = {
  args: { mode: 'error' },
  parameters: {
    docs: {
      description: {
        story:
          'Controlsのmodeをerrorまたはpendingに切り替えてください。errorでは空欄で本人確認を押すと入力エラーを、pendingでは処理中の表示を確認できます。同時に2つのパネルは描画しません。',
      },
    },
  },
};
