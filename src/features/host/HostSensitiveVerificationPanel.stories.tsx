import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { HostSensitiveVerificationPanel } from './HostSensitiveVerificationPanel';
type Mode = 'normal' | 'danger' | 'error';
function VerifyDemo({ mode }: { mode: Mode }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="max-w-[430px]">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mb-3 rounded-xl bg-white px-3 py-2 text-black"
      >
        本人確認を表示
      </button>
      <HostSensitiveVerificationPanel
        open={open}
        title={mode === 'danger' ? '利用停止の本人確認' : 'Host本人確認'}
        description={
          mode === 'error'
            ? '0000は認証失敗、8888は確認中の表示です。その他のPINはデモ成功となります。'
            : '現在のhost PINを入力してください'
        }
        confirmLabel="本人確認"
        danger={mode === 'danger'}
        onVerified={async () => {}}
        onCancel={() => setOpen(false)}
      />
    </div>
  );
}
const meta = {
  title: 'Host/HostSensitiveVerificationPanel',
  component: VerifyDemo,
  args: { mode: 'normal' },
  argTypes: {
    mode: { control: 'select', options: ['normal', 'danger', 'error'] },
  },
  render: (args) => <VerifyDemo key={args.mode} {...args} />,
} satisfies Meta<typeof VerifyDemo>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Interactive: Story = {};
export const ErrorAndPending: Story = {
  args: { mode: 'error' },
  parameters: {
    docs: {
      description: {
        story:
          '入力欄に0000と入力して確認すると認証エラー、8888なら処理中の表示を確認できます。モックのみで通信しません。',
      },
    },
  },
};
