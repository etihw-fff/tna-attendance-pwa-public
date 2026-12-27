import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { SessionCheckErrorPanel, LogoutErrorToast } from './AppFeedback';
const meta = { title: 'Shared/AppFeedback' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const longError =
  'ログイン状態を確認できませんでした。サーバーとの通信が失敗したため、接続と再試行についてご確認ください。';
function RetryDemo() {
  const [attempts, setAttempts] = useState(0);
  const retryNote = attempts ? `再試行 ${attempts}回（デモ）` : '';
  return (
    <SessionCheckErrorPanel
      error={`${longError} ${retryNote}`}
      onRetry={() => setAttempts((current) => current + 1)}
    />
  );
}
export const SessionCheckError: Story = {
  render: () => <RetryDemo />,
};
export const LogoutError: Story = {
  render: () => <LogoutErrorToast error={longError} />,
};
