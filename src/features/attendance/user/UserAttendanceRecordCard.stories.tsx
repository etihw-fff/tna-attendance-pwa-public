import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { UserAttendanceRecordCard } from './UserAttendanceRecordCard';
import {
  demoRecord,
  incompleteRecord,
  overtimePolicy,
} from '../../../storybook/fixtures';
type DisplayMode =
  'completed' | 'incomplete' | 'locked' | 'overtime' | 'delete';
type DemoProps = { mode: DisplayMode; deleting: boolean };
function RecordDemo({ mode, deleting }: DemoProps) {
  const [target, setTarget] = useState<string | null>(
    mode === 'delete' ? demoRecord.id : null,
  );
  const record = mode === 'incomplete' ? incompleteRecord : demoRecord;
  const [selectedDate, setSelectedDate] = useState('');
  const [deleted, setDeleted] = useState(false);
  if (deleted) {
    return (
      <p role="status">
        Storybookデモ：この記録を一覧から削除しました。実データは変更していません。
      </p>
    );
  }
  return (
    <div className="max-w-[430px]">
      <UserAttendanceRecordCard
        record={record}
        selectedDate={selectedDate}
        isRecordLocked={mode === 'locked'}
        deleteTargetId={target}
        isSaving={mode === 'delete' && deleting}
        pendingRecordId={mode === 'delete' && deleting ? record.id : null}
        overtimePolicies={mode === 'overtime' ? [overtimePolicy] : []}
        onSelectForEdit={setSelectedDate}
        onToggleDelete={(id) => setTarget((v) => (v === id ? null : id))}
        onCancelDelete={() => setTarget(null)}
        onDelete={() => {
          setTarget(null);
          setDeleted(true);
        }}
      />
      {selectedDate ? (
        <p role="status" className="mt-3 text-xs text-white/60">
          編集対象として選択: {selectedDate}（Storybookデモ）
        </p>
      ) : null}
    </div>
  );
}
function RecordStory(props: DemoProps) {
  return <RecordDemo key={`${props.mode}-${props.deleting}`} {...props} />;
}
const meta = {
  title: 'User/UserAttendanceRecordCard',
  component: RecordStory,
  args: { mode: 'completed', deleting: false },
  argTypes: {
    mode: {
      control: 'select',
      options: ['completed', 'incomplete', 'locked', 'overtime', 'delete'],
    },
    deleting: { control: 'boolean' },
  },
} satisfies Meta<typeof RecordStory>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Completed: Story = {};
export const Incomplete: Story = { args: { mode: 'incomplete' } };
export const Overtime: Story = { args: { mode: 'overtime' } };
export const DeleteFlow: Story = {
  args: { mode: 'delete' },
  parameters: {
    docs: {
      description: {
        story:
          '削除確認を表示します。Controlsのdeletingをtrueにすると削除処理中と操作不可の表示を確認できます。削除を確定するとStorybook内の表示から消えます。実データは削除されません。',
      },
    },
  },
};
