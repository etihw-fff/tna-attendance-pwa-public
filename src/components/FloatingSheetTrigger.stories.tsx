import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { FloatingSheetTrigger } from './FloatingSheetTrigger';

type TriggerDemoProps = {
  role: 'user' | 'host' | 'admin';
  activeSection: 'monthly' | 'users';
  disabled: boolean;
};
function TriggerDemo({ role, activeSection, disabled }: TriggerDemoProps) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="relative h-[min(100lvh,650px)] w-[min(390px,100%)] bg-neutral-950">
      <FloatingSheetTrigger
        role={role}
        activeSection={activeSection}
        expanded={expanded}
        disabled={disabled}
        onClick={() => setExpanded((value) => !value)}
      />
    </div>
  );
}
const meta = {
  title: 'Shared/FloatingSheetTrigger',
  component: TriggerDemo,
  args: { role: 'user', activeSection: 'monthly', disabled: false },
  argTypes: {
    role: { control: 'radio', options: ['user', 'host', 'admin'] },
    activeSection: { control: 'radio', options: ['monthly', 'users'] },
    disabled: { control: 'boolean' },
  },
  render: (args) => <TriggerDemo key={args.role} {...args} />,
} satisfies Meta<typeof TriggerDemo>;
export default meta;
type Story = StoryObj<typeof meta>;
export const RoleVariants: Story = {};
export const HostAnimated: Story = { args: { role: 'host' } };
