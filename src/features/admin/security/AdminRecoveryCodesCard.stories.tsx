import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useRef, useState } from 'react';
import { AdminRecoveryCodesCard } from './AdminRecoveryCodesCard';
import type { AdminRecoveryVerifyAction } from '../types';
import { recoveryCodes } from '../../../storybook/fixtures';
const meta = {
  title: 'Admin/AdminRecoveryCodesCard',
  component: RecoveryDemo,
  args: { mode: 'empty' },
  argTypes: {
    mode: {
      control: 'select',
      options: ['empty', 'codes', 'verify', 'busy', 'failure'],
    },
  },
} satisfies Meta<typeof RecoveryDemo>;
export default meta;
type Story = StoryObj<typeof meta>;
function RecoveryDemo({ mode }: { mode: string }) {
  const generation = useRef(0);
  const [verify, setVerify] = useState<AdminRecoveryVerifyAction>(
    mode === 'verify' || mode === 'busy' ? 'recovery' : '',
  );
  const [codes, setCodes] = useState<string[]>(
    mode === 'codes' || mode === 'failure' ? recoveryCodes : [],
  );
  const [message, setMessage] = useState(
    mode === 'failure' ? 'コピーに失敗しました' : '',
  );
  const [copyFailed, setCopyFailed] = useState(mode === 'failure');
  return (
    <AdminRecoveryCodesCard
      busy={mode === 'busy'}
      verifyAction={verify}
      codes={codes}
      copyMessage={message}
      copyFailed={copyFailed}
      onOpenVerification={setVerify}
      onCloseVerification={() => setVerify('')}
      onRegenerate={async () => {
        generation.current += 1;
        setCodes(
          recoveryCodes.map(
            (_, index) =>
              `DEMO-RECOVERY-${String(generation.current * 100 + index + 1).padStart(4, '0')}`,
          ),
        );
        setMessage('');
        setCopyFailed(false);
        setVerify('');
      }}
      onResetMfa={async () => {
        setCodes([]);
        setVerify('');
      }}
      onCopyCodes={() => {
        const failure = mode === 'failure';
        setCopyFailed(failure);
        setMessage(
          failure
            ? 'コピーに失敗しました'
            : 'コピー完了表示のデモ（実際にはコピーしません）',
        );
      }}
    />
  );
}
const render: Story['render'] = (args) => (
  <RecoveryDemo key={args.mode} {...args} />
);
export const NoCodes: Story = { render };
export const VerificationModes: Story = {
  render,
  args: { mode: 'verify' },
};
