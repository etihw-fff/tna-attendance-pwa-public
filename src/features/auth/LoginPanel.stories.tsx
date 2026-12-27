import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { LoginPanel } from './LoginPanel';
import { useRef, useState } from 'react';
const meta = { title: 'Auth/LoginPanel' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
function LoginStory({
  variant,
}: {
  variant: 'default' | 'validation' | 'server' | 'pending';
}) {
  const [key, setKey] = useState(0);
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const pendingResult = useRef<{
    resolve: () => void;
    reject: (error: Error) => void;
  } | null>(null);

  return (
    <div className="w-full max-w-sm">
      <button
        className="mb-5 text-xs text-white/60"
        onClick={() => {
          setKey((value) => value + 1);
          setNotice('');
        }}
      >
        フォームをリセット
      </button>
      <LoginPanel
        key={key}
        initialLoginName={variant === 'default' ? 'yamada' : ''}
        initialError={
          variant === 'server'
            ? 'サーバーに接続できませんでした。入力内容をご確認ください。'
            : variant === 'validation'
              ? 'user名を入力してください'
              : ''
        }
        onSubmit={
          variant === 'pending'
            ? async () =>
                new Promise<void>((resolve, reject) => {
                  pendingResult.current = { resolve, reject };
                  setPending(true);
                }).finally(() => {
                  pendingResult.current = null;
                  setPending(false);
                })
            : variant === 'server'
              ? async () => {
                  throw new Error('認証情報を確認できません');
                }
              : async () => {
                  setNotice(
                    'Storybookデモ：入力内容を確認しました。実際のログインは行っていません。',
                  );
                }
        }
      />
      {variant === 'pending' && pending ? (
        <div className="mt-3 flex gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              setNotice('ログイン通信が完了しました（デモ）。');
              pendingResult.current?.resolve();
            }}
          >
            通信を成功させる
          </button>
          <button
            type="button"
            onClick={() =>
              pendingResult.current?.reject(
                new Error('認証に失敗しました（デモ）'),
              )
            }
          >
            通信を失敗させる
          </button>
        </div>
      ) : null}
      {notice ? (
        <p role="status" className="mt-3 text-xs text-white/60">
          {notice}
        </p>
      ) : null}
    </div>
  );
}
export const Interactive: Story = {
  render: () => <LoginStory variant="default" />,
};
export const ValidationError: Story = {
  render: () => <LoginStory variant="validation" />,
};
export const ServerError: Story = {
  render: () => <LoginStory variant="server" />,
};
export const Submitting: Story = {
  render: () => <LoginStory variant="pending" />,
};
