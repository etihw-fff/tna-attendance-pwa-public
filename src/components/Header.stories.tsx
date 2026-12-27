import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { Header } from './Header';
import { Icon } from './Icon';
import { headerActionIconButtonClass } from './layoutClassNames';

type HeaderDemoProps = {
  role: 'user' | 'host' | 'admin';
  title: string;
  subtitle: string;
};

function HeaderDemo({ role, title, subtitle }: HeaderDemoProps) {
  const [notice, setNotice] = useState('');
  return (
    <div className="relative h-[min(100lvh,650px)] w-[min(390px,100%)] bg-neutral-950">
      <Header
        title={role === 'user' ? title : role}
        subtitle={role === 'admin' ? 'TNA ADMIN' : subtitle}
        icon={role === 'user' ? 'user' : 'users'}
        onLogout={() => setNotice('ログアウトが選択されました（デモ）')}
        action={
          role !== 'user' ? (
            <button
              type="button"
              aria-label={role === 'admin' ? 'パスワード変更' : '設定'}
              onClick={() => setNotice('設定操作が選択されました（デモ）')}
              className={headerActionIconButtonClass}
            >
              <Icon name="key" className="h-4 w-4" />
            </button>
          ) : undefined
        }
      />
      {notice ? (
        <p role="status" className="mt-2 text-xs text-white/60">
          {notice}
        </p>
      ) : null}
    </div>
  );
}
const meta = {
  title: 'Shared/Header',
  component: HeaderDemo,
  args: { role: 'user', title: '山田 太郎', subtitle: 'サンプル株式会社' },
  argTypes: {
    role: { control: 'radio', options: ['user', 'host', 'admin'] },
    title: { control: 'text' },
    subtitle: { control: 'text' },
  },
  render: (args) => <HeaderDemo key={args.role} {...args} />,
} satisfies Meta<typeof HeaderDemo>;
export default meta;
type Story = StoryObj<typeof meta>;
export const RoleVariants: Story = {};
