import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useEffect, useState } from 'react';
import { HostUserRecordPanel } from './HostUserRecordPanel';
import type { HostUserRecordPanelModel } from './types';
import {
  demoUser,
  demoRecord,
  incompleteRecord,
  overtimePolicy,
  recordPanelModel,
} from '../../../storybook/fixtures';

type Mode =
  | 'records'
  | 'empty'
  | 'loading'
  | 'error'
  | 'stale'
  | 'overtime'
  | 'refreshing';

function RecordPanelDemo({ mode }: { mode: Mode }) {
  const [open, setOpen] = useState(true);
  const [contentVisible, setContentVisible] = useState(false);
  const [notice, setNotice] = useState('');
  // Match the production Host selection's delayed content reveal.
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => setContentVisible(true), 110);
    return () => window.clearTimeout(timer);
  }, [open]);
  const user = demoUser;
  const records =
    mode === 'empty' || mode === 'loading' || mode === 'error'
      ? []
      : [demoRecord, incompleteRecord];
  const hasError = mode === 'error' || mode === 'stale';
  const model: HostUserRecordPanelModel = {
    ...recordPanelModel,
    isOpen: open,
    selectedUserRecordId: open ? user.id : null,
    renderedUserRecordId: user.id,
    renderedUserRecordUser: user,
    renderedUserMonthRecords: records,
    isContentVisible: contentVisible,
    recordsLoaded: mode !== 'loading' && mode !== 'error',
    recordsError: hasError ? '月別記録を取得できませんでした' : '',
    isDashboardRefreshing: mode === 'refreshing',
    overtimePolicies: mode === 'overtime' ? [overtimePolicy] : [],
    overtimePolicyFallback:
      mode === 'overtime'
        ? { overtimeFeatureEnabled: true, overtimeEnabled: true }
        : { overtimeFeatureEnabled: false, overtimeEnabled: false },
    onTransitionClosed: () => setContentVisible(false),
    onShowContent: () => setContentVisible(true),
    onExport: () =>
      setNotice(
        'Storybookデモ：CSV出力操作を確認しました。ファイルは作成していません。',
      ),
  };
  return (
    <div className="max-w-[430px]">
      <button
        type="button"
        className="rounded-xl bg-white px-3 py-2 text-sm text-black"
        onClick={() => {
          setOpen((value) => !value);
          setContentVisible(false);
          setNotice('');
        }}
      >
        {open ? '月別記録を閉じる' : '月別記録を開く'}
      </button>
      <HostUserRecordPanel model={model} />
      {notice ? (
        <p role="status" className="mt-3 text-xs text-white/60">
          {notice}
        </p>
      ) : null}
    </div>
  );
}

const meta = {
  title: 'Host/HostUserRecordPanel',
  component: RecordPanelDemo,
  args: { mode: 'records' },
  argTypes: {
    mode: {
      control: 'select',
      options: [
        'records',
        'empty',
        'loading',
        'error',
        'stale',
        'overtime',
        'refreshing',
      ],
    },
  },
  render: (args) => <RecordPanelDemo key={args.mode} {...args} />,
} satisfies Meta<typeof RecordPanelDemo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const RecordsAndCsv: Story = {};
export const FetchError: Story = { args: { mode: 'error' } };
