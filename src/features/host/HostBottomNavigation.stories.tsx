import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { HostBottomNavigation } from './HostBottomNavigation';

function Demo({
  disabled,
  sheetOpen,
}: {
  disabled: boolean;
  sheetOpen: boolean;
}) {
  const [section, setSection] = useState<'monthly' | 'users'>('monthly');
  return (
    <div className="relative h-[500px] w-[min(390px,100%)] bg-neutral-950">
      <HostBottomNavigation
        activeSection={section}
        disabled={disabled}
        sheetOpen={sheetOpen}
        onSelect={setSection}
      />
    </div>
  );
}

const meta = {
  title: 'Host/HostBottomNavigation',
  component: Demo,
  args: { disabled: false, sheetOpen: false },
  argTypes: {
    disabled: { control: 'boolean' },
    sheetOpen: { control: 'boolean' },
  },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const InteractiveSwitch: Story = {};
