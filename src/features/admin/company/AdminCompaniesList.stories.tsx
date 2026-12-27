import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { AdminCompaniesList } from './AdminCompaniesList';
import { adminListCompany } from '../../../storybook/fixtures';

type DisplayMode = 'companies' | 'empty' | 'loading' | 'error' | 'edge';
type DemoProps = {
  mode: DisplayMode;
  companyName: string;
  failureReason: string;
};

function Demo({ mode, companyName, failureReason }: DemoProps) {
  const [selected, setSelected] = useState('');
  const companies =
    mode === 'empty' || mode === 'loading' || mode === 'error'
      ? []
      : mode === 'edge'
        ? [
            {
              ...adminListCompany,
              name: companyName,
              dbName: null,
              status: 'inactive' as const,
              suspendedReason: failureReason,
            },
            { ...adminListCompany, id: 'demo-secondary' },
          ]
        : [
            { ...adminListCompany, name: companyName },
            {
              ...adminListCompany,
              id: 'demo2',
              name: 'サンプル会社2',
              status: 'inactive' as const,
              suspendedReason: failureReason,
            },
          ];
  return (
    <div className="max-w-[430px]">
      <AdminCompaniesList
        companies={companies}
        isLoading={mode === 'loading'}
        isError={mode === 'error'}
        companyQueryError={mode === 'error' ? failureReason : ''}
        onSelect={(company) => setSelected(company.name)}
      />
      <p className="mt-4 text-xs text-white/50" role="status">
        選択：{selected || 'なし'}（画面遷移なし）
      </p>
    </div>
  );
}
const meta = {
  title: 'Admin/AdminCompaniesList',
  component: Demo,
  args: {
    mode: 'companies',
    companyName: 'サンプル株式会社',
    failureReason: '通信に失敗しました。しばらくしてから再度お試しください。',
  },
  argTypes: {
    mode: {
      control: 'select',
      options: ['companies', 'empty', 'loading', 'error', 'edge'],
    },
    companyName: { control: 'text' },
    failureReason: { control: 'text' },
  },
  render: (args) => <Demo key={JSON.stringify(args)} {...args} />,
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Companies: Story = {};
