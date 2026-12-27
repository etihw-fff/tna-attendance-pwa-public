import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { AdminRecoveryCodesPanel } from './AdminRecoveryCodesPanel';
import { recoveryCodes } from '../../../storybook/fixtures';
const meta = {
  title: 'Admin/AdminRecoveryCodesPanel',
  component: CodesStory,
  args: { feedback: false },
  argTypes: { feedback: { control: 'boolean' } },
  render: (args) => <CodesStory key={String(args.feedback)} {...args} />,
} satisfies Meta<typeof CodesStory>;
export default meta;
type Story = StoryObj<typeof meta>;
function CodesStory({ feedback = false }: { feedback?: boolean }) {
  const [status, setStatus] = useState(feedback ? 'コピーに失敗しました' : '');
  const [failed, setFailed] = useState(feedback);
  return (
    <div className="max-w-sm">
      <AdminRecoveryCodesPanel
        codes={recoveryCodes}
        copyMessage={status}
        copyFailed={failed}
        onCopy={() => {
          setStatus('Storybookではコピー操作を行いません');
          setFailed(false);
        }}
        onContinue={() => {
          setStatus('管理画面への移動を選択しました（デモ）');
          setFailed(false);
        }}
      />
    </div>
  );
}
export const Codes: Story = {};
