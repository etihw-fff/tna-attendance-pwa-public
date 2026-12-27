import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { BootLoaderVisual, bootLoaderCss } from './BootLoaderVisual';

function StartupPreview() {
  const [ready, setReady] = useState(false);
  const [restart, setRestart] = useState(0);
  return (
    <div className="relative h-[100lvh] w-full bg-neutral-950 text-white">
      <style>{bootLoaderCss}</style>
      <BootLoaderVisual key={restart} previewReady={ready} />
      <div className="fixed top-3 right-3 z-[1100] flex gap-2 rounded-xl bg-neutral-900/95 p-2 text-xs">
        <button
          className="rounded-lg bg-white px-3 py-2 text-black"
          onClick={() => setReady(true)}
          type="button"
        >
          準備完了（フェードアウト）
        </button>
        <button
          className="rounded-lg border border-white/30 px-3 py-2"
          onClick={() => {
            setReady(false);
            setRestart((value) => value + 1);
          }}
          type="button"
        >
          起動を再表示
        </button>
      </div>
    </div>
  );
}
const meta = {
  title: 'Shared/BootLoader',
  component: StartupPreview,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof StartupPreview>;
export default meta;
type Story = StoryObj<typeof meta>;
export const StartupAndFade: Story = {};
