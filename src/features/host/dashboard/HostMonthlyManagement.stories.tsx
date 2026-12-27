import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { HostMonthlyManagement } from './HostMonthlyManagement';
import { HostBottomSheet } from '../../../components/HostBottomSheet';
import { monthlyModel } from '../../../storybook/fixtures';

type Mode = 'normal' | 'invalid' | 'pending';

function Demo({ mode }: { mode: Mode }) {
  const [draft, setDraft] = useState(
    mode === 'invalid' ? '2026-12' : '2026-11',
  );
  const [open, setOpen] = useState(true);
  const [month, setMonth] = useState(monthlyModel.periodValue);
  const pending = mode === 'pending';

  return (
    <div className="min-h-[600px] max-w-[430px]">
      <button
        type="button"
        className="rounded-full bg-white px-4 py-2 text-black"
        disabled={open || pending}
        onClick={() => setOpen(true)}
      >
        対象月を選択
      </button>
      <p role="status" className="mt-3 text-white/70">
        選択中：{month}
      </p>
      <HostBottomSheet
        open={open}
        title="対象月を選択"
        initialHeight={320}
        dismissDisabled={pending}
        onClose={() => setOpen(false)}
      >
        <HostMonthlyManagement
          model={{
            ...monthlyModel,
            draftMonth: draft,
            periodValue: month,
            isPeriodLockPending: pending,
            onDraftMonthChange: setDraft,
            onCommitDraftMonth: (value: string) => {
              setMonth(value);
              setDraft(value);
            },
          }}
          onDone={() => setOpen(false)}
        />
      </HostBottomSheet>
    </div>
  );
}

const meta = {
  title: 'Host/HostMonthlyManagement',
  component: Demo,
  args: { mode: 'normal' },
  argTypes: {
    mode: {
      control: 'radio',
      options: ['normal', 'invalid', 'pending'],
    },
  },
  render: (args) => <Demo key={args.mode} {...args} />,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const InSheet: Story = {};
