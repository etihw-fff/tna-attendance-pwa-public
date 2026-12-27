import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NetworkBusyIndicator } from './NetworkBusyIndicator';
import { beginNetworkActivity } from '../utils/networkActivity';
const meta = { title: 'Shared/NetworkBusyIndicator' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});
function ActivityStory() {
  const [active, setActive] = useState(true);
  useEffect(() => (active ? beginNetworkActivity() : undefined), [active]);
  return (
    <QueryClientProvider client={queryClient}>
      <div className="h-40">
        <NetworkBusyIndicator />
        <button
          type="button"
          onClick={() => setActive((v) => !v)}
          className="rounded-xl bg-white px-4 py-2 text-black"
        >
          {active ? '通信終了' : '通信中にする'}
        </button>
        <p className="pt-4">画面上端3pxの読み込みバーを確認</p>
      </div>
    </QueryClientProvider>
  );
}
export const InteractiveBusy: Story = { render: () => <ActivityStory /> };
