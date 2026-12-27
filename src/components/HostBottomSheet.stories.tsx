import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { HostBottomSheet } from './HostBottomSheet';
const meta = { title: 'Shared/HostBottomSheet' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
function SheetStory({
  long = false,
  locked = false,
}: {
  long?: boolean;
  locked?: boolean;
}) {
  const [open, setOpen] = useState(true);
  return (
    <div className="min-h-[600px]">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-xl bg-white px-4 py-2 text-black"
      >
        シートを開く
      </button>
      <HostBottomSheet
        open={open}
        title={
          long
            ? '非常に長いシートのタイトルを切り詰める表示の確認'
            : '対象月を選択'
        }
        onClose={() => setOpen(false)}
        dismissDisabled={locked}
        initialHeight={long ? 464 : 320}
      >
        <div className="grid gap-3">
          {(long ? Array.from({ length: 18 }, (_, i) => i) : [0, 1, 2]).map(
            (i) => (
              <label key={i} className="grid gap-1 text-sm">
                入力項目 {i + 1}
                <input
                  className="h-12 rounded-xl bg-white/10 px-3"
                  placeholder="入力欄"
                />
              </label>
            ),
          )}
        </div>
      </HostBottomSheet>
    </div>
  );
}
export const Interactive: Story = { render: () => <SheetStory /> };
export const LongScrollableContent: Story = {
  render: () => <SheetStory long />,
};
export const DismissDisabled: Story = { render: () => <SheetStory locked /> };
