import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { HostSettingsMenu } from './HostSettingsMenu';
import type { HostSettingsSection } from './HostSettingsMenu';

type FeatureFlags = {
  closingDayEnabled: boolean;
  timeRoundingEnabled: boolean;
  overtimeFeatureEnabled: boolean;
};
function SettingsMenuDemo({
  closingDayEnabled,
  timeRoundingEnabled,
  overtimeFeatureEnabled,
}: FeatureFlags) {
  const [selected, setSelected] = useState<HostSettingsSection | null>(null);
  return (
    <div className="max-w-[430px]">
      <HostSettingsMenu
        closingDayEnabled={closingDayEnabled}
        timeRoundingEnabled={timeRoundingEnabled}
        overtimeFeatureEnabled={overtimeFeatureEnabled}
        onSelect={setSelected}
      />
      <p role="status" className="mt-6 text-xs text-white/50">
        選択項目: {selected || '未選択'}（Storybook内で選択を表示）
      </p>
    </div>
  );
}
const meta = {
  title: 'Host/HostSettingsMenu',
  component: SettingsMenuDemo,
  args: {
    closingDayEnabled: true,
    timeRoundingEnabled: true,
    overtimeFeatureEnabled: true,
  },
  argTypes: {
    closingDayEnabled: { control: 'boolean' },
    timeRoundingEnabled: { control: 'boolean' },
    overtimeFeatureEnabled: { control: 'boolean' },
  },
  render: (args) => <SettingsMenuDemo key={JSON.stringify(args)} {...args} />,
} satisfies Meta<typeof SettingsMenuDemo>;
export default meta;
type Story = StoryObj<typeof meta>;
export const AllEnabled: Story = {};
